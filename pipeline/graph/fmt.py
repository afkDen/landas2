"""Graph tile binary format v1 (spec: docs/graph-format.md). Encoder (numpy, fast) and a plain reference decoder.

A tile file is gzip(body). The body is little-endian: a 48-byte header, then six sections, each prefixed by its
byte length (u32): strings, attrs, nodes, ids, edges, shapes.
"""
import gzip
import struct
from dataclasses import dataclass, field

import numpy as np

from .attrs import Attr

MAGIC = b"LNDG"
VERSION = 1
HEADER = struct.Struct("<4sHHBBHHHIIIIIIII")  # 48 bytes
ATTR = struct.Struct("<BBBBhHH" + "B" * 18 + "III")  # 40 bytes
assert HEADER.size == 48 and ATTR.size == 40


# ---- varints -----------------------------------------------------------------------------------------------------

def zigzag(v) -> np.ndarray:
    v = np.asarray(v, dtype=np.int64)
    return ((v << 1) ^ (v >> 63)).astype(np.uint64)


def varints(values) -> bytes:
    """Unsigned LEB128 for every value, concatenated in order (vectorised)."""
    v = np.asarray(values, dtype=np.uint64).ravel()
    if v.size == 0:
        return b""
    nbytes = np.ones(v.size, dtype=np.int64)
    t = v >> np.uint64(7)
    while t.any():
        nbytes += t > 0
        t >>= np.uint64(7)
    width = int(nbytes.max())
    out = np.empty((v.size, width), dtype=np.uint8)
    t = v.copy()
    for k in range(width):
        out[:, k] = (t & np.uint64(0x7F)).astype(np.uint8) | np.where(k < nbytes - 1, 0x80, 0).astype(np.uint8)
        t >>= np.uint64(7)
    return out[np.arange(width)[None, :] < nbytes[:, None]].tobytes()


class Reader:
    def __init__(self, buf: bytes, pos: int = 0):
        self.buf, self.pos = buf, pos

    def varint(self) -> int:
        out, shift = 0, 0
        while True:
            b = self.buf[self.pos]
            self.pos += 1
            out |= (b & 0x7F) << shift
            if b < 0x80:
                return out
            shift += 7

    def zigzag(self) -> int:
        v = self.varint()
        return (v >> 1) ^ -(v & 1)


# ---- tile model --------------------------------------------------------------------------------------------------

@dataclass
class Tile:
    """Decoded tile. Coordinates are int 1e-7 degrees. Index -1 = none."""
    x: int
    y: int
    z: int = 12
    extract_date: int = 0          # YYYYMMDD
    strings: list[str] = field(default_factory=list)
    attrs: list[Attr] = field(default_factory=list)
    internal_count: int = 0
    nodes: list[tuple[int, int, int]] = field(default_factory=list)            # (x, y, attr)
    neighbours: list[tuple[int, int, int]] = field(default_factory=list)      # (z, x, y) home tiles of ghosts
    ids: list[tuple[int, int, int]] = field(default_factory=list)              # (node, osm_id, home)
    # home: 0 = this tile, k = neighbours[k - 1]
    edges: list[tuple[int, int, int, int, int, int, int]] = field(default_factory=list)
    # (from, to, length_dm, attr, name, way_id, seq)
    shapes: list[list[tuple[int, int]]] = field(default_factory=list)          # intermediate points per edge


def _attr_bytes(a: Attr, string_index: dict[str, int]) -> bytes:
    oh = 0 if a.opening_hours is None else string_index[a.opening_hours] + 1
    return ATTR.pack(a.kind, a.surface, a.smoothness, a.kerb, a.incline, a.width_cm, a.kerb_height_mm,
                     a.steps, a.step_count, a.ramp_wheelchair, a.handrail, a.crossing, a.crossing_island, a.tactile,
                     a.lit, a.covered, a.structure, a.sidewalk_left, a.sidewalk_right, a.elevator, a.wheelchair,
                     a.conveying, a.access, a.barrier, a.audible_signal, oh, a.provenance, 0)


