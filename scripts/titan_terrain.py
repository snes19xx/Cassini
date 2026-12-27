"""Plan-view Titan ground textures and descent readings from Huygens imagery.

Usage: python titan_terrain.py poster.jpg huygens.mp4 out/
Imagery: ESA/NASA/JPL/University of Arizona (PIA08427 and the DISR descent movie).
"""

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

TITAN_RADIUS_KM = 2575.0
SIZE = 2048
HALF_KM = {"far": 24.0, "mid": 6.0, "near": 1.2}

# The poster repeats itself every 10000 px.
PX_PER_RAD = 10000 / (2 * np.pi)
NORTH_COL = 5685
# top row, bottom row, horizon row, camera height in km
PANELS = {
    "high": (2495, 6353, 195.9, 14.701),
    "middle": (6454, 10311, 173.9, 1.9515),
    "low": (10412, 14266, 162.7, 0.3961),
}
# Ground point under all three panels, km east and north of the landing site.
PANEL_NADIR = (0.020, 0.161)

# The movie circle is a Lambert equal-area view centred on the nadir.
MOVIE_CENTRE = (563.5, 303.5)
MOVIE_SCALE = 345.07
MOVIE_FPS = 30
MOVIE_FRAMES = range(6950, 7001, 5)
# movie second, altitude km, nadir km east, nadir km north
MOVIE_TRACK = np.array([
    (231.67, 0.625, -0.0362, 0.1067),
    (232.00, 0.565, -0.0311, 0.1018),
    (232.33, 0.506, -0.0269, 0.0950),
    (232.67, 0.447, -0.0224, 0.0868),
    (233.00, 0.387, -0.0180, 0.0778),
    (233.33, 0.325, -0.0125, 0.0676),
])

# Blend zones in km from PANEL_NADIR
SEAM_MOVIE = (0.088, 0.135)
SEAM_LOW = (0.50, 0.90)
SEAM_MIDDLE = (3.3, 5.0)

HAZE_LEVEL = 165.0
SHADOW_FLOOR = 42.0
MAX_BYTES = 590_000

# PARAMETERS column of the movie, with ">400" wind entered as 400.
READINGS = [
    # s, altKm, speedKmh, windKmh, mbar, tempC
    (10, 151.1, 991, 400, 2.5, -105),
    (30, 148.7, 541, 400, 2.6, -106),
    (109, 144.6, 396, 390, 3.0, -107),
    (266, 136.7, 395, 356, 3.7, -111),
    (423, 129.5, 365, 331, 4.4, -114),
    (580, 123.0, 391, 365, 5.2, -117),
    (738, 117.0, 316, 272, 6.1, -120),
    (895, 111.5, 251, 205, 7.2, -124),
    (973, 107.2, 317, 187, 8.3, -126),
    (1052, 101.5, 323, 186, 9.9, -130),
    (1209, 91.1, 258, 115, 13.4, -136),
    (1406, 80.4, 181, 26, 18.7, -148),
    (1602, 71.8, 147, 39, 25.4, -164),
    (1799, 64.9, 165, 124, 34.1, -185),
    (1995, 59.6, 157, 130, 45.2, -198),
    (2388, 51.3, 121, 100, 73.4, -203),
    (2781, 44.9, 95, 78, 109, -203),
    (3174, 39.5, 77, 62, 152, -203),
    (3567, 34.9, 61, 46, 202, -202),
    (3960, 30.9, 49, 35, 259, -201),
    (4353, 27.3, 41, 27, 322, -200),
    (4746, 24.1, 38, 24, 392, -199),
    (5139, 21.1, 31, 16, 469, -197),
    (5532, 18.3, 29, 15, 551, -195),
    (5925, 15.7, 26, 11, 640, -194),
    (6318, 13.3, 23, 8, 734, -192),
    (6711, 11.0, 21, 5, 834, -190),
    (7104, 8.8, 20, 1, 940, -188),
    (7497, 6.7, 19, 0, 1051, -186),
    (7890, 4.7, 18, 2, 1167, -184),
    (8186, 3.2, 18, 5, 1258, -183),
    (8270, 2.8, 19, 8, 1284, -183),
    (8396, 2.2, 17, 4, 1323, -182),
    (8545, 1.5, 17, 2, 1371, -181),
    (8651, 1.0, 17, 1, 1405, -181),
    (8694, 0.8, 17, 0, 1420, -180),
    (8738, 0.6, 17, 1, 1434, -180),
    (8760, 0.5, 17, 1, 1441, -180),
    (8782, 0.4, 16, 2, 1448, -180),
    (8803, 0.3, 16, 1, 1455, -180),
    (8825, 0.2, 16, 1, 1462, -180),
    (8848, 0.1, 16, 1, 1468, -180),
    (8869, 0.0, 16, 1, 1472, -180),
]


