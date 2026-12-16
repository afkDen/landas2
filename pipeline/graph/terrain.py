"""Read local Philippine AWS GLO-30 COGs. No network or general-purpose TIFF dependency."""
import math
import struct
import zlib
from functools import lru_cache
from pathlib import Path

import numpy as np

SOURCE = {
    "name": "Copernicus DEM GLO-30",
    "url": "https://copernicus-dem-30m.s3.amazonaws.com/readme.html",
    "licence": "https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf",
    "notice": "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH "
              "2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved",
    "liability": "The organisations in charge of the Copernicus programme by law or by delegation do not incur "
                 "any liability for any use of the Copernicus WorldDEM-30",
}
GENTLE_PM = 50
MARGIN_PM = 30


def steep(start, end, metres):
    return (metres >= 30 and start is not None and end is not None
            and math.isfinite(start) and math.isfinite(end)
            and abs(end - start) * 1000 > (GENTLE_PM + MARGIN_PM) * metres)


def _directory(path, west, north):
    """Only the full-resolution IFD of the AWS layout, including its point tie and float predictor."""
    with path.open("rb") as f:
        signature, offset = struct.unpack("<4sI", f.read(8))
        if signature != b"II*\0":
            raise ValueError(f"Expected little-endian classic TIFF: {path}")
        f.seek(offset)
        count, = struct.unpack("<H", f.read(2))
        entries = struct.iter_unpack("<HHII", f.read(count * 12))
        tags = {tag: (kind, n, value) for tag, kind, n, value in entries}
        for tag, expected in {256: 3600, 257: 3600, 258: 32, 259: 8, 277: 1, 317: 3,
                              322: 1024, 323: 1024, 339: 3}.items():
            if tags[tag][2] != expected:
                raise ValueError(f"Unsupported GLO-30 TIFF tag {tag}: {path}")

        def values(tag, kind, n, fmt):
            typ, size, pos = tags[tag]
            if (typ, size) != (kind, n):
                raise ValueError(f"Invalid GLO-30 TIFF tag {tag}: {path}")
            f.seek(pos)
            return struct.unpack(fmt, f.read(struct.calcsize(fmt)))

        scale = values(33550, 12, 3, "<3d")
        tie = values(33922, 12, 6, "<6d")
        if tie[:5] != (0, 0, 0, west, north) or not all(math.isclose(v, 1 / 3600) for v in scale[:2]):
            raise ValueError(f"Unexpected GLO-30 grid: {path}")
        return list(zip(values(324, 4, 16, "<16I"), values(325, 4, 16, "<16I")))


def _block(path, offset, size):
    # TIFF predictor 3 differences bytes across each row, with most significant byte planes first.
    if size > 5 << 20:
        raise ValueError(f"Oversized GLO-30 block: {path}")
    with path.open("rb") as f:
        f.seek(offset)
        decoder = zlib.decompressobj()
        data = decoder.decompress(f.read(size), (4 << 20) + 1)
    if not decoder.eof or len(data) != 4 << 20:
        raise ValueError(f"Invalid GLO-30 block: {path}")
    rows = np.frombuffer(data, np.uint8).reshape(1024, 4096).cumsum(1, dtype=np.uint8)
    return rows.reshape(1024, 4, 1024).transpose(0, 2, 1).copy().view(">f4")[:, :, 0]


class Terrain:
    def __init__(self, directory: Path):
        self.tiles = {}
        for path in sorted(directory.glob("Copernicus_DSM_COG_10_N??_00_E???_00_DEM.tif")):
            parts = path.stem.split("_")
            west, north = int(parts[6][1:]), int(parts[4][1:]) + 1
            self.tiles[west, north] = path, _directory(path, west, north)
        if not self.tiles:
            raise ValueError(f"No AWS GLO-30 tiles in {directory}")
        self.block = lru_cache(maxsize=32)(_block)

    def point(self, x, y):
        west, col = divmod(x, 3600)
        south, row = divmod(-y, 3600)
        tile = self.tiles.get((west, -south))
        if tile is None:
            return None
        path, blocks = tile
        values = self.block(path, *blocks[row // 1024 * 4 + col // 1024])
        h = float(values[row % 1024, col % 1024])
        return h if 0 < h < 3100 else None  # Philippine land only, reject ocean/voids

    def height(self, lon_e7, lat_e7):
        # Bilinear interpolation across block and degree boundaries.
        x, dx = divmod(lon_e7 * 3600, 10_000_000)
        y, dy = divmod(lat_e7 * 3600, 10_000_000)
        u, v = dx / 1e7, dy / 1e7
        total = 0.0
        for i, wx in ((x, 1-u), (x+1, u)):
            for j, wy in ((y, 1-v), (y+1, v)):
                if wx and wy:
                    h = self.point(i, j)
                    if h is None:
                        return None
                    total += h * wx * wy
        return total
