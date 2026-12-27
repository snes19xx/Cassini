// Shape of the disk-gap-band parachute, inflated and then settling on the
// ground. Metres from the probe centre.

import type { Vec3Out } from "../../lib/huygensDescent";
import { lerp, smoothstep } from "./curves";
import { SINK_M, WIND } from "./descentPath";

const GORES = 24;
const STEPS_PER_GORE = 4;
export const SECTORS = GORES * STEPS_PER_GORE;
const DISK_RINGS = 9;
const BAND_RINGS = 4;
export const RINGS = DISK_RINGS + BAND_RINGS;
export const LINES = GORES;
export const LINE_POINTS = 14;

const SKIRT_Y = 8.1;
const SWIVEL_Y = 1.9;
const SETTLE_SPEED = 3.2;
const DRIFT_M = 6.4;

/** Ring and sector to the inflated shape, relative to the skirt's centre. */
function inflated(ring: number, sector: number, out: Vec3Out): Vec3Out {
  const a = (sector / SECTORS) * Math.PI * 2;
  const gore = Math.sin((Math.PI * (sector % STEPS_PER_GORE)) / STEPS_PER_GORE);
  let r: number;
  let y: number;
  if (ring < DISK_RINGS) {
    const v = ring / (DISK_RINGS - 1);
    r = lerp(0.12, 1.42, v) + 0.035 * v * gore;
    y = 0.62 + 0.52 * (1 - v ** 2.3) + 0.06 * v * gore;
  } else {
    const v = (ring - DISK_RINGS) / (BAND_RINGS - 1);
    r = 1.47 - 0.07 * v ** 2 + 0.05 * gore * (1 - 0.3 * v);
    y = 0.5 - 0.5 * v;
  }
  out.x = Math.cos(a) * r;
  out.y = y;
  out.z = Math.sin(a) * r;
  return out;
}

const softMax = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
};

/** Height of the collapsed cloth: a sagging air pocket under soft folds. */
function crumple(x: number, z: number, u: number): number {
  const a = Math.sin(3.4 * x + 1.6 * Math.sin(1.9 * z));
  const b = Math.sin(4.3 * z - 1.4 * Math.sin(2.3 * x + 1));
  const middle = Math.exp(-(x * x + z * z) * 0.75);
  const pocket = lerp(0.55, 0.3, smoothstep(2.6, 4, u));
  return (
    0.02 +
    pocket * middle * (0.7 + 0.3 * a) +
    0.16 * (0.3 + middle) * (1 - Math.abs(b)) ** 2
  );
}

/** Canopy vertex u seconds after touchdown; u <= 0 is the inflated shape. */
export function canopyPoint(
  ring: number,
  sector: number,
  u: number,
  floorY: number,
  out: Vec3Out,
): Vec3Out {
  inflated(ring, sector, out);
  if (u <= 0) {
    out.y += SKIRT_Y;
    return out;
  }
  const lx = out.x;
  const lz = out.z;
  const along = lx * WIND[0] + lz * WIND[1];
  const lean = 0.55 * smoothstep(0, 2.2, u);
  const cos = Math.cos(lean);
  const sin = Math.sin(lean);
  const tippedAlong = along * cos + out.y * sin;
  const tippedY = out.y * cos - along * sin;
  const drop = SETTLE_SPEED * (u - 0.25 * (1 - Math.exp(-u * 4)));
  const drift = DRIFT_M * (1 - Math.exp(-u * 0.8));

  const free = SKIRT_Y + tippedY - drop;
  const bed = floorY + crumple(lx + 0.4 * along, lz, u);
  const down = smoothstep(0.7, -0.5, free - bed);
  const spread = 1 + 0.16 * down;
  const move = drift + (tippedAlong - along) * (1 - 0.35 * down);

  out.x = lx * spread + WIND[0] * (move + 0.35 * down * along);
  out.z = lz * spread + WIND[1] * (move + 0.35 * down * along);
  out.y = softMax(free, bed, 0.22);
  return out;
}

const _skirt = { x: 0, y: 0, z: 0 };

/** Point k of suspension line i, from the skirt down to the swivel. */
export function linePoint(
  i: number,
  k: number,
  u: number,
  floorY: number,
  out: Vec3Out,
): Vec3Out {
  const skirt = canopyPoint(RINGS - 1, i * STEPS_PER_GORE, u, floorY, _skirt);
  const w = k / (LINE_POINTS - 1);
  swivelPoint(u, floorY, out);
  const slack = smoothstep(0, 0.7, u);
  const lump =
    0.2 * slack * Math.sin(i * 2.4 + 5 * w) * Math.sin(Math.PI * w);
  out.x = lerp(skirt.x, out.x, w) + lump;
  out.z = lerp(skirt.z, out.z, w) + lump * 0.4;
  out.y = lerp(skirt.y, out.y, w) - slack * 4 * w * (1 - w) * 1.3;
  if (u > 0) out.y = Math.max(out.y, floorY + 0.015);
  return out;
}

/** Where the suspension lines meet, above the probe's bridle. */
export function swivelPoint(u: number, floorY: number, out: Vec3Out): Vec3Out {
  const v = Math.max(0, u);
  const slip = 1.1 * (1 - Math.exp(-v * 1.6));
  out.x = WIND[0] * slip;
  out.z = WIND[1] * slip;
  out.y = Math.max(SWIVEL_Y - 1.2 * v - 1.6 * v * v, floorY + 0.03);
  return out;
}

export const BRIDLE_LEGS = 3;

/** Bridle attachment on the probe's upper deck. */
export function bridlePoint(leg: number, u: number, out: Vec3Out): Vec3Out {
  const a = (leg / BRIDLE_LEGS) * Math.PI * 2 + 0.5;
  // Slack legs hang over the downwind rim.
  const slack = smoothstep(0, 0.5, u);
  const side = (leg - (BRIDLE_LEGS - 1) / 2) * 0.22;
  out.x = lerp(Math.cos(a) * 0.34, WIND[0] * 0.6 - WIND[1] * side, slack);
  out.z = lerp(Math.sin(a) * 0.34, WIND[1] * 0.6 + WIND[0] * side, slack);
  out.y = lerp(0.29, 0.1 - SINK_M, slack);
  return out;
}

export function canopyIndex(): number[] {
  const idx: number[] = [];
  for (let ring = 0; ring < RINGS - 1; ring++) {
    if (ring === DISK_RINGS - 1) continue;
    for (let j = 0; j < SECTORS; j++) {
      const a = ring * SECTORS + j;
      const b = ring * SECTORS + ((j + 1) % SECTORS);
      idx.push(a, a + SECTORS, b, b, a + SECTORS, b + SECTORS);
    }
  }
  return idx;
}