def smoothstep(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def grid(half_km, n):
    """East and north km at the pixel centres of a north-up square."""
    c = ((np.arange(n) + 0.5) / n * 2 - 1) * half_km
    return np.meshgrid(c.astype(np.float32), -c.astype(np.float32))


def sample(img, x, y):
    return cv2.remap(img, x.astype(np.float32), y.astype(np.float32),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def luminance(bgr):
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)


def sample_panel(lum, panel, east, north):
    """Brightness of the ground at east/north km as seen in one poster panel."""
    top, bottom, horizon, height = PANELS[panel]
    de, dn = east - PANEL_NADIR[0], north - PANEL_NADIR[1]
    d = np.maximum(np.hypot(de, dn), 1e-4)
    drop = d * d / (2 * TITAN_RADIUS_KM)
    row = horizon + PX_PER_RAD * np.arcsinh((height + drop) / d)
    col = NORTH_COL + PX_PER_RAD * np.arctan2(de, dn)
    v = sample(lum[top:bottom], col - 0.5, np.minimum(row, bottom - top - 4) - 0.5)
    # Beer-Lambert haze removal
    clear = np.exp(-np.clip(d - 8, 0, 30) / 45)
    return (v - HAZE_LEVEL) / clear + HAZE_LEVEL


def sample_movie(frames, east, north):
    """Median brightness of the ground over several movie frames."""
    layers = []
    for second, lum in frames:
        alt, e0, n0 = (np.interp(second, MOVIE_TRACK[:, 0], MOVIE_TRACK[:, i]) for i in (1, 2, 3))
        de, dn = east - e0, north - n0
        d = np.maximum(np.hypot(de, dn), 1e-6)
        r = MOVIE_SCALE * np.sin(np.arctan2(d, alt) / 2)
        layers.append(sample(lum, MOVIE_CENTRE[0] + r * de / d, MOVIE_CENTRE[1] - r * dn / d))
    return np.median(layers, axis=0).astype(np.float32)


def read_movie(path):
    cap = cv2.VideoCapture(str(path))
    frames = []
    for index in MOVIE_FRAMES:
        cap.set(cv2.CAP_PROP_POS_FRAMES, index)
        ok, bgr = cap.read()
        if not ok:
            raise SystemExit(f"cannot read frame {index} of {path}")
        frames.append((index / MOVIE_FPS, luminance(bgr)))
    cap.release()
    return frames


def tone_field(fine, coarse, half_km, ring_km, blur_km, n=600):
    """Smooth brightness offset from `fine` to `coarse`, measured inside a ring."""
    east, north = grid(half_km, n)
    d = np.hypot(east - PANEL_NADIR[0], north - PANEL_NADIR[1])
    ring = ((d > ring_km[0]) & (d < ring_km[1])).astype(np.float32)
    diff = np.clip(coarse(east, north), 0, 255) - np.clip(fine(east, north), 0, 255)
    px = n / (2 * half_km)
    total = np.zeros_like(diff)
    weight = np.zeros_like(diff)
    for scale, share in ((1, 1.0), (3, 0.05), (8, 0.002)):
        sigma = blur_km * px * scale
        total += share * cv2.GaussianBlur(ring * diff, (0, 0), sigma)
        weight += share * cv2.GaussianBlur(ring, (0, 0), sigma)
    field = total / np.maximum(weight, 1e-9)
    return lambda e, nn: sample(field, (e / half_km + 1) * n / 2 - 0.5, (1 - nn / half_km) * n / 2 - 0.5)


def build_ground(lum, frames):
    """Returns ground(east, north): blended brightness at any resolution."""
    def high(e, n):
        return sample_panel(lum, "high", e, n)

    def middle_raw(e, n):
        return sample_panel(lum, "middle", e, n)

    middle_tone = tone_field(middle_raw, high, 9.0, (3.1, 7.0), 0.6)

    def middle(e, n):
        return middle_raw(e, n) + middle_tone(e, n)

    def low_raw(e, n):
        return sample_panel(lum, "low", e, n)

    low_tone = tone_field(low_raw, middle, 1.8, (0.42, 1.3), 0.12)

    def low(e, n):
        return low_raw(e, n) + low_tone(e, n)

    def movie_raw(e, n):
        return sample_movie(frames, e, n)

    movie_tone = tone_field(movie_raw, low, 0.4, (0.085, 0.2), 0.03)

    def ground(e, n):
        d = np.hypot(e - PANEL_NADIR[0], n - PANEL_NADIR[1])
        out = np.zeros_like(d)
        w_high = smoothstep(*SEAM_MIDDLE, d)
        w_middle = smoothstep(*SEAM_LOW, d)
        w_low = smoothstep(*SEAM_MOVIE, d)
        layers = (
            (high, w_high),
            (middle, (1 - w_high) * w_middle),
            (low, (1 - w_middle) * w_low),
            (lambda a, b: movie_raw(a, b) + movie_tone(a, b), 1 - w_low),
        )
        for layer, w in layers:
            if w.any():
                out += w * layer(e, n)
        return out

    return ground


def render(ground, half_km, oversample):
    """Area-averaged SIZE x SIZE brightness map."""
    n = SIZE * oversample
    east, north = grid(half_km, n)
    out = np.empty((SIZE, SIZE), np.float32)
    step = 128
    for y in range(0, SIZE, step):
        rows = slice(y * oversample, (y + step) * oversample)
        block = ground(east[rows], north[rows])
        out[y:y + step] = cv2.resize(block, (SIZE, step), interpolation=cv2.INTER_AREA)
    return out


def inset(outer, outer_km, inner, inner_km):
    """Replaces the middle of `outer` with a reduced copy of the finer map."""
    n = round(SIZE * inner_km / outer_km)
    n -= n % 2
    scale = inner_km / outer_km
    m = np.float32([[scale, 0, n / 2 - scale * SIZE / 2 + (scale - 1) / 2],
                    [0, scale, n / 2 - scale * SIZE / 2 + (scale - 1) / 2]])
    soft = cv2.GaussianBlur(inner, (0, 0), 0.42 / scale)
    small = cv2.warpAffine(soft, m, (n, n), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    c = np.abs(np.arange(n) - (n - 1) / 2)
    edge = 1 - smoothstep(n / 2 - 26, n / 2 - 6, np.maximum(*np.meshgrid(c, c)))
    a = SIZE // 2 - n // 2
    s = slice(a, a + n)
    outer[s, s] += edge.astype(np.float32) * (small - outer[s, s])


def colour_ramp(poster):
    """Median poster colour for each brightness level."""
    px = np.concatenate([poster[PANELS[p][0] + 900:PANELS[p][1]:5, :10000:5].reshape(-1, 3)
                         for p in ("middle", "low")])
    lum = luminance(px[None])[0]
    levels = np.arange(8, 236, 6)
    medians = np.array([np.median(px[np.abs(lum - v) < 3], axis=0) for v in levels])
    ramp = np.stack([np.interp(np.arange(256), levels, medians[:, c]) for c in range(3)], axis=1)
    return cv2.GaussianBlur(ramp.astype(np.float32), (1, 0), sigmaX=0.1, sigmaY=5)


def colourise(lum, ramp):
    v = np.maximum(lum, 0)
    v = np.cbrt(v ** 3 + SHADOW_FLOOR ** 3)
    v = np.where(v > 170, 170 + 50 * np.tanh((v - 170) / 50), v)
    out = np.stack([np.interp(v, np.arange(256), ramp[:, c]) for c in range(3)], axis=-1)
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def write_webp(path, img):
    for quality in range(99, 40, -3):
        data = cv2.imencode(".webp", img, [cv2.IMWRITE_WEBP_QUALITY, quality])[1]
        if len(data) <= MAX_BYTES:
            break
    path.write_bytes(data.tobytes())
    print(f"{path.name}: {len(data) / 1000:.0f} KB at quality {quality}")


def write_preview(path, images):
    tiles = []
    names = list(HALF_KM)
    for name, finer in zip(names, names[1:] + [None]):
        tile = cv2.resize(images[name], (900, 900), interpolation=cv2.INTER_AREA)
        if finer:
            half = 450 * HALF_KM[finer] / HALF_KM[name]
            a, b = round(450 - half), round(450 + half)
            cv2.rectangle(tile, (a, a), (b, b), (255, 255, 255), 1, cv2.LINE_AA)
        tiles.append(tile)
    cv2.imwrite(str(path), np.hstack(tiles), [cv2.IMWRITE_JPEG_QUALITY, 90])


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("poster", type=Path)
    parser.add_argument("movie", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    keys = ("s", "altKm", "speedKmh", "windKmh", "mbar", "tempC")
    rows = ",\n".join("  " + json.dumps(dict(zip(keys, r))) for r in READINGS)
    (args.out / "descentProfile.json").write_text(f"[\n{rows}\n]\n")

    poster = cv2.imread(str(args.poster))
    if poster is None:
        raise SystemExit(f"cannot read {args.poster}")
    ground = build_ground(luminance(poster), read_movie(args.movie))

    lum = {name: render(ground, half, 1 if name == "near" else 2) for name, half in HALF_KM.items()}
    inset(lum["mid"], HALF_KM["mid"], lum["near"], HALF_KM["near"])
    inset(lum["far"], HALF_KM["far"], lum["mid"], HALF_KM["mid"])

    ramp = colour_ramp(poster)
    images = {name: colourise(v, ramp) for name, v in lum.items()}
    for name, img in images.items():
        write_webp(args.out / f"ground_{name}.webp", img)
    write_preview(args.out / "preview.jpg", images)


if __name__ == "__main__":
    main()
