// The slow parts of the descent scene, built in small idle slices.

import * as THREE from "three";
import { SUN_DIR } from "./atmosphere";
import { grainSteps } from "./grainTexture";
import {
  PEBBLE_SHAPES,
  type Pebble,
  createShadeTexture,
  layPebbles,
  pebbleGeometry,
  reliefPatch,
} from "./pebbles";

const PEBBLES = 3600;
const IDLE_TIMEOUT_MS = 250;

export interface DescentKit {
  pebbles: Pebble[];
  grain: THREE.DataTexture;
  shade: THREE.CanvasTexture;
  patch: THREE.BufferGeometry;
  /** Unit stones per shape, fine for the foreground and coarse beyond. */
  stones: { fine: THREE.BufferGeometry; coarse: THREE.BufferGeometry }[];
}

function* kitSteps(): Generator<void, DescentKit> {
  const pebbles = layPebbles(PEBBLES);
  yield;
  const grain = yield* grainSteps();
  yield;
  const shade = createShadeTexture(pebbles, SUN_DIR);
  yield;
  const patch = reliefPatch();
  const stones: DescentKit["stones"] = [];
  for (let shape = 0; shape < PEBBLE_SHAPES; shape++) {
    yield;
    stones.push({
      fine: pebbleGeometry(shape, 6),
      coarse: pebbleGeometry(shape, 1),
    });
  }
  return { pebbles, grain, shade, patch, stones };
}

function idle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
    } else {
      setTimeout(resolve, 30);
    }
  });
}

let kit: Promise<DescentKit> | null = null;

/** Starts the build on the first call and returns the same kit after. */
export function descentKit(): Promise<DescentKit> {
  kit ??= (async () => {
    const steps = kitSteps();
    for (;;) {
      await idle();
      const step = steps.next();
      if (step.done) return step.value;
    }
  })();
  return kit;
}
