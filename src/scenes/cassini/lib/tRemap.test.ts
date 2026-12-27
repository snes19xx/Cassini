// REMAP_POINTS needs an anchor wherever a late tableau window starts.

import { describe, expect, it } from "vitest";
import {
  DESCENT_VIEW_END_T,
  DESCENT_VIEW_T,
  DISINTEGRATION_T_START,
  FULL_MISSION_SECONDS,
  HUYGENS_SEPARATION_T,
  TERMINAL_T_START,
  TOUCHDOWN,
} from "../data/missionConstants";
import { TABLEAUS } from "../data/tableaus";
import { displayToMission, missionToDisplay, REMAP_POINTS } from "./tRemap";

// SATURN STUDIES starts here.
const ANCHORED_FROM = 0.810;

describe("REMAP_POINTS table", () => {
  it("starts at [0, 0] and ends at [1, 1]", () => {
    expect(REMAP_POINTS[0]).toEqual([0, 0]);
    expect(REMAP_POINTS[REMAP_POINTS.length - 1]).toEqual([1, 1]);
  });

  it("is strictly increasing in BOTH columns (bijection precondition)", () => {
    for (let i = 1; i < REMAP_POINTS.length; i++) {
      const [m0, d0] = REMAP_POINTS[i - 1]!;
      const [m1, d1] = REMAP_POINTS[i]!;
      expect(m1, `mission column at index ${i}`).toBeGreaterThan(m0);
      expect(d1, `display column at index ${i}`).toBeGreaterThan(d0);
    }
  });

  it("has an anchor at EVERY tableau boundary from the late mission on", () => {
    const anchorMissionTs = new Set(REMAP_POINTS.map(([m]) => m));
    for (const tab of TABLEAUS) {
      if (tab.tStart >= ANCHORED_FROM) {
        expect(
          anchorMissionTs.has(tab.tStart),
          `tableau "${tab.id}" starts at ${tab.tStart} with no anchor`,
        ).toBe(true);
      }
    }
    expect(missionToDisplay(1)).toBe(1);
    expect(missionToDisplay(1.0001)).toBe(1);
  });
});

describe("missionToDisplay / displayToMission", () => {
  it("round-trips across a fine sweep of t", () => {
    for (let i = 0; i <= 1000; i++) {
      const t = i / 1000;
      const rt = displayToMission(missionToDisplay(t));
      expect(Math.abs(rt - t), `round-trip at t=${t}`).toBeLessThan(1e-9);
    }
  });

  it("round-trips at every anchor exactly", () => {
    for (const [m, d] of REMAP_POINTS) {
      expect(missionToDisplay(m)).toBeCloseTo(d, 12);
      expect(displayToMission(d)).toBeCloseTo(m, 12);
    }
  });

  it("clamps out-of-range input", () => {
    expect(missionToDisplay(-0.5)).toBe(0);
    expect(missionToDisplay(1.5)).toBe(1);
    expect(displayToMission(-0.5)).toBe(0);
    expect(displayToMission(1.5)).toBe(1);
  });

  it("is monotonic (no local reversals a scrubber would feel)", () => {
    let prev = -Infinity;
    for (let i = 0; i <= 2000; i++) {
      const d = missionToDisplay(i / 2000);
      expect(d).toBeGreaterThanOrEqual(prev);
      prev = d;
    }
  });
});

describe("segment lengths", () => {
  // [mission t start, mission t end, seconds] for every segment outside Titan.
  const SECONDS: [number, number, number][] = [
    [0, 0.18, 4.265],
    [0.18, 0.253196, 12.945],
    [0.253196, 0.33677, 14.779],
    [0.33677, 0.352, 6.867],
    [0.352, 0.353, 1.144],
    [0.42, 0.421, 0.187],
    [0.421, 0.44, 6.0],
    [0.44, 0.44756, 3.6],
    [0.44756, 0.497, 7.2],
    [0.497, 0.501, 3.345],
    [0.501, 0.522, 4.182],
    [0.522, 0.551, 5.018],
    [0.551, 0.593402, 5.855],
    [0.593402, 0.619, 6.0],
    [0.619, 0.637, 6.0],
    [0.637, 0.659, 6.0],
    [0.659, 0.687, 7.2],
    [0.687, 0.699, 7.2],
    [0.699, 0.722, 6.0],
    [0.722, 0.739519, 4.8],
    [0.739519, 0.791065, 7.201],
    [0.791065, 0.81, 4.8],
    [0.81, 0.87, 12.41],
    [0.87, 0.945, 13.0],
    [0.945, 0.978, 30.99],
    [0.978, TERMINAL_T_START, 60.0],
    [TERMINAL_T_START, DISINTEGRATION_T_START, 23.7],
    [DISINTEGRATION_T_START, 1, 7.29],
  ];
  const seconds = (t0: number, t1: number) =>
    (missionToDisplay(t1) - missionToDisplay(t0)) * FULL_MISSION_SECONDS;

  it.each(SECONDS)("%f to %f lasts %f s", (t0, t1, want) => {
    expect(Math.abs(seconds(t0, t1) - want)).toBeLessThan(0.01);
  });

  it("times the Huygens landing", () => {
    expect(seconds(HUYGENS_SEPARATION_T, DESCENT_VIEW_T)).toBeCloseTo(2.5, 1);
    expect(seconds(DESCENT_VIEW_T, TOUCHDOWN)).toBeCloseTo(20, 2);
    expect(seconds(TOUCHDOWN, DESCENT_VIEW_END_T)).toBeCloseTo(4, 2);
    expect(seconds(DESCENT_VIEW_END_T, 0.42)).toBeCloseTo(4, 2);
  });
});
