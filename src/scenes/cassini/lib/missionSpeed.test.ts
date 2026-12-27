import { describe, expect, it } from "vitest";
import {
  ARRIVAL_CLOSEST_T,
  ARRIVAL_T_END,
  ARRIVAL_T_START,
} from "../arrival/lib/arrivalShot";
import { FLYBYS } from "../data/flybys";
import { tToDateMs } from "../data/missionDates";
import trajectories from "../data/trajectories.json";
import { getFinaleVelocityKms } from "../finale/lib/finalePhase";
import { earthRangeMkm, missionSpeed } from "./missionSpeed";

describe("earthRangeMkm", () => {
  it("starts at Earth", () => {
    expect(earthRangeMkm(0.0001)).toBeLessThan(5);
  });

  it.each([0.5, 0.9])("is a Saturn distance at t %s", (t) => {
    expect(earthRangeMkm(t)).toBeGreaterThan(1190);
    expect(earthRangeMkm(t)).toBeLessThan(1660);
  });
});

describe("missionSpeed", () => {
  it("is heliocentric in cruise", () => {
    for (let t = 0; t < 0.18; t += 0.005) {
      const { kms, frame } = missionSpeed(t);
      expect(frame).toBe("Sun");
      expect(kms).toBeGreaterThan(4);
      expect(kms).toBeLessThan(45);
    }
  });

  it("peaks at closest approach to Saturn", () => {
    let peakT = 0;
    let peak = 0;
    for (let t = ARRIVAL_T_START; t < ARRIVAL_T_END; t += 1e-5) {
      const { kms, frame } = missionSpeed(t);
      expect(frame).toBe("Saturn");
      if (kms > peak) {
        peak = kms;
        peakT = t;
      }
    }
    expect(peak).toBeGreaterThan(28);
    expect(peak).toBeLessThan(31);
    expect(Math.abs(peakT - ARRIVAL_CLOSEST_T)).toBeLessThan(0.002);
  });

  it("has Saturn speeds through the end of the Titan scene", () => {
    const last = trajectories.saturnSpeedKms.at(-1)![0]!;
    expect(tToDateMs(0.42)).toBeLessThan(last);
    expect(missionSpeed(0.4).frame).toBe("Saturn");
  });

  it("reads the encounter speed at each moon", () => {
    expect(Math.abs(missionSpeed(0.45).kms - 8.17)).toBeLessThan(0.05);
    expect(FLYBYS.map((f) => missionSpeed(f.t).frame)).toEqual([
      "Enceladus",
      "Iapetus",
      "Mimas",
      "Tethys",
      "Dione",
      "Rhea",
    ]);
  });

  it("is Saturn-relative in the portraits and the finale", () => {
    expect(missionSpeed(0.84)).toEqual({ kms: 4.2, frame: "Saturn" });
    expect(missionSpeed(0.9)).toEqual({ kms: 1.84, frame: "Saturn" });
    for (const t of [0.95, 0.985, 0.996, 1]) {
      expect(missionSpeed(t)).toEqual({
        kms: getFinaleVelocityKms(t),
        frame: "Saturn",
      });
    }
  });
});
