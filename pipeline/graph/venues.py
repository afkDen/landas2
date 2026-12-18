"""Venue opening hours propagation and uncertain pass-through handling (OSM polygons -> graph edges/nodes).

Precedence for walkable corridor ways (highway=corridor, indoor=yes, tunnel=building_passage, dedicated
pedestrian paths/platforms inside enclosed venues, and connected bridge skywalks):
  1. Explicit `opening_hours` on the way itself -> provenance slot `opening_hours` = EXPLICIT (0).
  2. Smallest enclosing venue area with valid `opening_hours` (or connected venue for bridge skywalks) ->
     provenance slot `opening_hours` = INFERRED_HIGH (3), never EXPLICIT.
  3. Uncertain pass-throughs (gap handling): when neither the way nor any enclosing venue carries valid
     `opening_hours`, keep `opening_hours = None` and preserve pass-through indicators (such as
     kind=corridor, structure=indoor, structure=tunnel) so routing treats the passage conservatively
     instead of assuming 24/7 access.
"""
from dataclasses import dataclass
from typing import Mapping

import numpy as np
import shapely

from . import attrs as A

VENUE_AREA_KEYS = (
    "opening_hours", "shop", "amenity", "tourism", "railway", "public_transport", "building", "bridge", "indoor",
)

_ENCLOSED_BUILDINGS = frozenset({
    "retail", "commercial", "train_station", "public", "hospital", "mall", "transportation",
})
_ENCLOSED_AMENITIES = frozenset({"marketplace", "hospital", "bus_station", "ferry_terminal"})
_VENUE_AMENITIES = _ENCLOSED_AMENITIES | frozenset({"college", "university", "community_centre", "townhall"})
_SHOPS_ENCLOSED = frozenset({"mall", "department_store", "supermarket"})
_RAIL_STATION = frozenset({"station", "halt"})


@dataclass
class Venue:
    """One venue polygon extracted from a closed OSM way or multipolygon relation."""
    osm_ref: str
    geom: shapely.Geometry
    area: float
    opening_hours: str | None
    enclosed: bool


def classify_venue(tags: Mapping[str, str]) -> tuple[bool, str | None, bool]:
    """Return (keep, valid_opening_hours, enclosed_footprint) for an OSM area's tags.

    Plain residential/house buildings without opening_hours or venue tags are rejected before geometry
    construction so national builds stay fast and compact.
    """
    oh = A.valid_opening_hours(tags.get("opening_hours"))
    bldg = (tags.get("building") or "").strip().lower()
    has_enclosed_bldg = bldg not in ("", "no", "roof")
    shop = (tags.get("shop") or "").strip().lower()
    amenity = (tags.get("amenity") or "").strip().lower()
    railway = (tags.get("railway") or "").strip().lower()
    pt = (tags.get("public_transport") or "").strip().lower()
    tourism = (tags.get("tourism") or "").strip().lower()
    bridge = (tags.get("bridge") or "").strip().lower()
    indoor = (tags.get("indoor") or "").strip().lower()

    enclosed = bool(
        shop == "mall"
        or bldg in _ENCLOSED_BUILDINGS
        or (has_enclosed_bldg and (
            railway in _RAIL_STATION or pt == "station" or amenity in _ENCLOSED_AMENITIES
            or shop in _SHOPS_ENCLOSED or indoor == "yes"
        ))
        or railway in _RAIL_STATION
        or pt == "station"
        or (indoor == "yes" and (tags.get("area") == "yes" or has_enclosed_bldg))
    )
    is_hours_venue = bool(oh is not None and (
        enclosed
        or amenity in _VENUE_AMENITIES
        or tourism not in ("", "no")
        or bridge not in ("", "no")
        or has_enclosed_bldg
        or shop not in ("", "no")
    ))
    keep = enclosed or is_hours_venue
    return keep, (oh if is_hours_venue else None), enclosed


