"""Writes src/scenes/cassini/data/trajectories.json from JPL Horizons."""

import json
import math
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
OUT = Path(__file__).parents[1] / "src/scenes/cassini/data/trajectories.json"

CASSINI = "-82"
SUN, EARTH, SATURN = "10", "399", "699"

# Horizons body id and a starting guess for closest approach, UTC
FLYBYS = {
    "enceladus": ("602", datetime(2005, 7, 14, 19, 55)),
    "iapetus": ("608", datetime(2007, 9, 10, 14, 16)),
    "mimas": ("601", datetime(2010, 2, 13, 17, 22)),
    "tethys": ("603", datetime(2010, 8, 14, 6, 3)),
    "dione": ("604", datetime(2010, 10, 17, 1, 4)),
    "rhea": ("605", datetime(2011, 1, 11, 4, 53)),
}

PORTRAITS = {
    "family_portrait": datetime(2011, 7, 29),
    "three_crescents": datetime(2015, 3, 25),
}

SPAN = 3  # miss distances on each side
SAMPLES = 65


def vectors(target, center, start, stop, steps, plane="ECLIPTIC"):
    """Rows of (utc, position km, velocity km/s), `steps` equal intervals."""
    stamp = "%Y-%m-%d %H:%M:%S.%f"
    params = {
        "format": "text",
        "COMMAND": f"'{target}'",
        "CENTER": f"'500@{center}'",
        "EPHEM_TYPE": "'VECTORS'",
        "OBJ_DATA": "'NO'",
        "TIME_TYPE": "'UT'",
        "START_TIME": f"'{start.strftime(stamp)[:-3]}'",
        "STOP_TIME": f"'{stop.strftime(stamp)[:-3]}'",
        "STEP_SIZE": f"'{steps}'",
        "REF_PLANE": f"'{plane}'",
        "OUT_UNITS": "'KM-S'",
        "VEC_TABLE": "'2'",
        "CSV_FORMAT": "'YES'",
    }
    req = urllib.request.Request(
        f"{API}?{urllib.parse.urlencode(params)}",
        headers={"User-Agent": "python-urllib"},
    )
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                text = res.read().decode()
            break
        except OSError:
            if attempt:
                raise
            time.sleep(2)
    # Horizons cuts long tables off without an error.
    if "$$EOE" not in text:
        raise RuntimeError(f"incomplete response for {target}@{center}:\n{text}")

    rows = []
    for line in text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines():
        cols = line.split(",")
        utc = datetime.strptime(cols[1].strip(), "A.D. %Y-%b-%d %H:%M:%S.%f")
        nums = [float(c) for c in cols[2:8]]
        rows.append((utc, nums[:3], nums[3:]))
    if len(rows) != steps + 1:
        raise RuntimeError(f"expected {steps + 1} rows, got {len(rows)}")
    return rows


def closest_approach(moon, guess):
    window = timedelta(minutes=30)
    rows = vectors(CASSINI, moon, guess - window, guess + window, 60)
    utc, r, v = min(rows, key=lambda row: math.hypot(*row[1]))
    for _ in range(2):
        dt = -sum(a * b for a, b in zip(r, v)) / sum(c * c for c in v)
        utc += timedelta(seconds=dt)
        utc, r, v = vectors(CASSINI, moon, utc, utc + timedelta(minutes=1), 1)[0]
    return utc, math.hypot(*r), math.hypot(*v)


def to_scene(p):
    x, y, z = p
    return x, z, -y


def flyby(moon, guess):
    plane = "BODY EQUATOR"
    utc, miss, speed = closest_approach(moon, guess)
    half = SPAN * miss / speed

    minute = timedelta(minutes=1)
    saturn = vectors(SATURN, moon, utc, utc + minute, 1, plane)[0][1]
    sx, _, sz = to_scene(saturn)
    cos, sin = sx / math.hypot(sx, sz), sz / math.hypot(sx, sz)

    span = timedelta(seconds=half)
    points = []
    for _, r, _ in vectors(CASSINI, moon, utc - span, utc + span, SAMPLES - 1, plane):
        x, y, z = (c / miss for c in to_scene(r))
        # Saturn along +X
        points.append([round(c, 4) for c in (x * cos + z * sin, y, z * cos - x * sin)])

    return utc, {
        "missKm": round(miss, 1),
        "speedKms": round(speed, 3),
        "halfSpanSec": round(half, 1),
        "points": points,
    }


def series(center, start, stop, steps, column, scale=1.0, digits=2):
    """[epoch ms, magnitude] pairs; column 1 is position, 2 is velocity."""
    return [
        [
            round(row[0].replace(tzinfo=timezone.utc).timestamp() / 60) * 60000,
            round(math.hypot(*row[column]) * scale, digits),
        ]
        for row in vectors(CASSINI, center, start, stop, steps)
    ]


def saturn_speed():
    day = datetime(2004, 6, 25)
    pieces = [
        (day, datetime(2004, 6, 29), 4),
        (datetime(2004, 6, 29), datetime(2004, 6, 30, 21), 15),
        # 10-minute steps through periapsis
        (datetime(2004, 6, 30, 21), datetime(2004, 7, 1, 9), 72),
        (datetime(2004, 7, 1, 9), datetime(2004, 7, 3), 13),
        (datetime(2004, 7, 3), datetime(2005, 4, 15), 286),
    ]
    merged = {}
    for start, stop, steps in pieces:
        merged.update(series(SATURN, start, stop, steps, 2))
    return [[ms, v] for ms, v in sorted(merged.items())]


def main():
    data = {"flybys": {}}
    for name, (moon, guess) in FLYBYS.items():
        utc, data["flybys"][name] = flyby(moon, guess)
        f = data["flybys"][name]
        print(name, utc, f["missKm"], "km", f["speedKms"], "km/s")

    launch = datetime(1997, 10, 16)
    data["earthRangeMkm"] = series(
        EARTH, launch, datetime(2017, 9, 14), 242, 1, scale=1e-6, digits=1
    )
    data["sunSpeedKms"] = series(SUN, launch, datetime(2004, 6, 26), 163, 2)
    data["saturnSpeedKms"] = saturn_speed()
    data["portraitSpeedKms"] = {
        name: series(SATURN, day, day + timedelta(minutes=1), 1, 2)[0][1]
        for name, day in PORTRAITS.items()
    }

    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(OUT, OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
