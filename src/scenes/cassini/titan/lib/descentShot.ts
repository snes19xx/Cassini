// Camera for the Huygens descent as a pure function of the descent clock,
// in the probe frame.

import type { Vec3Out } from "../../lib/huygensDescent";
import { monotoneCubic } from "./curves";
import { FALL_SECONDS, VIEW_SECONDS } from "./descentPath";

export interface DescentView {
  pos: Vec3Out;
  /** Unit look direction. */
  dir: Vec3Out;
  fov: number;
}

const DEG = Math.PI / 180;

// s: clock, from: compass heading from camera to probe, r: horizontal distance,
// y: height over the probe, pitch: look elevation, yaw: aim left of the probe.
const KEYS = [
  { s: 0, from: 112, r: 19, y: -3.4, pitch: 16.5, yaw: 7, fov: 45 },
  { s: 2.6, from: 101, r: 17.8, y: -1.4, pitch: 13, yaw: 7, fov: 46 },
  { s: 5.2, from: 78, r: 14.4, y: 2.6, pitch: -1, yaw: 7, fov: 50 },
  { s: 7.8, from: 47, r: 10.4, y: 6.2, pitch: -21, yaw: 7, fov: 57 },
  { s: 10.4, from: 23, r: 8.3, y: 7.1, pitch: -28.5, yaw: 7, fov: 61 },
  { s: 13.4, from: 6, r: 7.9, y: 6.4, pitch: -27.5, yaw: 7, fov: 61 },
  { s: 16.2, from: -3, r: 7.2, y: 4.2, pitch: -22, yaw: 7, fov: 58 },
  { s: 18.4, from: -7, r: 5.6, y: 1.9, pitch: -15, yaw: 8, fov: 53 },
  { s: FALL_SECONDS, from: -9, r: 3.9, y: 0.62, pitch: -10.5, yaw: 9, fov: 50 },
  { s: VIEW_SECONDS, from: -11, r: 3.6, y: 0.52, pitch: -10, yaw: 9, fov: 50 },
];

const channel = (pick: (k: (typeof KEYS)[number]) => number) =>
  monotoneCubic(
    KEYS.map((k) => k.s),
    KEYS.map(pick),
  );

const from = channel((k) => k.from);
const radius = channel((k) => k.r);
const height = channel((k) => k.y);
const pitch = channel((k) => k.pitch);
const yaw = channel((k) => k.yaw);
const fov = channel((k) => k.fov);

export function descentView(s: number, out: DescentView): DescentView {
  const h = from(s) * DEG;
  const r = radius(s);
  out.pos.x = -Math.sin(h) * r;
  out.pos.y = height(s);
  out.pos.z = Math.cos(h) * r;

  const look = h - yaw(s) * DEG;
  const el = pitch(s) * DEG;
  out.dir.x = Math.sin(look) * Math.cos(el);
  out.dir.y = Math.sin(el);
  out.dir.z = -Math.cos(look) * Math.cos(el);
  out.fov = fov(s);
  return out;
}
