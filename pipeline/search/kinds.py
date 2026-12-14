"""What kind of place a named OSM object is, and the words people use for it (English and Filipino).

Each kind has:
  rank   0-9, how often people look for this kind of place (orders equal matches; never shown)
  words  the words a walker may type for it. They are not stored in the shards: the gazetteer carries this table
         once and the search worker indexes them for every place of that kind, so "palengke" finds every market.
The Filipino words are everyday Tagalog/Taglish place words (plus a few shared with Cebuano, like "merkado"), curated
by hand in search; native-speaker review is an open item in docs/DECISIONS.md. Adding a word here needs no data rebuild
of the shards, only of the gazetteer.
"""

KINDS: dict[str, dict] = {
    # areas (PSGC and OSM place nodes)
    "region": {"rank": 6, "words": "region rehiyon"},
    "province": {"rank": 7, "words": "province probinsya probinsiya lalawigan"},
    "city": {"rank": 9, "words": "city lungsod siyudad syudad"},
    "town": {"rank": 9, "words": "town municipality bayan munisipalidad"},
    "district": {"rank": 7, "words": "district distrito"},
    "barangay": {"rank": 6, "words": "barangay baryo"},
    "neighbourhood": {"rank": 5, "words": "area neighborhood subdivision village purok sitio"},
    "island": {"rank": 4, "words": "island isla pulo"},
    # transport
    "station": {"rank": 9, "words": "station train rail lrt mrt pnr istasyon estasyon himpilan"},
    "terminal": {"rank": 7, "words": "terminal bus terminal sakayan"},
    "port": {"rank": 6, "words": "port pier wharf ferry terminal pantalan daungan"},
    "stop": {"rank": 3, "words": "stop bus stop jeepney stop jeep stop loading sakayan babaan"},
    # civic
    "city_hall": {"rank": 7, "words": "city hall town hall municipal hall munisipyo munisipyo hall cityhall bulwagan"},
    "barangay_hall": {"rank": 6, "words": "barangay hall brgy hall barangay office bulwagan ng barangay"},
    "government": {"rank": 5, "words": "government office opisina tanggapan"},
    "police": {"rank": 6, "words": "police station police pulis presinto"},
    "fire_station": {"rank": 5, "words": "fire station bumbero"},
    "post_office": {"rank": 4, "words": "post office koreo"},
    "community": {"rank": 4, "words": "community center covered court multi-purpose hall"},
    # everyday places
    "market": {"rank": 8, "words": "market wet market public market palengke merkado tiangge talipapa"},
    "mall": {"rank": 8, "words": "mall shopping mall shopping center department store"},
    "supermarket": {"rank": 5, "words": "supermarket grocery groseri"},
    "church": {"rank": 7, "words": "church chapel cathedral parish simbahan kapilya parokya katedral"},
    "mosque": {"rank": 6, "words": "mosque masjid moske"},
    "temple": {"rank": 5, "words": "temple templo"},
    "hospital": {"rank": 8, "words": "hospital ospital pagamutan"},
    "clinic": {"rank": 5, "words": "clinic health center klinika health centre"},
    "pharmacy": {"rank": 4, "words": "pharmacy drugstore botika parmasya"},
    "school": {"rank": 5, "words": "school paaralan eskwela eskuwelahan iskul"},
    "college": {"rank": 6, "words": "university college unibersidad kolehiyo pamantasan"},
    "bank": {"rank": 3, "words": "bank bangko"},
    "toilets": {"rank": 4, "words": "toilet restroom comfort room cr banyo palikuran"},
    "library": {"rank": 4, "words": "library aklatan silid-aklatan"},
    "museum": {"rank": 5, "words": "museum museo"},
    "park": {"rank": 6, "words": "park plaza garden parke liwasan plasa hardin"},
    "sports": {"rank": 4, "words": "sports court gym stadium covered court palaruan"},
    "landmark": {"rank": 6, "words": "landmark monument historic tourist spot bantayog"},
    "food": {"rank": 3, "words": "restaurant food eatery cafe kainan karinderya carinderia restawran"},
    "hotel": {"rank": 3, "words": "hotel inn otel"},
    "fuel": {"rank": 3, "words": "gas station petrol station gasolinahan"},
    "shop": {"rank": 2, "words": "shop store tindahan"},
    "building": {"rank": 2, "words": "building gusali"},
    "street": {"rank": 4, "words": "street road avenue kalye kalsada daan abenida"},
    "place": {"rank": 2, "words": "place lugar"},
}

import re

FOOD = {"restaurant", "fast_food", "cafe", "food_court"}
CLINIC = {"clinic", "doctors", "dentist"}
SCHOOL = {"school", "kindergarten"}
COLLEGE = {"university", "college"}
GOV = {"courthouse"}
COMMUNITY = {"community_centre", "social_facility", "social_centre"}
HOTEL = {"hotel", "hostel", "guest_house", "motel", "apartment"}
STREET_HIGHWAYS = {
    "motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street",
    "service", "pedestrian", "footway", "path", "steps", "track", "road",
    "trunk_link", "primary_link", "secondary_link", "tertiary_link",
}
MAJOR_STREETS = {"trunk", "primary", "motorway"}
PLACE_AREAS = {"suburb": "neighbourhood", "quarter": "neighbourhood", "neighbourhood": "neighbourhood",
               "village": "neighbourhood", "hamlet": "neighbourhood", "isolated_dwelling": "neighbourhood",
               "island": "island", "islet": "island"}
