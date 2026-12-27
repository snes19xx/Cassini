// Cassini's speed and distance from Earth, from JPL Horizons tables.

import { tToDateMs } from "../data/missionDates";
import { getActiveTableau } from "../data/tableaus";
import trajectories from "../data/trajectories.json";
import { getFinaleVelocityKms } from "../finale/lib/finalePhase";

export interface MissionSpeed {
  kms: number;
  /** Body the speed is measured against. */
  frame: string;
}

const MOON_SPEED: Record<string, { speedKms: number }> = trajectories.flybys;
const PORTRAIT_SPEED: Record<string, number> = trajectories.portraitSpeedKms;

/** Linear lookup in sorted [epoch ms, value] rows, clamped at both ends. */
function lookup(rows: number[][], ms: number): number {
  let lo = 0;
  let hi = rows.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rows[mid]![0]! <= ms) lo = mid;
    else hi = mid;
  }
  const [ms0, v0] = rows[lo] as [number, number];
  const [ms1, v1] = rows[hi] as [number, number];
  const f = Math.min(1, Math.max(0, (ms - ms0) / (ms1 - ms0)));
  return v0 + (v1 - v0) * f;
}

/** Speed at mission t, against the body that matters in that scene. */
export function missionSpeed(t: number): MissionSpeed {
  const { id, kind } = getActiveTableau(t);
  if (kind === "cruise") {
    return { kms: lookup(trajectories.sunSpeedKms, tToDateMs(t)), frame: "Sun" };
  }
  if (kind === "finale") {
    return { kms: getFinaleVelocityKms(t), frame: "Saturn" };
  }
  const moon = MOON_SPEED[id];
  if (moon) {
    return {
      kms: moon.speedKms,
      frame: id.charAt(0).toUpperCase() + id.slice(1),
    };
  }
  return {
    kms:
      PORTRAIT_SPEED[id] ?? lookup(trajectories.saturnSpeedKms, tToDateMs(t)),
    frame: "Saturn",
  };
}

/** Distance from Earth in millions of km. */
export function earthRangeMkm(t: number): number {
  return lookup(trajectories.earthRangeMkm, tToDateMs(t));
}
