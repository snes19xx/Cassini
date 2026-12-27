// Swaps the camera onto the descent's render layer and back.

import type * as THREE from "three";

export const DESCENT_LAYER = 2;

export interface LayerGate {
  readonly active: boolean;
  enter: (camera: THREE.Camera) => void;
  exit: () => void;
}

/** Remembers the mask it replaced and puts it back on exit. */
export function createLayerGate(): LayerGate {
  let held: THREE.Camera | null = null;
  let mask = 0;
  const exit = () => {
    if (held) held.layers.mask = mask;
    held = null;
  };
  return {
    get active() {
      return held !== null;
    },
    enter(camera) {
      if (held === camera) return;
      exit();
      held = camera;
      mask = camera.layers.mask;
      camera.layers.set(DESCENT_LAYER);
    },
    exit,
  };
}
