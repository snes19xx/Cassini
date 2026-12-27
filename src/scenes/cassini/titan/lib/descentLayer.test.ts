import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { DESCENT_LAYER, createLayerGate } from "./descentLayer";

describe("descent layer gate", () => {
  it("round-trips the camera mask", () => {
    const cam = new THREE.PerspectiveCamera();
    cam.layers.enable(1);
    const before = cam.layers.mask;
    const gate = createLayerGate();

    gate.enter(cam);
    expect(gate.active).toBe(true);
    expect(cam.layers.mask).toBe(1 << DESCENT_LAYER);
    gate.enter(cam);
    gate.exit();
    expect(gate.active).toBe(false);
    expect(cam.layers.mask).toBe(before);

    gate.exit();
    expect(cam.layers.mask).toBe(before);
  });

  it("frees the first camera when another one takes over", () => {
    const a = new THREE.PerspectiveCamera();
    const b = new THREE.PerspectiveCamera();
    b.layers.enable(1);
    const [maskA, maskB] = [a.layers.mask, b.layers.mask];
    const gate = createLayerGate();
    gate.enter(a);
    gate.enter(b);
    expect(a.layers.mask).toBe(maskA);
    gate.exit();
    expect(b.layers.mask).toBe(maskB);
  });
});
