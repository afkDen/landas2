import gzip

import numpy as np
import pytest

from graph import attrs as A
from graph.fmt import Tile, compress, decode, encode_tile, varints, zigzag, Reader


def test_varint_and_zigzag_round_trip_large_values():
    vals = [0, 1, 127, 128, 300, 2**32 + 5, 13_000_000_000]
    buf = varints(vals)
    r = Reader(buf)
    assert [r.varint() for _ in vals] == vals
    signed = [0, -1, 1, -64, 64, -13_000_000_000, 13_000_000_000]
    r = Reader(varints(zigzag(signed)))
    assert [r.zigzag() for _ in signed] == signed


def sample_tile():
    road = A.Attr(kind=A.K_RESIDENTIAL, steps=A.NO, crossing=A.CROSSING["none"], sidewalk_left=A.SIDEWALK["yes"],
                  sidewalk_right=A.SIDEWALK["yes"], provenance=A.prov(steps=A.INFERRED_MEDIUM))
    steps = A.Attr(kind=A.K_STEPS, steps=A.YES, incline=A.INCLINE_UP, ramp_wheelchair=A.YES, step_count=12,
                   opening_hours="Mo-Su 06:00-22:00")
    kerb = A.Attr(kind=A.N_KERB, kerb=A.KERB["lowered"], kerb_height_mm=20, tactile=A.YES)
    return Tile(
        x=3421, y=1867, extract_date=20261212,
        strings=["Mo-Su 06:00-22:00", "Calle Parañaque"],
        attrs=[road, steps, kerb],
        internal_count=3,
        nodes=[(1209876543, 145678901, -1), (1209880000, 145679000, 2), (1209890000, 145680000, -1),
               (1210000001, 145690000, -1)],
        neighbours=[(12, 3422, 1866), (13, 6844, 3733)],
        ids=[(2, 9_876_543_210, 0), (3, 12_000_000_001, 2)],
        edges=[(2, 3, 1500, 0, -1, 1_100_000_000, 0), (0, 1, 412, 0, 1, 1_200_000_000, 0),
               (1, 2, 95, 0, 1, 1_200_000_000, 2), (1, 2, 95, 1, -1, 1_200_000_007, 3)],
        shapes=[[(1209950000, 145685000), (1209990000, 145689999)], [(1209878000, 145678950)], [], []],
    )


def test_round_trip_reads_back_exactly_what_was_written():
    t = sample_tile()
    body = encode_tile(t)
    assert body[:4] == b"LNDG"
    assert decode(body) == t
    assert decode(compress(body)) == t
    assert gzip.decompress(compress(body)) == body


def test_rejects_unsorted_edges_and_bad_magic():
    t = sample_tile()
    t.edges = [t.edges[1], t.edges[0], t.edges[2], t.edges[3]]
    t.shapes = [t.shapes[1], t.shapes[0], t.shapes[2], t.shapes[3]]
    with pytest.raises(ValueError):
        encode_tile(t)
    with pytest.raises(ValueError):
        decode(b"XXXX" + encode_tile(sample_tile())[4:])


def test_empty_tile_round_trips():
    t = Tile(x=1, y=2, extract_date=20261212)
    assert decode(encode_tile(t)) == t
