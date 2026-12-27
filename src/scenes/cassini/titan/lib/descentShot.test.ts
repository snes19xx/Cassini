import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  FALL_SECONDS,
  VIEW_SECONDS,
  groundY,
  probeOffset,
} from "./descentPath";
import { descentView, type DescentView } from "./descentShot";

const view = (s: number): DescentView =>
  descentView(s, {
    pos: { x: 0, y: 0, z: 0 },
    dir: { x: 0, y: 0, z: 0 },
    fov: 0,
  });

const PROBE_RADIUS = 0.65;
const SAMPLES = Array.from({ length: 200 }, (_, i) => (VIEW_SECONDS * i) / 199);

function cameraAt(s: number, aspect: number): THREE.PerspectiveCamera {
  const v = view(s);
  const cam = new THREE.PerspectiveCamera(v.fov, aspect, 0.1, 1e5);
  cam.position.set(v.pos.x, v.pos.y, v.pos.z);
  cam.lookAt(v.pos.x + v.dir.x, v.pos.y + v.dir.y, v.pos.z + v.dir.z);
  cam.updateMatrixWorld();
  return cam;
}

describe("descent camera", () => {
  it("stays above the ground", () => {
    for (const s of SAMPLES) {
      expect(view(s).pos.y - groundY(s), `s=${s}`).toBeGreaterThan(0.5);
    }
  });

  it("keeps 1.5 m from the probe", () => {
    for (const s of SAMPLES) {
      const p = probeOffset(s, { x: 0, y: 0, z: 0 });
      const { pos } = view(s);
      const d = Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z);
      expect(d - PROBE_RADIUS, `s=${s}`).toBeGreaterThan(1.5);
    }
  });

  it.each([
    ["16:9", 16 / 9],
    ["4:3", 4 / 3],
  ])("holds the probe in frame and off the timeline at %s", (_, aspect) => {
    const corner = new THREE.Vector3();
    for (const s of SAMPLES) {
      const cam = cameraAt(s, aspect);
      const p = probeOffset(s, { x: 0, y: 0, z: 0 });
      for (const dx of [-PROBE_RADIUS, 0, PROBE_RADIUS]) {
        for (const dy of [-0.35, 0.35]) {
          corner.set(p.x, p.y + dy, p.z);
          corner.addScaledVector(
            new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion),
            dx,
          );
          corner.project(cam);
          expect(Math.abs(corner.x), `x at s=${s}`).toBeLessThan(0.95);
          expect(corner.y, `y at s=${s}`).toBeLessThan(0.9);
          expect(corner.y, `y at s=${s}`).toBeGreaterThan(-0.6);
        }
      }
    }
  });

  it("moves without a jump at 60 fps", () => {
    const step = 1 / 60;
    const path: { move: number; turn: number }[] = [];
    let prev = view(0);
    for (let s = step; s <= VIEW_SECONDS; s += step) {
      const now = view(s);
      path.push({
        move: Math.hypot(
          now.pos.x - prev.pos.x,
          now.pos.y - prev.pos.y,
          now.pos.z - prev.pos.z,
        ),
        turn: Math.hypot(
          now.dir.x - prev.dir.x,
          now.dir.y - prev.dir.y,
          now.dir.z - prev.dir.z,
        ),
      });
      prev = now;
    }
    // Steps this small are below a pixel.
    const still = 2e-4;
    for (let i = 1; i < path.length; i++) {
      for (const key of ["move", "turn"] as const) {
        const a = path[i - 1]![key] + still;
        const b = path[i]![key] + still;
        expect(Math.max(a / b, b / a), `${key} at frame ${i}`).toBeLessThan(1.5);
      }
    }
  });

  it("ends low, with the horizon in the upper half", () => {
    const v = view(FALL_SECONDS);
    expect(v.pos.y - groundY(FALL_SECONDS)).toBeLessThan(1.2);
    const cam = cameraAt(FALL_SECONDS, 16 / 9);
    const horizon = new THREE.Vector3(v.dir.x, 0, v.dir.z)
      .multiplyScalar(1e4)
      .add(cam.position)
      .project(cam);
    expect(horizon.y).toBeGreaterThan(0.25);
    expect(horizon.y).toBeLessThan(0.8);
  });
});
