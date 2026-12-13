"""Web-Mercator slippy-map tile math at the graph zoom (z12), on 1e-7 degree integer coordinates."""
import math

import numpy as np

ZOOM = 12
N = 1 << ZOOM
_MAX_LAT = 85.05112878


def tile_of(x_e7: int, y_e7: int, z: int = ZOOM) -> tuple[int, int]:
    n = 1 << z
    lon = x_e7 / 1e7
    lat = max(-_MAX_LAT, min(_MAX_LAT, y_e7 / 1e7))
    tx = int((lon + 180.0) / 360.0 * n)
    r = math.radians(lat)
    ty = int((1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n)
    return min(max(tx, 0), n - 1), min(max(ty, 0), n - 1)


def tiles_of(x_e7: np.ndarray, y_e7: np.ndarray, z=ZOOM) -> tuple[np.ndarray, np.ndarray]:
    """Vectorised tile_of; same formula, same results. `z` may be a scalar or one zoom per point."""
    n = np.left_shift(np.int64(1), np.asarray(z, dtype=np.int64))
    lon = x_e7.astype(np.float64) / 1e7
    lat = np.clip(y_e7.astype(np.float64) / 1e7, -_MAX_LAT, _MAX_LAT)
    tx = ((lon + 180.0) / 360.0 * n).astype(np.int64)
    r = np.radians(lat)
    ty = ((1.0 - np.log(np.tan(r) + 1.0 / np.cos(r)) / np.pi) / 2.0 * n).astype(np.int64)
    return np.clip(tx, 0, n - 1), np.clip(ty, 0, n - 1)


def tile_bounds(tx: int, ty: int, z: int = ZOOM) -> tuple[float, float, float, float]:
    """(west, south, east, north) in degrees."""
    n = 1 << z

    def lat(y):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))

    return tx / n * 360 - 180, lat(ty + 1), (tx + 1) / n * 360 - 180, lat(ty)
