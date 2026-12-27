import { describe, expect, it } from "vitest";
import { TERMINAL_T_START } from "../../data/missionConstants";
import { tToDateMs } from "../../data/missionDates";
import { RING_CROSSING_T_VALUES } from "../../data/phases";
import { missionToDisplay } from "../../lib/tRemap";
import { nextDive } from "../data/diveTable";
import {
  DIVE_LEGS,
  SWING_T_END,
  SWING_T_START,
  finaleOrbitState,
} from "./finaleOrbit";
import {
  getAltitudeKm,
  getDownlinkState,
  getFinaleVelocityKms,
  timeToNextDiveSec,
} from "./finalePhase";

const SATURN_RADIUS_KM = 60268;
const STEPS = 20000;
const times = Array.from(
  { length: STEPS + 1 },
  (_, i) => SWING_T_START + ((1 - SWING_T_START) * i) / STEPS,
);

/** Mission t of the drawn periapsis on the first gap dive. */
function firstDivePeriapsisT(): number {
  let best = SWING_T_END;
  let radius = Infinity;
  for (let t = SWING_T_END; t < TERMINAL_T_START; t += 1e-6) {
    const s = finaleOrbitState(t);
    if (s.periapse === DIVE_LEGS[0].periapse && s.radius < radius) {
      best = t;
      radius = s.radius;
    }
  }
  return best;
}

describe("finale telemetry", () => {
  it("reads the real altitude and speed at the first dive periapsis", () => {
    const t = firstDivePeriapsisT();
    expect(Math.abs(getAltitudeKm(t) - 3013)).toBeLessThan(15);
    expect(Math.abs(getFinaleVelocityKms(t) - 33.8)).toBeLessThan(0.2);
  });

  it("reads apoapse at the SWING AROUND boundary", () => {
    expect(Math.abs(getAltitudeKm(SWING_T_END) - 1214732)).toBeLessThan(2000);
    expect(getFinaleVelocityKms(SWING_T_END)).toBeLessThan(4);
  });

  it("holds the opening state before SWING AROUND", () => {
    expect(getAltitudeKm(0.9)).toBe(getAltitudeKm(SWING_T_START));
    expect(getFinaleVelocityKms(0.9)).toBe(getFinaleVelocityKms(SWING_T_START));
  });

  it("has a continuous altitude", () => {
    for (let i = 1; i < times.length; i++) {
      const before = getAltitudeKm(times[i - 1]!) + SATURN_RADIUS_KM;
      const after = getAltitudeKm(times[i]!) + SATURN_RADIUS_KM;
      expect(Math.abs(after - before) / before).toBeLessThan(0.02);
    }
  });

  it("never exceeds 36 km/s", () => {
    for (const t of times) {
      expect(getFinaleVelocityKms(t)).toBeLessThanOrEqual(36);
    }
  });

  it("stays at or above 1,900 km on the entry leg", () => {
    const entry = times.filter(
      (x) =>
        x < TERMINAL_T_START &&
        finaleOrbitState(x).periapse === DIVE_LEGS[2].periapse,
    );
    expect(entry.length).toBeGreaterThan(0);
    for (const t of entry) {
      expect(getAltitudeKm(t)).toBeGreaterThanOrEqual(1900 - 1e-6);
    }
    const step =
      getAltitudeKm(TERMINAL_T_START) - getAltitudeKm(TERMINAL_T_START - 1e-9);
    expect(Math.abs(step)).toBeLessThan(5);
  });

  it("descends from 1,900 km to 1,500 km evenly in display time", () => {
    const d0 = missionToDisplay(TERMINAL_T_START);
    expect(getAltitudeKm(TERMINAL_T_START)).toBeCloseTo(1900, 6);
    expect(getAltitudeKm(1)).toBeCloseTo(1500, 6);
    for (const t of [0.996, 0.998, 0.9995]) {
      const f = (missionToDisplay(t) - d0) / (1 - d0);
      expect(getAltitudeKm(t)).toBeCloseTo(1900 - 400 * f, 6);
    }
  });

  it("counts down to the next dive by date", () => {
    const t = SWING_T_END;
    const sec = (nextDive(t)!.dateMs - tToDateMs(t)) / 1000;
    expect(timeToNextDiveSec(t)).toBeCloseTo(sec, 3);
  });

  it("transmits at each gap crossing", () => {
    for (const t of RING_CROSSING_T_VALUES) {
      expect(getDownlinkState(t)).toBe("transmit");
    }
  });
});
