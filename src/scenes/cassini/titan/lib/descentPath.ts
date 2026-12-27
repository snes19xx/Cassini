// Huygens from parachute to rest as a pure function of mission t.
// Metres in a frame centred on the falling probe: +Y up, +X east, -Z north.

import {
  DESCENT_VIEW_END_T,
  DESCENT_VIEW_T,
  FULL_MISSION_SECONDS,
  TOUCHDOWN,
} from "../../data/missionConstants";
import type { Vec3Out } from "../../lib/huygensDescent";
import { missionToDisplay } from "../../lib/tRemap";
import profile from "../data/descentProfile.json";
import { clamp01, lerp, monotoneCubic, smoothstep } from "./curves";

export interface DescentReading {
  altKm: number;
  speedKmh: number;
  windKmh: number;
  mbar: number;
  tempC: number;
}

const seconds = (t: number) => missionToDisplay(t) * FULL_MISSION_SECONDS;
const VIEW_START_S = seconds(DESCENT_VIEW_T);

export const FALL_SECONDS = seconds(TOUCHDOWN) - VIEW_START_S;
export const VIEW_SECONDS = seconds(DESCENT_VIEW_END_T) - VIEW_START_S;

/** Playback seconds at 1x after the cut to the parachute. */
export function descentClock(t: number): number {
  return seconds(t) - VIEW_START_S;
}

const TOUCHDOWN_MS = 4.7;

const cubeRootAltKm = monotoneCubic(
  [0, 0.25, 0.5, 0.72, 0.9, 1],
  [150, 60, 20, 5, 0.5, 0].map(Math.cbrt),
);

/** Altitude in km at clock second s. */
export function altitudeKmAt(s: number): number {
  const p = clamp01(s / FALL_SECONDS);
  const root = cubeRootAltKm(p);
  return root * root * root + (TOUCHDOWN_MS * FALL_SECONDS * (1 - p)) / 1000;
}

export function altitudeKm(t: number): number {
  return altitudeKmAt(descentClock(t));
}

export const PROFILE: readonly ({ s: number } & DescentReading)[] = profile;

/** Huygens' readings at an altitude, interpolated between profile rows. */
export function readingAt(altKm: number): DescentReading {
  const first = PROFILE[0]!;
  const last = PROFILE[PROFILE.length - 1]!;
  if (altKm >= first.altKm) return first;
  if (altKm <= last.altKm) return last;
  let i = 1;
  while (PROFILE[i]!.altKm > altKm) i++;
  const a = PROFILE[i - 1]!;
  const b = PROFILE[i]!;
  const k = (a.altKm - altKm) / (a.altKm - b.altKm);
  return {
    altKm,
    speedKmh: lerp(a.speedKmh, b.speedKmh, k),
    windKmh: lerp(a.windKmh, b.windKmh, k),
    mbar: lerp(a.mbar, b.mbar, k),
    tempC: lerp(a.tempC, b.tempC, k),
  };
}

/** Huygens' readings at mission t, at rest from TOUCHDOWN on. */
export function readingAtT(t: number): DescentReading {
  const reading = readingAt(altitudeKm(t));
  return t < TOUCHDOWN ? reading : { ...reading, speedKmh: 0 };
}

/** Height of the probe's centre above the ground at first contact. */
export const PROBE_REST_M = 0.2;
export const SINK_M = 0.12;
const SLIDE_M = 0.35;

/** Downwind on the ground, east and south. */
export const WIND: readonly [number, number] = [-0.72, -0.694];

/** Ground height in the probe frame. */
export function groundY(s: number): number {
  return -(altitudeKmAt(s) * 1000 + PROBE_REST_M);
}

const driftKm = monotoneCubic([0, 1, 7, 20, 40, 150], [0, 0.05, 0.7, 5, 14, 60]);

/** Ground point under the probe, metres east and south of the landing site. */
export function groundTrack(s: number): [number, number] {
  const d = driftKm(altitudeKmAt(s)) * 1000;
  return [-0.94 * d, 0.34 * d];
}

// Spin rate in rad/s before and after the reversal.
const SPIN_0 = 0.95;
const SPIN_1 = -0.55;
const REVERSAL_S = 7;
const REVERSAL_WIDTH_S = 1.8;

function spinIntegral(s: number): number {
  const mean = (SPIN_0 + SPIN_1) / 2;
  const half = (SPIN_0 - SPIN_1) / 2;
  const x = (s - REVERSAL_S) / REVERSAL_WIDTH_S;
  return mean * s - half * REVERSAL_WIDTH_S * Math.log(Math.cosh(x));
}

const SPIN_STOP_S = 0.5;

/** Spin about the vertical in radians, reversing once as Huygens did. */
export function spinAngle(s: number): number {
  const over = Math.max(0, s - FALL_SECONDS);
  const run = SPIN_STOP_S * (1 - Math.exp(-over / SPIN_STOP_S));
  return spinIntegral(Math.min(s, FALL_SECONDS) + run) - spinIntegral(0);
}

/** Pendulum tilt of the probe and canopy, radians about x and z. */
export function sway(s: number): [number, number] {
  const calm = 1 - smoothstep(FALL_SECONDS - 3, FALL_SECONDS, s);
  const amp = lerp(0.085, 0.04, smoothstep(0, 12, s)) * calm;
  return [
    amp * (Math.sin(1.55 * s + 0.6) + 0.35 * Math.sin(2.7 * s)),
    amp * (0.8 * Math.sin(1.25 * s + 2.1) + 0.3 * Math.sin(3.1 * s + 1)),
  ];
}

/** Height over the probe that it and the canopy swing about. */
export const SWING_PIVOT_M = 5;

/** Probe centre in the frame: swinging, then sinking in and sliding. */
export function probeOffset(s: number, out: Vec3Out): Vec3Out {
  const [rx, rz] = sway(s);
  const u = Math.max(0, s - FALL_SECONDS);
  const sink = SINK_M * (1 - Math.exp(-u * 9));
  const slide = SLIDE_M * (1 - Math.exp(-u * 3.2));
  const hop = 0.05 * Math.exp(-u * 5) * Math.max(0, Math.sin(u * 9));
  out.x = WIND[0] * slide + SWING_PIVOT_M * Math.sin(rz);
  out.y = hop - sink + SWING_PIVOT_M * (1 - Math.cos(rz) * Math.cos(rx));
  out.z = WIND[1] * slide - SWING_PIVOT_M * Math.cos(rz) * Math.sin(rx);
  return out;
}

/** Rocking after contact, radians, settling to a slight lean. */
export function restTilt(s: number): number {
  const u = Math.max(0, s - FALL_SECONDS);
  return 0.07 * (1 - Math.exp(-u * 4)) + 0.1 * Math.exp(-u * 3) * Math.sin(u * 11);
}

const FADE_S = 0.4;

/** Opacity of the haze over the cut in and the cut out. */
export function cutHaze(s: number): number {
  const near = Math.min(Math.abs(s), Math.abs(s - VIEW_SECONDS));
  return 1 - smoothstep(0, FADE_S, near);
}