def encode(z: int, x: int, y: int, extract_date: int, strings: list[str], attrs: list[Attr], internal_count: int,
           node_x, node_y, node_attr, neighbours, id_node, id_osm, id_home,
           e_from, e_to, e_len, e_attr, e_name, e_way, e_seq, e_shape_count, shape_x, shape_y,
           ) -> bytes:
    """Encode one tile body (not compressed). Arrays are numpy-compatible; edges must be sorted by (way, seq);
    shape_x/shape_y are absolute intermediate points concatenated in edge order. Sections are columnar: each
    column is the varints of one field for every record."""
    a = lambda v: np.asarray(v, dtype=np.int64)  # noqa: E731
    node_x, node_y, node_attr = a(node_x), a(node_y), a(node_attr)
    id_node, id_osm, id_home = a(id_node), a(id_osm), a(id_home)
    e_from, e_to, e_len, e_attr, e_name = a(e_from), a(e_to), a(e_len), a(e_attr), a(e_name)
    e_way, e_seq, e_count, shape_x, shape_y = a(e_way), a(e_seq), a(e_shape_count), a(shape_x), a(shape_y)
    if e_way.size > 1:
        dw, ds = np.diff(e_way), np.diff(e_seq)
        if np.any((dw < 0) | ((dw == 0) & (ds <= 0))):
            raise ValueError("edges must be sorted by (way, seq)")
    if id_node.size and np.any(np.diff(id_node) <= 0):
        raise ValueError("id entries must be sorted by node index, unique")

    sidx = {s: i for i, s in enumerate(strings)}
    s_strings = bytearray()
    for s in strings:
        b = s.encode("utf-8")
        s_strings += varints([len(b)]) + b
    s_attrs = b"".join(_attr_bytes(r, sidx) for r in attrs)

    def prev(v):
        return np.concatenate(([0], v[:-1])) if v.size else v.copy()

    def cols(*columns) -> bytes:
        return b"".join(varints(c) for c in columns)

    nodes = cols(zigzag(node_x - prev(node_x)), zigzag(node_y - prev(node_y)), node_attr + 1)
    ids = varints([len(neighbours)]) + varints(np.asarray(neighbours, dtype=np.int64).ravel()) + \
        cols(id_node - prev(id_node), zigzag(id_osm - prev(id_osm)), id_home)
    # seq is coded against the seq the edge would have if it continued the previous edge of the same way
    same_way = np.concatenate(([False], e_way[1:] == e_way[:-1])) if e_way.size else np.zeros(0, bool)
    expect_seq = np.where(same_way, prev(e_seq) + prev(e_count) + 1, 0)
    edges = cols(zigzag(e_way - prev(e_way)), e_count, zigzag(e_seq - expect_seq),
                 zigzag(e_from - prev(e_to)), zigzag(e_to - e_from), e_len, e_attr, e_name + 1)

    if shape_x.size:
        has = e_count > 0
        starts = np.concatenate(([0], np.cumsum(e_count)[:-1]))[has]
        px, py = prev(shape_x), prev(shape_y)
        px[starts] = node_x[e_from[has]]
        py[starts] = node_y[e_from[has]]
        shapes = cols(zigzag(shape_x - px), zigzag(shape_y - py))
    else:
        shapes = b""

    header = HEADER.pack(MAGIC, VERSION, HEADER.size, z, 0, x, y, 0, extract_date, node_x.size, internal_count,
                         e_from.size, len(attrs), len(strings), shape_x.size, id_node.size)
    out = bytearray(header)
    for sec in (bytes(s_strings), s_attrs, nodes, ids, edges, shapes):
        out += struct.pack("<I", len(sec)) + sec
    return bytes(out)


def compress(body: bytes) -> bytes:
    out = bytearray(gzip.compress(body, compresslevel=9, mtime=0))
    out[9] = 255  # header OS byte = "unknown": zlib writes 3 on Linux and 255 elsewhere, which made builds differ by platform
    return bytes(out)