RAIL_STATION_KEYS = ("train", "subway", "light_rail", "monorail")


def _townhall(tags, name_key: str) -> str:
    t = (tags.get("townhall:type") or "").lower()
    if t in ("barangay", "village") or "barangay" in name_key or "brgy" in name_key or "bgy" in name_key:
        return "barangay_hall"
    return "city_hall"


def kind_of(tags, name_key: str = "", is_way: bool = False) -> str | None:
    """The kind of a named OSM object, or None when it is not something people search for."""
    return refine(_kind_of(tags, name_key, is_way), name_key)


def _kind_of(tags, name_key: str, is_way: bool) -> str | None:
    g = tags.get
    railway, amenity, shop, tourism, leisure = g("railway"), g("amenity"), g("shop"), g("tourism"), g("leisure")
    pt, highway, place = g("public_transport"), g("highway"), g("place")
    if railway in ("station", "halt") or (
            pt == "station" and (g("station") in ("subway", "light_rail", "train", "monorail")
                                 or any(g(k) == "yes" for k in RAIL_STATION_KEYS))):
        return "station"
    if amenity == "bus_station" or (pt == "station" and g("bus") == "yes"):
        return "terminal"
    if amenity == "ferry_terminal":
        return "port"
    if amenity == "marketplace":
        return "market"
    if shop in ("mall", "department_store"):
        return "mall"
    if shop == "supermarket":
        return "supermarket"
    if amenity == "place_of_worship":
        rel = (g("religion") or "").lower()
        return "mosque" if rel == "muslim" else "church" if rel in ("christian", "") else "temple"
    if amenity == "townhall":
        return _townhall(tags, name_key)
    if amenity == "hospital" or g("healthcare") == "hospital":
        return "hospital"
    if amenity in CLINIC or g("healthcare") in ("clinic", "centre", "doctor"):
        return "clinic"
    if amenity == "pharmacy" or g("healthcare") == "pharmacy" or shop == "chemist":
        return "pharmacy"
    if amenity in SCHOOL:
        return "school"
    if amenity in COLLEGE:
        return "college"
    if amenity == "police":
        return "police"
    if amenity == "fire_station":
        return "fire_station"
    if amenity == "post_office":
        return "post_office"
    if amenity == "bank":
        return "bank"
    if amenity == "toilets":
        return "toilets"
    if amenity == "library":
        return "library"
    if tourism == "museum":
        return "museum"
    if amenity in COMMUNITY:
        return "community"
    if amenity in GOV or g("office") == "government":
        return "government"
    if leisure in ("park", "garden") or place == "square":
        return "park"
    if leisure in ("stadium", "sports_centre", "pitch", "sports_hall"):
        return "sports"
    if tourism in ("attraction", "viewpoint") or g("historic"):
        return "landmark"
    if amenity in FOOD:
        return "food"
    if tourism in HOTEL:
        return "hotel"
    if amenity == "fuel":
        return "fuel"
    if highway == "bus_stop" or pt == "platform" or amenity == "jeepney_stop":
        return "stop" if not is_way else None
    if is_way and highway in STREET_HIGHWAYS:
        return "street"
    if place in PLACE_AREAS:
        return PLACE_AREAS[place]
    if shop:
        return "shop"
    if amenity and amenity not in ("parking", "parking_entrance", "bench", "waste_basket", "atm", "vending_machine",
                                   "parking_space", "bicycle_parking", "motorcycle_parking", "shelter", "fountain",
                                   "drinking_water", "telephone", "recycling", "waste_disposal", "charging_station"):
        return "place"
    if g("building") and not highway:
        return "building"
    if tourism or g("office") or g("craft"):
        return "place"
    return None


NAME_HINTS = [  # only for things tagged as a plain building or "place": "Quinta Market" (building=yes) is a market
    (("palengke", "public market", "wet market", "market"), "market"),
    (("barangay hall", "brgy hall", "bgy hall"), "barangay_hall"),
    (("municipal hall", "city hall", "munisipyo"), "city_hall"),
    (("church", "chapel", "parish", "simbahan", "cathedral", "kapilya"), "church"),
    (("hospital", "ospital"), "hospital"),
    (("health center", "health centre", "clinic"), "clinic"),
    (("elementary school", "high school", "national school", "integrated school"), "school"),
    (("terminal",), "terminal"),
]


def refine(kind: str | None, name_key: str) -> str | None:
    if kind not in ("building", "place"):
        return kind
    k = " " + re.sub(r"[^\w]+", " ", name_key) + " "
    for words, better in NAME_HINTS:
        if any(f" {w.strip()} " in k for w in words):
            return better
    return kind


def street_rank(highway: str | None) -> int:
    return 6 if highway in MAJOR_STREETS else 5 if highway in ("secondary", "tertiary") else 3


def words_table() -> dict[str, str]:
    return {k: v["words"] for k, v in KINDS.items()}
