"""PMTiles rewriting: NFC-normalise names in vector tiles, merge single-layer archives, set metadata.

Mapbox Vector Tiles are protobuf messages: a tile is a list of layers (field 3), and each layer keeps its distinct
attribute values once, in a value table (field 4). Normalising text therefore only touches the value table, and two
tiles' layers can be combined by concatenating the bytes (repeated fields concatenate in protobuf). Neither needs a
full decode, which keeps a national rewrite to minutes in plain Python.
"""
import gzip
import hashlib
import heapq
import mmap
import os
import shutil
import tempfile
from pathlib import Path
from typing import Callable, Iterable, Iterator

from pmtiles.reader import Reader, all_tiles
from pmtiles.tile import Compression, Entry, zxy_to_tileid
from pmtiles.writer import finalize_header

from graph.text import nfc

# ---- protobuf wire format ------------------------------------------------------------------------------------------


def _varint(buf: bytes, pos: int) -> tuple[int, int]:
    result = shift = 0
    while True:
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if b < 0x80:
            return result, pos
        shift += 7


def _put_varint(value: int) -> bytes:
    out = bytearray()
    while True:
        b = value & 0x7F
        value >>= 7
        if value:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def fields(buf: bytes) -> Iterator[tuple[int, int, bytes, bytes]]:
    """(field number, wire type, payload, raw bytes of the whole field) for each field of a message."""
    pos, n = 0, len(buf)
    while pos < n:
        start = pos
        key, pos = _varint(buf, pos)
        num, wt = key >> 3, key & 7
        if wt == 0:
            _, pos = _varint(buf, pos)
            payload = b""
        elif wt == 1:
            pos += 8
            payload = b""
        elif wt == 2:
            length, pos = _varint(buf, pos)
            payload = buf[pos:pos + length]
            pos += length
        elif wt == 5:
            pos += 4
            payload = b""
        else:
            raise ValueError(f"unsupported protobuf wire type {wt}")
        yield num, wt, payload, buf[start:pos]


def _ld(num: int, payload: bytes) -> bytes:
    return _put_varint((num << 3) | 2) + _put_varint(len(payload)) + payload


def _nfc_value(value_msg: bytes) -> bytes | None:
    """The Value message with its string NFC-normalised, or None when unchanged."""
    changed, out = False, bytearray()
    for num, wt, payload, raw in fields(value_msg):
        if num == 1 and wt == 2:
            text = payload.decode("utf-8")
            norm = nfc(text)
            if norm is not None and norm != text:
                out += _ld(1, norm.encode("utf-8"))
                changed = True
                continue
        out += raw
    return bytes(out) if changed else None


def _may_need_nfc(tile: bytes) -> bool:
    """Combining marks U+0300-U+036F encode as 0xCC 0x80.. / 0xCD ..0xAF; other non-NFC text (rare compatibility
    forms are left alone by NFC anyway) also starts with a multi-byte lead. Cheap pre-filter: any 0xCC/0xCD byte,
    or doubled spaces / edge spaces which nfc() also tidies."""
    return b"\xcc" in tile or b"\xcd" in tile or b"  " in tile


def nfc_tile(tile: bytes) -> bytes:
    """Decompressed MVT -> the same tile with every string value NFC-normalised (graph.text.nfc)."""
    if not _may_need_nfc(tile):
        return tile
    out, changed = bytearray(), False
    for num, wt, payload, raw in fields(tile):
        if num == 3 and wt == 2:
            layer, layer_changed = bytearray(), False
            for lnum, lwt, lpayload, lraw in fields(payload):
                if lnum == 4 and lwt == 2:
                    new = _nfc_value(lpayload)
                    if new is not None:
                        layer += _ld(4, new)
                        layer_changed = True
                        continue
                layer += lraw
            if layer_changed:
                out += _ld(3, bytes(layer))
                changed = True
                continue
        out += raw
    return bytes(out) if changed else tile