def decode(data: bytes) -> Tile:
    """Reference decoder (plain loops). Accepts a gzip file or a raw body."""
    if data[:2] == b"\x1f\x8b":
        data = gzip.decompress(data)
    (magic, version, hlen, z, _r, x, y, _r2, date, n_nodes, n_internal, n_edges, n_attrs, n_strings, n_shape,
     n_ids) = HEADER.unpack_from(data, 0)
    if magic != MAGIC:
        raise ValueError("not a LANDAS graph tile")
    if version != VERSION:
        raise ValueError(f"unsupported graph tile version {version}")
    pos = hlen
    sections = []
    for _ in range(6):
        (n,) = struct.unpack_from("<I", data, pos)
        sections.append((pos + 4, pos + 4 + n))
        pos += 4 + n
    t = Tile(x=x, y=y, z=z, extract_date=date, internal_count=n_internal)

    r = Reader(data, sections[0][0])
    for _ in range(n_strings):
        n = r.varint()
        t.strings.append(data[r.pos:r.pos + n].decode("utf-8"))
        r.pos += n
    p = sections[1][0]
    for _ in range(n_attrs):
        f = list(ATTR.unpack_from(data, p))
        p += ATTR.size
        oh = f[25]
        t.attrs.append(Attr(*f[:25], opening_hours=None if oh == 0 else t.strings[oh - 1], provenance=f[26]))

    r = Reader(data, sections[2][0])
    xs = _cum([r.zigzag() for _ in range(n_nodes)])
    ys = _cum([r.zigzag() for _ in range(n_nodes)])
    t.nodes = [(x_, y_, r.varint() - 1) for x_, y_ in zip(xs, ys)]
    r = Reader(data, sections[3][0])
    t.neighbours = [(r.varint(), r.varint(), r.varint()) for _ in range(r.varint())]
    nodes_ = _cum([r.varint() for _ in range(n_ids)])
    osm = _cum([r.zigzag() for _ in range(n_ids)])
    t.ids = list(zip(nodes_, osm, [r.varint() for _ in range(n_ids)]))
    r = Reader(data, sections[4][0])
    way = _cum([r.zigzag() for _ in range(n_edges)])
    count = [r.varint() for _ in range(n_edges)]
    seq = []
    for i in range(n_edges):
        expect = seq[i - 1] + count[i - 1] + 1 if i and way[i] == way[i - 1] else 0
        seq.append(expect + r.zigzag())
    d_from = [r.zigzag() for _ in range(n_edges)]
    d_to = [r.zigzag() for _ in range(n_edges)]
    frm, to = [], []
    for i in range(n_edges):
        frm.append((to[i - 1] if i else 0) + d_from[i])
        to.append(frm[i] + d_to[i])
    length = [r.varint() for _ in range(n_edges)]
    attr = [r.varint() for _ in range(n_edges)]
    name = [r.varint() - 1 for _ in range(n_edges)]
    t.edges = list(zip(frm, to, length, attr, name, way, seq))
    r = Reader(data, sections[5][0])
    dxs = [r.zigzag() for _ in range(n_shape)]
    dys = [r.zigzag() for _ in range(n_shape)]
    k = 0
    for (f, *_), c in zip(t.edges, count):
        cx, cy = t.nodes[f][0], t.nodes[f][1]
        pts = []
        for _ in range(c):
            cx += dxs[k]
            cy += dys[k]
            k += 1
            pts.append((cx, cy))
        t.shapes.append(pts)
    return t


def _cum(deltas: list[int]) -> list[int]:
    out, acc = [], 0
    for d in deltas:
        acc += d
        out.append(acc)
    return out


def encode_tile(t: Tile) -> bytes:
    """Encode a Tile model (used by tests and fixtures; the build uses `encode` with arrays directly)."""
    shp = [p for s in t.shapes for p in s]
    return encode(t.z, t.x, t.y, t.extract_date, t.strings, t.attrs, t.internal_count,
                  [n[0] for n in t.nodes], [n[1] for n in t.nodes], [n[2] for n in t.nodes], t.neighbours,
                  [i[0] for i in t.ids], [i[1] for i in t.ids], [i[2] for i in t.ids],
                  [e[0] for e in t.edges], [e[1] for e in t.edges], [e[2] for e in t.edges], [e[3] for e in t.edges],
                  [e[4] for e in t.edges], [e[5] for e in t.edges], [e[6] for e in t.edges],
                  [len(s) for s in t.shapes], [p[0] for p in shp], [p[1] for p in shp])
