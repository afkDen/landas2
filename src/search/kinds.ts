/** Plain words and an icon for each kind of place the pipeline emits (pipeline/search/kinds.py). */
import { m } from '../i18n/paraglide/messages.js';

const LABELS: Record<string, () => string> = {
  region: m.search_kind_region, province: m.search_kind_province, city: m.search_kind_city, town: m.search_kind_town,
  district: m.search_kind_district, barangay: m.search_kind_barangay, neighbourhood: m.search_kind_neighbourhood,
  island: m.search_kind_island, station: m.search_kind_station, terminal: m.search_kind_terminal,
  port: m.search_kind_port, stop: m.search_kind_stop, city_hall: m.search_kind_city_hall,
  barangay_hall: m.search_kind_barangay_hall, government: m.search_kind_government, police: m.search_kind_police,
  fire_station: m.search_kind_fire_station, post_office: m.search_kind_post_office, community: m.search_kind_community,
  market: m.search_kind_market, mall: m.search_kind_mall, supermarket: m.search_kind_supermarket,
  church: m.search_kind_church, mosque: m.search_kind_mosque, temple: m.search_kind_temple,
  hospital: m.search_kind_hospital, clinic: m.search_kind_clinic, pharmacy: m.search_kind_pharmacy,
  school: m.search_kind_school, college: m.search_kind_college, bank: m.search_kind_bank,
  toilets: m.search_kind_toilets, library: m.search_kind_library, museum: m.search_kind_museum,
  park: m.search_kind_park, sports: m.search_kind_sports, landmark: m.search_kind_landmark, food: m.search_kind_food,
  hotel: m.search_kind_hotel, fuel: m.search_kind_fuel, shop: m.search_kind_shop, building: m.search_kind_building,
  street: m.search_kind_street, place: m.search_kind_place,
};

/** Glyph names from the icons sprite (src/ui/icons). Anything not listed uses the place pin. */
const ICONS: Record<string, string> = { station: 'station', terminal: 'bus', stop: 'jeepney', toilets: 'toilet' };

export function kindLabel(kind: string): string {
  return (LABELS[kind] ?? m.search_kind_place)();
}

export function kindIcon(kind: string): string {
  return ICONS[kind] ?? 'place';
}
