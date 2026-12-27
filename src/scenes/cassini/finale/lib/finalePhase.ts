// Derived HUD state for the finale, all pure functions of t.

import {
  getFinaleSubphase,
  getFinaleSubphaseProgress,
  SUBPHASE_THRESHOLDS,
} from "../data/subphases";
import { nextDive } from "../data/diveTable";
import {
  DISINTEGRATION_T_START,
  TERMINAL_T_START,
} from "../../data/missionConstants";
import { tToDateMs } from "../../data/missionDates";
import { RING_CROSSING_T_VALUES } from "../../data/phases";
import { missionToDisplay } from "../../lib/tRemap";
import { DIVE_LEGS, SWING_T_START, finaleOrbitState } from "./finaleOrbit";

export type DownlinkState = "active" | "transmit" | "degraded" | "lost";

export function getDownlinkState(t: number): DownlinkState {
  const ph = getFinaleSubphase(t);
  if (ph === "los") return "lost";
  if (t >= DISINTEGRATION_T_START) return "degraded";
  if (RING_CROSSING_T_VALUES.some((ct) => Math.abs(t - ct) < 0.0005)) {
    return "transmit";
  }
  return "active";
}

export function downlinkLabel(s: DownlinkState): string {
  switch (s) {
    case "active":   return "DOWNLINK ACTIVE";
    case "transmit": return "TRANSMITTING";
    case "degraded": return "SIGNAL DEGRADED";
    case "lost":     return "SIGNAL LOST";
  }
}

const KM_PER_UNIT = 334.822;
const SATURN_RADIUS_KM = 60268;
// km^3/s^2
const SATURN_GM = 37931207.7;
// JPL Horizons, September 2017.
const APOAPSIS_KM = 1275000;
const ENTRY_ALTITUDE_KM = 1900;
const LOS_ALTITUDE_KM = 1500;

/** Radius and speed on the real orbit at the drawn true anomaly. */
function realOrbit(t: number): { radiusKm: number; speedKms: number } {
  const { trueAnomaly, periapse } = finaleOrbitState(
    Math.max(SWING_T_START, t),
  );
  const periapsisKm = periapse * KM_PER_UNIT;
  const a = (periapsisKm + APOAPSIS_KM) / 2;
  const e = (APOAPSIS_KM - periapsisKm) / (APOAPSIS_KM + periapsisKm);
  let radiusKm = (a * (1 - e * e)) / (1 + e * Math.cos(trueAnomaly));

  if (t >= TERMINAL_T_START) {
    const d0 = missionToDisplay(TERMINAL_T_START);
    const f = (missionToDisplay(t) - d0) / (1 - d0);
    radiusKm =
      SATURN_RADIUS_KM +
      ENTRY_ALTITUDE_KM +
      (LOS_ALTITUDE_KM - ENTRY_ALTITUDE_KM) * f;
  } else if (periapse === DIVE_LEGS[2].periapse) {
    radiusKm = Math.max(radiusKm, SATURN_RADIUS_KM + ENTRY_ALTITUDE_KM);
  }

  const speedKms = Math.sqrt(SATURN_GM * (2 / radiusKm - 1 / a));
  return { radiusKm, speedKms };
}

// Altitude above Saturn's 1-bar level, in km.
export function getAltitudeKm(t: number): number {
  return realOrbit(t).radiusKm - SATURN_RADIUS_KM;
}

// Bus skin temperature in Kelvin (~120 K cruise -> ~1500 K at LOS).
export function getSkinTemperatureK(t: number): number {
  const ph = getFinaleSubphase(t);
  if (ph === "pre" || ph === "dives") return 120;
  if (ph === "final5") {
    const p = getFinaleSubphaseProgress(t);
    return 120 + p * 80;
  }
  if (ph === "plunge") {
    const p = getFinaleSubphaseProgress(t);
    return 200 + p * 1200;
  }
  return 1500;
}

// Structural integrity 0..1, cascading to 0 through plunge via smoothstep.
export function getStructuralIntegrity(t: number): number {
  if (t < DISINTEGRATION_T_START) return 1;
  const { plasma } = SUBPHASE_THRESHOLDS;
  const p =
    t < plasma
      ? (0.7 * (t - DISINTEGRATION_T_START)) / (plasma - DISINTEGRATION_T_START)
      : 0.7 + getFinaleSubphaseProgress(t) * 0.3;
  return Math.max(0, 1 - p * p * (3 - 2 * p));
}

// Seconds until the next periapse/dive, or null outside the dive window.
export function timeToNextDiveSec(t: number): number | null {
  const ph = getFinaleSubphase(t);
  if (ph === "los" || ph === "plasma" || ph === "plunge") return null;
  const upcoming = nextDive(t);
  if (!upcoming) return null;
  return (upcoming.dateMs - tToDateMs(t)) / 1000;
}

export function formatCountdown(sec: number | null): string {
  if (sec === null) return "—";
  const s = Math.abs(sec);
  if (s > 86400) {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `T-${d}d ${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return `T-${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${ss.toString().padStart(2, "0")}`;
}

export function getFinaleVelocityKms(t: number): number {
  return realOrbit(t).speedKms;
}
