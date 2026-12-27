// The rounded water-ice cobbles around the landing site.

import * as THREE from "three";
import { WIND } from "./descentPath";
import { SHADE_SPAN_M } from "./groundShader";
import { seededRandom } from "./seededRandom";

export interface Pebble {
  x: number;
  z: number;
  /** Half the long axis, metres. */
  r: number;
  flat: number;
  squash: number;
  turn: number;
  tone: number;
  shape: number;
}

export const PEBBLE_SHAPES = 4;
const FIELD_M = 26;
const CLEAR_M = 0.95;

// Placed by hand in front of the last camera position.
const FOREGROUND: Pick<Pebble, "x" | "z" | "r">[] = [
  { x: -0.95, z: 1.75, r: 0.15 },
  { x: -0.55, z: 1.62, r: 0.1 },
  { x: -1.35, z: 2.1, r: 0.09 },
  { x: -0.2, z: 1.95, r: 0.12 },
  { x: -0.75, z: 2.25, r: 0.13 },
  { x: -1.6, z: 1.3, r: 0.12 },
  { x: -1.75, z: 0.45, r: 0.17 },
  { x: -2.2, z: 0.2, r: 0.1 },
  { x: 1.25, z: 0.75, r: 0.11 },
  { x: 1.6, z: 0.2, r: 0.15 },
  { x: -1.3, z: -0.8, r: 0.13 },
];

export const groundLump = (x: number, z: number): number => {
  const fade = Math.max(0, 1 - Math.hypot(x, z) / 13);
  return (
    fade *
    (0.016 * Math.sin(1.7 * x + 0.6 * z + 0.4) * Math.sin(1.3 * z - 0.5 * x) +
      0.01 * Math.sin(3.9 * x - 2.2 * z) * Math.sin(3.1 * z + 1.1 * x + 2))
  );
};

export function layPebbles(count: number): Pebble[] {
  const rnd = seededRandom(1405);
  const out: Pebble[] = [];
  const cells = new Map<string, Pebble[]>();
  const cell = (v: number) => Math.floor(v / 0.5);

  const place = (x: number, z: number, r: number) => {
    const cx = cell(x);
    const cz = cell(z);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const p of cells.get(`${cx + i},${cz + j}`) ?? []) {
          if (Math.hypot(p.x - x, p.z - z) < (p.r + r) * 0.92) return;
        }
      }
    }
    const pebble: Pebble = {
      x,
      z,
      r,
      flat: 0.36 + 0.34 * rnd(),
      squash: 0.58 + 0.38 * rnd(),
      turn: rnd() * Math.PI * 2,
      tone: rnd(),
      shape: Math.floor(rnd() * PEBBLE_SHAPES),
    };
    out.push(pebble);
    const key = `${cx},${cz}`;
    cells.set(key, [...(cells.get(key) ?? []), pebble]);
  };

  for (const f of FOREGROUND) place(f.x, f.z, f.r);
  for (let tries = 0; out.length < count && tries < count * 12; tries++) {
    const dist = FIELD_M * rnd() ** 0.95;
    const a = rnd() * Math.PI * 2;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    // Distance from the slide the probe makes along the wind.
    const along = Math.min(0.4, Math.max(0, x * WIND[0] + z * WIND[1]));
    const off = Math.hypot(x - WIND[0] * along, z - WIND[1] * along);
    const clump =
      Math.sin(0.9 * x + 1.7 * Math.sin(0.5 * z)) *
        Math.sin(1.1 * z + 1.3 * Math.sin(0.7 * x + 1)) +
      0.55;
    if (rnd() > clump) continue;
    const r = 0.014 + 0.062 * rnd() ** 2.6 + (rnd() < 0.035 ? 0.07 * rnd() : 0);
    if (off < CLEAR_M + r) continue;
    place(x, z, r);
  }
  return out;
}

/** Rounded, lumpy, flat-bottomed unit stone. */
export function pebbleGeometry(seed: number, detail: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const rnd = seededRandom(900 + seed);
  const lobes = Array.from({ length: 7 }, () => ({
    dir: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
    amp: 0.46 * (rnd() - 0.45),
    width: 1.5 + 3 * rnd(),
  }));
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let r = 1;
    for (const l of lobes) r += l.amp * Math.exp((v.dot(l.dir) - 1) * l.width);
    v.multiplyScalar(r);
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.3;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  // Shared corners get one averaged normal.
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) =>
    `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  geo.computeVertexNormals();
  const nor = geo.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(nor, i);
    const sum = sums.get(key(i));
    if (sum) sum.add(v);
    else sums.set(key(i), v.clone());
  }
  for (let i = 0; i < pos.count; i++) {
    v.copy(sums.get(key(i))!).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

const PATCH_RADIUS_M = 14;

/** Disc of ground around the landing point, denser toward the middle. */
export function reliefPatch(): THREE.BufferGeometry {
  const RINGS = 90;
  const SECTORS = 120;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const r = PATCH_RADIUS_M * (i / RINGS) ** 1.5;
    for (let j = 0; j < SECTORS; j++) {
      const a = (j / SECTORS) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos.push(x, groundLump(x, z), z);
      if (i === RINGS) continue;
      const k = i * SECTORS + j;
      const right = i * SECTORS + ((j + 1) % SECTORS);
      idx.push(k, right, k + SECTORS, right, right + SECTORS, k + SECTORS);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

const SHADE_PX = 1024;

/** Soft dark contact ring under every pebble, stretched away from the Sun. */
export function createShadeTexture(
  pebbles: readonly Pebble[],
  sun: THREE.Vector3,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SHADE_PX;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, SHADE_PX, SHADE_PX);
  const px = SHADE_PX / SHADE_SPAN_M;
  const sunLen = Math.hypot(sun.x, sun.z);
  for (const p of pebbles) {
    const x = SHADE_PX / 2 + p.x * px;
    const y = SHADE_PX / 2 + p.z * px;
    const r = p.r * px;
    if (x < -r || y < -r || x > SHADE_PX + r || y > SHADE_PX + r) continue;
    const spots: [number, number, number][] = [
      [0, 1.5, 0.75],
      [0.55, 1.45, 0.3],
    ];
    for (const [shift, size, dark] of spots) {
      const sx = x - (sun.x / sunLen) * r * shift;
      const sy = y - (sun.z / sunLen) * r * shift;
      const g = ctx.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * size);
      g.addColorStop(0, `rgba(0,0,0,${dark})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r * size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  return tex;
}
