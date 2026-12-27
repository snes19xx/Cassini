import { describe, expect, it } from "vitest";
import {
  DESCENT_VIEW_END_T,
  DESCENT_VIEW_T,
  TOUCHDOWN,
} from "../../data/missionConstants";
import {
  FALL_SECONDS,
  PROFILE,
  VIEW_SECONDS,
  altitudeKm,
  altitudeKmAt,
  cutHaze,
  descentClock,
  readingAt,
  readingAtT,
  spinAngle,
} from "./descentPath";

const tAt = (p: number) => DESCENT_VIEW_T + (TOUCHDOWN - DESCENT_VIEW_T) * p;

describe("descent profile", () => {
  it("runs forward in time and down to the ground", () => {
    for (let i = 1; i < PROFILE.length; i++) {
      expect(PROFILE[i]!.s).toBeGreaterThan(PROFILE[i - 1]!.s);
      expect(PROFILE[i]!.altKm).toBeLessThan(PROFILE[i - 1]!.altKm);
    }
    expect(PROFILE[PROFILE.length - 1]!.altKm).toBe(0);
  });

  it("is exact at the rows", () => {
    for (const row of PROFILE) {
      const got = readingAt(row.altKm);
      expect(got.speedKmh).toBeCloseTo(row.speedKmh, 9);
      expect(got.windKmh).toBeCloseTo(row.windKmh, 9);
      expect(got.mbar).toBeCloseTo(row.mbar, 9);
      expect(got.tempC).toBeCloseTo(row.tempC, 9);
    }
  });

  it("gains pressure all the way down", () => {
    let prev = readingAt(200);
    for (let km = 152; km >= 0; km -= 0.25) {
      const now = readingAt(km);
      expect(now.mbar, `mbar at ${km}`).toBeGreaterThanOrEqual(prev.mbar);
      prev = now;
    }
  });

  it("reads a falling probe until TOUCHDOWN and a still one after", () => {
    expect(readingAtT(TOUCHDOWN - 1e-6).speedKmh).toBeGreaterThan(10);
    for (const t of [TOUCHDOWN, 0.397, DESCENT_VIEW_END_T]) {
      expect(readingAtT(t).speedKmh).toBe(0);
      expect(readingAtT(t).altKm).toBeCloseTo(0, 9);
    }
  });
});

describe("altitude", () => {
  it.each([
    [0.25, 60],
    [0.5, 20],
    [0.72, 5],
    [0.9, 0.5],
  ])("at %f of the fall is near %f km", (p, km) => {
    expect(altitudeKm(tAt(p)) / km).toBeGreaterThan(0.9);
    expect(altitudeKm(tAt(p)) / km).toBeLessThan(1.1);
  });

  it("falls monotonically", () => {
    let prev = Infinity;
    for (let i = 0; i <= 1000; i++) {
      const km = altitudeKm(tAt(i / 1000));
      expect(km).toBeLessThan(prev);
      prev = km;
    }
  });

  it("is zero from TOUCHDOWN on", () => {
    for (const t of [TOUCHDOWN, 0.397, DESCENT_VIEW_END_T, 0.41]) {
      expect(altitudeKm(t)).toBeCloseTo(0, 9);
    }
  });

  it("meets the ground near the real landing speed", () => {
    const ms = (altitudeKmAt(FALL_SECONDS - 0.05) * 1000) / 0.05;
    expect(ms).toBeGreaterThan(4);
    expect(ms).toBeLessThan(7);
  });
});

describe("spin", () => {
  const rate = (s: number) => (spinAngle(s + 1e-3) - spinAngle(s)) / 1e-3;

  it("reverses once on the way down and stops on the ground", () => {
    let flips = 0;
    for (let s = 0.1; s < FALL_SECONDS; s += 0.1) {
      if (Math.sign(rate(s)) !== Math.sign(rate(s - 0.1))) flips++;
    }
    expect(flips).toBe(1);
    expect(Math.abs(rate(VIEW_SECONDS))).toBeLessThan(0.01);
  });
});

describe("cut haze", () => {
  it("is opaque on both cuts and clear between them", () => {
    expect(cutHaze(descentClock(DESCENT_VIEW_T))).toBeCloseTo(1, 6);
    expect(cutHaze(descentClock(DESCENT_VIEW_END_T))).toBeCloseTo(1, 6);
    expect(cutHaze(descentClock(tAt(0.5)))).toBe(0);
    expect(cutHaze(-0.5)).toBe(0);
    expect(cutHaze(VIEW_SECONDS + 0.5)).toBe(0);
  });
});
