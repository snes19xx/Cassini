// Tiling detail map for the ground: soil noise in red, cobble heights in green.

import * as THREE from "three";
import { seededRandom } from "./seededRandom";

const SIZE = 512;
const OCTAVES = [6, 12, 24, 48, 96];
const COBBLES = 1500;

function addNoise(out: Float32Array, cells: number, amp: number, seed: number) {
  const rnd = seededRandom(seed);
  const lattice = Float32Array.from({ length: cells * cells }, rnd);
  for (let y = 0; y < SIZE; y++) {
    const gy = (y / SIZE) * cells;
    const y0 = Math.floor(gy);
    const fy = gy - y0;
    const wy = fy * fy * (3 - 2 * fy);
    const row0 = y0 * cells;
    const row1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < SIZE; x++) {
      const gx = (x / SIZE) * cells;
      const x0 = Math.floor(gx);
      const fx = gx - x0;
      const wx = fx * fx * (3 - 2 * fx);
      const x1 = (x0 + 1) % cells;
      const top = lattice[row0 + x0]! * (1 - wx) + lattice[row0 + x1]! * wx;
      const low = lattice[row1 + x0]! * (1 - wx) + lattice[row1 + x1]! * wx;
      out[y * SIZE + x]! += (top * (1 - wy) + low * wy - 0.5) * amp;
    }
  }
}

/** Builds the map, pausing between octaves. */
export function* grainSteps(): Generator<void, THREE.DataTexture> {
  const soil = new Float32Array(SIZE * SIZE);
  for (const [i, cells] of OCTAVES.entries()) {
    addNoise(soil, cells, 0.62 ** i, 31 + i);
    yield;
  }

  const cobbles = new Float32Array(SIZE * SIZE);
  const rnd = seededRandom(77);
  for (let i = 0; i < COBBLES; i++) {
    const cx = rnd() * SIZE;
    const cy = rnd() * SIZE;
    const r = 3 + 13 * rnd() ** 3;
    const squash = 0.6 + 0.4 * rnd();
    const turn = rnd() * Math.PI;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const reach = Math.ceil(r);
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const u = (dx * cos + dy * sin) / r;
        const v = (dy * cos - dx * sin) / (r * squash);
        const q = u * u + v * v;
        if (q >= 1) continue;
        const x = (Math.floor(cx) + dx + SIZE) % SIZE;
        const y = (Math.floor(cy) + dy + SIZE) % SIZE;
        const h = Math.sqrt(1 - q) * (r / 16);
        const at = y * SIZE + x;
        if (h > cobbles[at]!) cobbles[at] = h;
      }
    }
  }

  yield;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + soil[i]! * 0.62)));
    data[i * 4 + 1] = Math.round(255 * cobbles[i]!);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
