import { tToDateMs } from "@/scenes/cassini/data/missionDates";
import { TABLEAUS } from "@/scenes/cassini/data/tableaus";
import { describe, expect, it } from "vitest";
import { DIVES, DIVE_MARKS, currentDiveIndex } from "./diveTable";

describe("the dive comb", () => {
  it("has all 22 dives", () => {
    expect(DIVES.map((d) => d.index)).toEqual(
      Array.from({ length: 22 }, (_, i) => i + 1),
    );
  });

  it("runs in chronological order on both clocks", () => {
    for (let i = 1; i < DIVES.length; i++) {
      expect(DIVES[i]!.t).toBeGreaterThan(DIVES[i - 1]!.t);
      expect(DIVES[i]!.dateMs).toBeGreaterThan(DIVES[i - 1]!.dateMs);
    }
  });

  it("sits inside the ring dive tableau", () => {
    const tab = TABLEAUS.find((x) => x.id === "finale_ring_dive")!;
    for (const d of DIVES) {
      expect(d.t, d.date).toBeGreaterThanOrEqual(tab.tStart);
      expect(d.t, d.date).toBeLessThan(tab.tEnd);
    }
  });

  it("places each tick on its date", () => {
    for (const d of DIVES) {
      expect(Math.abs(tToDateMs(d.t) - d.dateMs), d.date).toBeLessThan(60000);
    }
  });

  it("marks dives 18 to 22 as the Final Five", () => {
    expect(DIVES.filter((d) => d.isFinalFive).map((d) => d.index)).toEqual([
      18, 19, 20, 21, 22,
    ]);
  });

  it("counts the dives flown", () => {
    expect(currentDiveIndex(DIVES[0]!.t - 1e-6)).toBe(0);
    for (const d of DIVES) expect(currentDiveIndex(d.t)).toBe(d.index);
    expect(currentDiveIndex(1)).toBe(22);
  });

  it("picks the timeline marks from the table", () => {
    expect(DIVE_MARKS.map((d) => d.index)).toEqual([1, 11, 18, 22]);
    for (const d of DIVE_MARKS) expect(DIVES).toContain(d);
  });
});