def terrain_tile(tile: bytes, ways: set[int]) -> bytes:
    """Join graph cautions to the original Planetiler way ids, including clipped copies."""
    out = bytearray()
    for field, _, layer, raw in fields(tile):
        if field != 3 or _ld(1, b"ways") not in layer:
            out += raw
            continue
        entries = list(fields(layer))
        if not any(n == 1 and data == b"ways" for n, _, data, _ in entries):
            out += raw
            continue
        key = sum(n == 3 for n, *_ in entries)
        yes = _ld(1, b"yes")
        values = [v for n, _, v, _ in entries if n == 4]
        value = values.index(yes) if yes in values else len(values)
        pair = _put_varint(key) + _put_varint(value)
        changed = False
        body = bytearray()
        for n, _, data, original in entries:
            if n == 2:
                # Planetiler writes the id first. Fall back to field traversal for reordered messages.
                fid = (_varint(data, 1)[0] if data.startswith(b"\x08") else
                       next((_varint(r, 1)[0] for k, w, _, r in fields(data) if k == 1 and w == 0), None))
                if fid in ways:
                    feature = bytearray()
                    tagged = False
                    for k, w, tags, part in fields(data):
                        if k == 2 and w == 2 and not tagged:
                            feature += _ld(2, tags + pair)
                            tagged = True
                        else:
                            feature += part
                    if not tagged:
                        feature += _ld(2, pair)
                    body += _ld(2, feature)
                    changed = True
                    continue
            body += original
        if changed:
            body += _ld(3, b"may_be_steep")
            if value == len(values):
                body += _ld(4, yes)
            out += _ld(3, bytes(body))
        else:
            out += raw
    return bytes(out)



def layer_names(tile: bytes) -> list[str]:
    names = []
    for num, wt, payload, _ in fields(tile):
        if num == 3 and wt == 2:
            for lnum, lwt, lpayload, _ in fields(payload):
                if lnum == 1 and lwt == 2:
                    names.append(lpayload.decode("utf-8"))
    return names


def string_values(tile: bytes) -> list[str]:
    """Every string in every layer's value table (for tests and checks)."""
    out = []
    for num, wt, payload, _ in fields(tile):
        if num == 3 and wt == 2:
            for lnum, lwt, lpayload, _ in fields(payload):
                if lnum == 4 and lwt == 2:
                    for vnum, vwt, vpayload, _ in fields(lpayload):
                        if vnum == 1 and vwt == 2:
                            out.append(vpayload.decode("utf-8"))
    return out


# ---- PMTiles reading and writing -----------------------------------------------------------------------------------


class Writer:
    """PMTiles v3 writer (like pmtiles.writer.Writer, but de-duplicates by a cryptographic digest, not hash())."""

    def __init__(self, path: Path):
        self.path = Path(path)
        self.tile_f = tempfile.TemporaryFile(dir=self.path.parent)
        self.entries: list[Entry] = []
        self.by_digest: dict[bytes, int] = {}
        self.offset = 0
        self.addressed = 0
        self.clustered = True

    def write_tile(self, tileid: int, data: bytes) -> None:
        if self.entries and tileid < self.entries[-1].tile_id:
            self.clustered = False
        digest = hashlib.blake2b(data, digest_size=16).digest()
        found = self.by_digest.get(digest)
        if found is not None:
            last = self.entries[-1] if self.entries else None
            if last and tileid == last.tile_id + last.run_length and last.offset == found:
                last.run_length += 1
            else:
                self.entries.append(Entry(tileid, found, len(data), 1))
        else:
            self.tile_f.write(data)
            self.entries.append(Entry(tileid, self.offset, len(data), 1))
            self.by_digest[digest] = self.offset
            self.offset += len(data)
        self.addressed += 1

    def finalize(self, header: dict, metadata: dict) -> None:
        header = dict(header)
        # `pmtiles verify` requires min_zoom <= center_zoom <= max_zoom; Planetiler writes CenterZoom=5 for a z12-15
        # profile, so clamp it here for every archive we write.
        header["center_zoom"] = min(max(header.get("center_zoom", header["min_zoom"]), header["min_zoom"]),
                                    header["max_zoom"])
        parts = finalize_header(header, self.addressed, self.entries, len(self.by_digest), metadata,
                                self.clustered, self.offset)
        with open(self.path, "wb") as f:
            for p in parts:
                f.write(p)
            self.tile_f.seek(0)
            shutil.copyfileobj(self.tile_f, f, 1 << 20)
        self.tile_f.close()


