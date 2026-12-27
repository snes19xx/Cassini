import { describe, expect, it } from "vitest";
import { beginFrame, frameNowMs, perFrame, stepClock } from "./frameClock";

describe("stepClock", () => {
  it("measures the gap between frame timestamps", () => {
    beginFrame(1000);
    const clock = { oldTime: 1000, elapsedTime: 0 };
    beginFrame(1000 + 1000 / 120);
    expect(stepClock(clock)).toBeCloseTo(1 / 120, 10);
    beginFrame(1000 + 2000 / 120);
    expect(stepClock(clock)).toBeCloseTo(1 / 120, 10);
    expect(clock.elapsedTime).toBeCloseTo(2 / 120, 10);
  });

  it("holds still within a frame", () => {
    beginFrame(5000);
    const clock = { oldTime: 4990, elapsedTime: 0 };
    expect(stepClock(clock)).toBeCloseTo(0.01, 10);
    expect(stepClock(clock)).toBe(0);
    expect(frameNowMs()).toBe(5000);
  });

  it("never runs backwards", () => {
    beginFrame(100);
    expect(stepClock({ oldTime: 104, elapsedTime: 0 })).toBe(0);
  });
});

describe("perFrame", () => {
  it("keeps the 60 fps factor at 60 fps", () => {
    expect(perFrame(0.05, 1 / 60)).toBeCloseTo(0.05, 10);
  });

  it("decays the same amount per second at any refresh rate", () => {
    const left = (fps: number) => Math.pow(1 - perFrame(0.05, 1 / fps), fps);
    expect(left(120)).toBeCloseTo(left(60), 10);
    expect(left(240)).toBeCloseTo(left(60), 10);
  });
});
