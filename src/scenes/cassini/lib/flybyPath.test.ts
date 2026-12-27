import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { FLYBYS, flybyFor } from "../data/flybys";
import { FULL_MISSION_SECONDS } from "../data/missionConstants";
import { TABLEAUS, type Tableau } from "../data/tableaus";
import trajectories from "../data/trajectories.json";
import {
  FLYBY_SPAN,
  flybyCoast,
  flybyDistance,
  flybyPosition,
} from "./flybyPath";
import { displayToMission, missionToDisplay } from "./tRemap";

// Model half-span times MOON_TABLEAU_SCALE.
const HULL_HALF_SPAN = 13 * 0.17;

const byId = (id: string): Tableau => TABLEAUS.find((t) => t.id === id)!;

function at(id: string, t: number): THREE.Vector3 {
  return flybyPosition(id, t, new THREE.Vector3())!.clone();
}

/** Positions across the tableau window, evenly spaced in display time. */
function walk(id: string, steps: number): { t: number; pos: THREE.Vector3 }[] {
  const d0 = missionToDisplay(byId(id).tStart);
  const d1 = missionToDisplay(byId(id).tEnd);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = displayToMission(d0 + ((d1 - d0) * i) / steps);
    return { t, pos: at(id, t) };
  });
}

function frames(id: string): number {
  const d0 = missionToDisplay(byId(id).tStart);
  const d1 = missionToDisplay(byId(id).tEnd);
  return Math.floor((d1 - d0) * FULL_MISSION_SECONDS * 60);
}

const IDS = FLYBYS.map((f) => f.tableauId);

describe("flybyPosition", () => {
  it.each(IDS)("%s is closest at the flyby t", (id) => {
    const { t, drawnMiss } = flybyFor(id)!;
    const miss = byId(id).moonEffectiveRadius! * drawnMiss;
    expect(Math.abs(at(id, t).length() / miss - 1)).toBeLessThan(0.01);

    const dists = walk(id, 400).map((s) => ({ t: s.t, r: s.pos.length() }));
    for (let i = 1; i < dists.length; i++) {
      const a = dists[i - 1]!;
      const b = dists[i]!;
      if (b.t <= t) expect(b.r, String(b.t)).toBeLessThan(a.r);
      if (a.t >= t) expect(b.r, String(b.t)).toBeGreaterThan(a.r);
    }
  });

  it.each(["enceladus", "rhea"])("%s moves evenly in display time", (id) => {
    const path = walk(id, frames(id));
    const steps = path
      .slice(1)
      .map((s, i) => s.pos.distanceTo(path[i]!.pos));
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.05);
  });

  it.each(IDS)("%s keeps the hull off the moon", (id) => {
    const radius = byId(id).moonEffectiveRadius!;
    for (const s of walk(id, 400)) {
      expect(s.pos.length() - HULL_HALF_SPAN).toBeGreaterThan(radius);
    }
  });

  it.each(IDS)("%s passes in plain view of the preset camera", (id) => {
    const tab = byId(id);
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 1e5);
    camera.position.fromArray(tab.camera.pos);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const cassini = at(id, flybyFor(id)!.t);
    const ndc = cassini.clone().project(camera);
    expect(Math.abs(ndc.x)).toBeLessThan(0.9);
    // The timeline covers the bottom of the frame.
    expect(ndc.y).toBeGreaterThan(-0.6);
    expect(ndc.y).toBeLessThan(0.8);

    const toCassini = cassini.clone().sub(camera.position);
    const range = toCassini.length();
    const ray = new THREE.Ray(camera.position, toCassini.normalize());
    const moon = new THREE.Sphere(
      new THREE.Vector3(),
      tab.moonEffectiveRadius!,
    );
    const hit = ray.intersectSphere(moon, new THREE.Vector3());
    if (hit) expect(hit.distanceTo(camera.position)).toBeGreaterThan(range);
  });

  it.each(IDS)("%s covers FLYBY_SPAN miss distances", (id) => {
    const f = trajectories.flybys[id as keyof typeof trajectories.flybys];
    const path = walk(id, 400);
    const length = path
      .slice(1)
      .reduce((sum, s, i) => sum + s.pos.distanceTo(path[i]!.pos), 0);
    const miss = byId(id).moonEffectiveRadius! * flybyFor(id)!.drawnMiss;
    expect(f.points).toHaveLength(65);
    // Tethys and Dione speed up away from closest approach.
    expect(length / miss / (2 * FLYBY_SPAN[id]!)).toBeGreaterThan(0.95);
    expect(length / miss / (2 * FLYBY_SPAN[id]!)).toBeLessThan(1.1);
  });

  it("clamps outside the window", () => {
    const { tStart, tEnd } = byId("dione");
    expect(at("dione", 0).distanceTo(at("dione", tStart))).toBe(0);
    expect(at("dione", 1).distanceTo(at("dione", tEnd))).toBe(0);
  });

  it("turns only about Y", () => {
    const miss = byId("rhea").moonEffectiveRadius! * flybyFor("rhea")!.drawnMiss;
    const mid = trajectories.flybys.rhea.points[32]!;
    const pos = at("rhea", flybyFor("rhea")!.t);
    expect(pos.y / miss).toBeCloseTo(mid[1]!, 6);

    // Angle from Saturn's direction to Cassini, same sense in both frames.
    const [sx, , sz] = byId("rhea").saturnBackdrop!.pos;
    const saturn = Math.atan2(sz, sx);
    const turn = Math.atan2(pos.z, pos.x) - saturn;
    const real = Math.atan2(mid[2]!, mid[0]!);
    expect(Math.cos(turn - real)).toBeCloseTo(1, 6);
  });

  it("is null without a flyby", () => {
    for (const tab of TABLEAUS.filter((t) => !IDS.includes(t.id))) {
      expect(flybyPosition(tab.id, tab.tStart, new THREE.Vector3())).toBeNull();
      expect(flybyCoast(tab.id, tab.tStart, new THREE.Vector3())).toBeNull();
    }
  });
});

describe("flybyDistance", () => {
  it.each([
    ["enceladus", 168, 1],
    ["iapetus", 1631, 1],
    ["mimas", 9548, 24.6],
    ["tethys", 38042, 36.3],
    ["dione", 31419, 28.5],
    ["rhea", 70, 0.9],
  ])("%s is %d km up, drawn %dx closer", (id, altitudeKm, closerBy) => {
    const d = flybyDistance(id)!;
    expect(Math.abs(d.altitudeKm - altitudeKm)).toBeLessThan(2);
    expect(d.closerBy).toBeCloseTo(closerBy, 1);
  });

  it("is null where there is no flyby", () => {
    expect(flybyDistance("titan_huygens")).toBeNull();
  });
});

describe("flybyCoast", () => {
  it.each(IDS)("%s carries on past the window", (id) => {
    const { tStart, tEnd } = byId(id);
    const step = 1 / 60 / FULL_MISSION_SECONDS;
    for (const [edge, dir] of [
      [tStart, -1],
      [tEnd, 1],
    ] as const) {
      const d = missionToDisplay(edge);
      const [inside, end, outside] = [-1, 0, 1].map((k) =>
        flybyCoast(
          id,
          displayToMission(d + k * dir * step),
          new THREE.Vector3(),
        )!,
      );
      expect(end!.distanceTo(at(id, edge))).toBeLessThan(1e-9);
      const ratio =
        outside!.distanceTo(end!) / end!.distanceTo(inside!);
      expect(ratio).toBeCloseTo(1, 1);
    }
  });
});