class Archive:
    """Read-only memory-mapped PMTiles archive."""

    def __init__(self, path: Path):
        self.path = Path(path)
        self._f = open(self.path, "rb")
        self._mm = mmap.mmap(self._f.fileno(), 0, access=mmap.ACCESS_READ)
        self.get_bytes = lambda offset, length: self._mm[offset:offset + length]
        self.reader = Reader(self.get_bytes)
        self.header = self.reader.header()

    def metadata(self) -> dict:
        return self.reader.metadata()

    def tiles(self) -> Iterator[tuple[int, bytes]]:
        """(tile id, stored bytes) in tile-id order."""
        for (z, x, y), data in all_tiles(self.get_bytes):
            yield zxy_to_tileid(z, x, y), data

    def get(self, z: int, x: int, y: int) -> bytes | None:
        return self.reader.get(z, x, y)

    def decompress(self, data: bytes) -> bytes:
        return gzip.decompress(data) if self.header["tile_compression"] == Compression.GZIP else data

    def close(self) -> None:
        self._mm.close()
        self._f.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def _gzip(data: bytes) -> bytes:
    return gzip.compress(data, compresslevel=9, mtime=0)


def rewrite(src: Path, dst: Path, transform: Callable[[bytes], bytes] | None = None,
            metadata: dict | None = None) -> dict:
    """Copy `src` to `dst`, passing each decompressed tile through `transform` (tiles it leaves unchanged keep their
    original bytes) and merging `metadata` into the archive metadata. Returns counts."""
    tmp = Path(str(dst) + ".part")
    changed = total = 0
    with Archive(src) as a:
        w = Writer(tmp)
        gz = a.header["tile_compression"] == Compression.GZIP
        for tid, data in a.tiles():
            total += 1
            if transform is not None:
                raw = a.decompress(data)
                new = transform(raw)
                if new is not raw and new != raw:
                    data = _gzip(new) if gz else new
                    changed += 1
            w.write_tile(tid, data)
        meta = a.metadata()
        meta.update(metadata or {})
        w.finalize(a.header, meta)
    os.replace(tmp, dst)
    return {"tiles": total, "changed": changed}


def merge(srcs: Iterable[Path], dst: Path, metadata: dict, header_from: int = 0) -> dict:
    """Merge vector-tile archives with disjoint layer names into one archive (tiles present in several inputs get
    their layers concatenated). All inputs must be gzip MVT."""
    srcs = [Path(s) for s in srcs]
    archives = [Archive(s) for s in srcs]
    tmp = Path(str(dst) + ".part")
    try:
        for a in archives:
            if a.header["tile_compression"] != Compression.GZIP:
                raise ValueError(f"{a.path.name}: expected gzip tiles")
        w = Writer(tmp)
        streams = [((tid, i, data) for tid, data in a.tiles()) for i, a in enumerate(archives)]
        current, parts, total = None, [], 0

        def flush():
            nonlocal total
            if current is None:
                return
            body = parts[0][1] if len(parts) == 1 else _gzip(b"".join(gzip.decompress(d) for _, d in parts))
            w.write_tile(current, body)
            total += 1

        for tid, i, data in heapq.merge(*streams, key=lambda t: (t[0], t[1])):
            if tid != current:
                flush()
                current, parts = tid, []
            parts.append((i, data))
        flush()
        header = dict(archives[header_from].header)
        for key, pick in (("min_zoom", min), ("max_zoom", max), ("min_lon_e7", min), ("min_lat_e7", min),
                          ("max_lon_e7", max), ("max_lat_e7", max)):
            header[key] = pick(a.header[key] for a in archives)
        w.finalize(header, metadata)
    finally:
        for a in archives:
            a.close()
    os.replace(tmp, dst)
    return {"tiles": total}
