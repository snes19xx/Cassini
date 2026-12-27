import { describe, expect, it } from "vitest";
import {
  DESCENT_VIEW_END_T,
  DESCENT_VIEW_T,
  TOUCHDOWN,
} from "../data/missionConstants";
import { inDescentView, titanCameraMode } from "./titanCamera";

describe("inDescentView", () => {
  it("covers the parachute and the surface, and nothing else", () => {
    expect(inDescentView(DESCENT_VIEW_T - 1e-6, null)).toBe(false);
    expect(inDescentView(DESCENT_VIEW_T, null)).toBe(true);
    expect(inDescentView(TOUCHDOWN, null)).toBe(true);
    expect(inDescentView(DESCENT_VIEW_END_T, null)).toBe(false);
    expect(inDescentView(0.45, "shoulder")).toBe(false);
  });

  it("yields to the wide camera", () => {
    expect(inDescentView(TOUCHDOWN, "wide")).toBe(false);
    expect(inDescentView(TOUCHDOWN, "shoulder")).toBe(true);
  });

  it("only runs while the shoulder camera is scheduled", () => {
    for (let i = 0; i < 100; i++) {
      const t =
        DESCENT_VIEW_T + ((DESCENT_VIEW_END_T - DESCENT_VIEW_T) * i) / 100;
      expect(titanCameraMode(t, null), `t=${t}`).toBe("shoulder");
    }
  });
});