def venue_record(o, wkb) -> Venue | None:
    """Build a Venue from an osmium Area if it represents a venue or enclosed mall/station/retail footprint."""
    keep, oh, enclosed = classify_venue(o.tags)
    if not keep:
        return None
    geom = shapely.from_wkb(bytes.fromhex(wkb.create_multipolygon(o)))
    area = float(shapely.area(geom))
    if area <= 0.0:
        return None
    ref = ("w" if o.from_way() else "r") + str(o.orig_id())
    return Venue(osm_ref=ref, geom=geom, area=area, opening_hours=oh, enclosed=enclosed)


def _set_prov(provenance: int, slot: str, code: int) -> int:
    shift = 2 * A.PROV_SLOTS.index(slot)
    return (provenance & ~(3 << shift)) | (code << shift)


def apply_venues(
    g,
    venues: list[Venue],
    explicit_outdoor_edges: set[int],
    building_passage_edges: set[int],
    entrance_or_elevator_ids: set[int],
    node_coords: dict[int, tuple[int, int]],
) -> dict[str, int]:
    """Propagate enclosing/connected venue hours and indoor pass-through indicators onto Graph edges and nodes."""
    if not venues:
        return {"venues": 0, "edges_hours": 0, "edges_indoor": 0, "nodes_hours": 0}

    geoms = [v.geom for v in venues]
    areas = np.array([v.area for v in venues], dtype=np.float64)
    tree = shapely.STRtree(geoms)

    n_edges = len(g.cols["attr"])
    fx = g.np("fx")
    fy = g.np("fy")
    tx = g.np("tx")
    ty = g.np("ty")
    fid = g.np("from")
    tid = g.np("to")
    cnt = g.np("count")
    sx = g.np("sx")
    sy = g.np("sy")
    ea = g.cols["attr"]

    # Candidate walkable edges: dedicated pedestrian ways plus any corridor/indoor/building_passage road.
    cand_indices: list[int] = []
    bridge_indices: list[int] = []
    for e in range(n_edges):
        a = g.attrs.items[ea[e]]
        is_ded = a.kind in A.DEDICATED_KINDS and a.kind != A.K_CROSSING
        is_pass = a.kind == A.K_CORRIDOR or a.structure == A.STRUCTURE["indoor"] or e in building_passage_edges
        if is_ded or is_pass:
            cand_indices.append(e)
            if is_ded and a.structure == A.STRUCTURE["bridge"] and a.opening_hours is None:
                bridge_indices.append(e)

    memo: dict[tuple, int] = {}

    def update_attr(old_aid: int, new_oh: str | None, mark_indoor: bool) -> int:
        key = (old_aid, new_oh, mark_indoor)
        hit = memo.get(key)
        if hit is not None:
            return hit
        a = g.attrs.items[old_aid]
        changes: dict = {}
        p = a.provenance
        if new_oh is not None and a.opening_hours is None:
            changes["opening_hours"] = new_oh
            p = _set_prov(p, "opening_hours", A.INFERRED_HIGH)
        if mark_indoor and a.structure == A.STRUCTURE["none"]:
            changes["structure"] = A.STRUCTURE["indoor"]
            if a.covered == A.UNKNOWN:
                changes["covered"] = A.COVERED["yes"]
                p = _set_prov(p, "covered", A.INFERRED_HIGH)
            if a.incline == A.INCLINE_YES and A.prov_of(p, "incline") == A.INFERRED_LOW:
                changes["incline"] = A.INCLINE_UNKNOWN
                p = _set_prov(p, "incline", A.EXPLICIT)
        if not changes:
            memo[key] = old_aid
            return old_aid
        changes["provenance"] = p
        new_aid = g.attrs(a._replace(**changes))
        memo[key] = new_aid
        return new_aid

    edges_hours = 0
    edges_indoor = 0
    nodes_hours = 0
    # Track indoor/corridor vertices connected to a venue with opening_hours (for skywalks).
    node_venue_hours: dict[int, tuple[float, str]] = {}

    def record_node_venue(nid: int, area: float, oh: str) -> None:
        prev = node_venue_hours.get(nid)
        if prev is None or area < prev[0]:
            node_venue_hours[nid] = (area, oh)

    if cand_indices:
        c_arr = np.asarray(cand_indices, dtype=np.int64)
        off = np.cumsum(cnt) - cnt
        has_shape = cnt[c_arr] > 0
        mid_off = off[c_arr] + (cnt[c_arr] // 2)
        mx = np.where(has_shape, sx[np.minimum(mid_off, max(sx.size - 1, 0))] if sx.size else 0,
                      (fx[c_arr] + tx[c_arr]) // 2)
        my = np.where(has_shape, sy[np.minimum(mid_off, max(sy.size - 1, 0))] if sy.size else 0,
                      (fy[c_arr] + ty[c_arr]) // 2)
        pts = shapely.points(mx / 1e7, my / 1e7)
        pi, vi = tree.query(pts, predicate="within")
        if pi.size:
            order = np.lexsort((areas[vi], pi))
            pi, vi = pi[order], vi[order]
            splits = np.flatnonzero(np.diff(pi)) + 1
            starts = np.concatenate(([0], splits))
            ends = np.concatenate((splits, [pi.size]))
            for s_idx, e_idx in zip(starts, ends):
                e = cand_indices[int(pi[s_idx])]
                v_ids = vi[s_idx:e_idx]
                old_aid = ea[e]
                a = g.attrs.items[old_aid]
                is_enclosed = any(venues[int(v)].enclosed for v in v_ids)
                best_oh: str | None = None
                best_area = float("inf")
                for v in v_ids:
                    ven = venues[int(v)]
                    if ven.opening_hours is not None:
                        best_oh = ven.opening_hours
                        best_area = ven.area
                        break
                mark_indoor = is_enclosed and a.structure == A.STRUCTURE["none"] and e not in explicit_outdoor_edges
                new_oh = best_oh if a.opening_hours is None else None
                new_aid = update_attr(old_aid, new_oh, mark_indoor)
                if new_aid != old_aid:
                    ea[e] = new_aid
                    if new_oh is not None:
                        edges_hours += 1
                    if mark_indoor:
                        edges_indoor += 1
                updated_a = g.attrs.items[new_aid]
                # Expose corridor/indoor edge endpoints with venue hours so connected skywalks can inherit them.
                if (updated_a.kind == A.K_CORRIDOR or updated_a.structure == A.STRUCTURE["indoor"]) \
                        and updated_a.opening_hours is not None:
                    src_area = best_area if best_oh is not None else 0.0
                    record_node_venue(int(fid[e]), src_area, updated_a.opening_hours)
                    record_node_venue(int(tid[e]), src_area, updated_a.opening_hours)

    # Entrance and elevator nodes: explicit node opening_hours wins, else smallest intersecting venue.
    if entrance_or_elevator_ids and len(g.tagged_ids):
        t_pos: list[int] = []
        tx_coords: list[int] = []
        ty_coords: list[int] = []
        for idx, nid in enumerate(g.tagged_ids):
            if nid in entrance_or_elevator_ids and nid in node_coords:
                a = g.attrs.items[g.tagged_attr[idx]]
                if a.opening_hours is not None:
                    record_node_venue(nid, 0.0, a.opening_hours)
                    continue
                x, y = node_coords[nid]
                t_pos.append(idx)
                tx_coords.append(x)
                ty_coords.append(y)
        if t_pos:
            n_pts = shapely.points(np.asarray(tx_coords) / 1e7, np.asarray(ty_coords) / 1e7)
            pi, vi = tree.query(n_pts, predicate="intersects")
            if pi.size:
                order = np.lexsort((areas[vi], pi))
                pi, vi = pi[order], vi[order]
                splits = np.flatnonzero(np.diff(pi)) + 1
                starts = np.concatenate(([0], splits))
                ends = np.concatenate((splits, [pi.size]))
                for s_idx, e_idx in zip(starts, ends):
                    pos_i = int(pi[s_idx])
                    t_idx = t_pos[pos_i]
                    nid = int(g.tagged_ids[t_idx])
                    for v in vi[s_idx:e_idx]:
                        ven = venues[int(v)]
                        if ven.opening_hours is not None:
                            old_aid = g.tagged_attr[t_idx]
                            new_aid = update_attr(old_aid, ven.opening_hours, False)
                            if new_aid != old_aid:
                                g.tagged_attr[t_idx] = new_aid
                                nodes_hours += 1
                            record_node_venue(nid, ven.area, ven.opening_hours)
                            break

    # Skywalk bridge ways without explicit or enclosing hours: inherit from connected venue endpoints/corridors.
    if bridge_indices:
        rem = [e for e in bridge_indices if g.attrs.items[ea[e]].opening_hours is None]
        if rem:
            r_arr = np.asarray(rem, dtype=np.int64)
            end_x = np.concatenate([fx[r_arr], tx[r_arr]]) / 1e7
            end_y = np.concatenate([fy[r_arr], ty[r_arr]]) / 1e7
            e_pts = shapely.points(end_x, end_y)
            pi, vi = tree.query(e_pts, predicate="intersects")
            endpoint_venue: dict[int, tuple[float, str]] = {}
            if pi.size:
                order = np.lexsort((areas[vi], pi))
                pi, vi = pi[order], vi[order]
                n_rem = len(rem)
                for p_i, v_i in zip(pi, vi):
                    ven = venues[int(v_i)]
                    if ven.opening_hours is None:
                        continue
                    e = rem[int(p_i) % n_rem]
                    prev = endpoint_venue.get(e)
                    if prev is None or ven.area < prev[0]:
                        endpoint_venue[e] = (ven.area, ven.opening_hours)
            for e in rem:
                candidates: list[tuple[float, str]] = []
                if e in endpoint_venue:
                    candidates.append(endpoint_venue[e])
                f_nid = int(fid[e])
                t_nid = int(tid[e])
                if f_nid in node_venue_hours:
                    candidates.append(node_venue_hours[f_nid])
                if t_nid in node_venue_hours:
                    candidates.append(node_venue_hours[t_nid])
                if candidates:
                    candidates.sort(key=lambda item: item[0])
                    _, v_oh = candidates[0]
                    old_aid = ea[e]
                    new_aid = update_attr(old_aid, v_oh, False)
                    if new_aid != old_aid:
                        ea[e] = new_aid
                        edges_hours += 1
            # Share venue hours along sibling segments of the same skywalk way, but only through junctions that
            # stay off the street: a stair or footway down to street level ends the venue's reach, and a way that
            # links venues with different schedules keeps its untagged spans unknown.
            eway = g.np("way")
            b_arr = np.asarray(bridge_indices, dtype=np.int64)
            b_nodes = np.unique(np.concatenate([fid[b_arr], tid[b_arr]]))
            touching = np.flatnonzero(np.isin(fid, b_nodes) | np.isin(tid, b_nodes))
            exits: set[int] = set()
            for e in touching:
                a = g.attrs.items[ea[int(e)]]
                elevated = a.kind == A.K_CORRIDOR or a.structure in (A.STRUCTURE["bridge"], A.STRUCTURE["indoor"])
                if not elevated:
                    exits.add(int(fid[e]))
                    exits.add(int(tid[e]))
            by_way: dict[int, list[int]] = {}
            for e in bridge_indices:
                by_way.setdefault(int(eway[e]), []).append(e)
            for segs in by_way.values():
                schedules = {g.attrs.items[ea[e]].opening_hours for e in segs} - {None}
                if len(schedules) != 1:
                    continue
                v_oh = next(iter(schedules))
                reached = {e for e in segs if g.attrs.items[ea[e]].opening_hours is not None}
                frontier = list(reached)
                while frontier:
                    cur = frontier.pop()
                    ends = {int(fid[cur]), int(tid[cur])} - exits
                    for nxt in segs:
                        if nxt not in reached and ends & {int(fid[nxt]), int(tid[nxt])}:
                            reached.add(nxt)
                            frontier.append(nxt)
                for e in reached:
                    old_aid = ea[e]
                    if g.attrs.items[old_aid].opening_hours is None:
                        new_aid = update_attr(old_aid, v_oh, False)
                        if new_aid != old_aid:
                            ea[e] = new_aid
                            edges_hours += 1

    return {
        "venues": len(venues),
        "edges_hours": edges_hours,
        "edges_indoor": edges_indoor,
        "nodes_hours": nodes_hours,
    }
