// Sky, haze and light colours by altitude, matched to the DISR panoramas and
// the surface photo.

import * as THREE from "three";
import { clamp01 } from "./curves";

interface AirKey {
  km: number;
  zenith: string;
  horizon: string;
  /** Haze looking straight down. */
  nadir: string;
  glow: string;
  sun: string;
  sky: string;
  bounce: string;
  /** Extinction per km. */
  haze: number;
}

const KEYS: AirKey[] = [
  { km: 150, zenith: "#1d5686", horizon: "#c1965f", nadir: "#97764a", glow: "#a8cfe0", sun: "#fff3e0", sky: "#8fa2ad", bounce: "#8c6f48", haze: 0.075 },
  { km: 102, zenith: "#567686", horizon: "#c8995c", nadir: "#957142", glow: "#c9d3c8", sun: "#f3dfc0", sky: "#a8a08d", bounce: "#8f6d42", haze: 0.07 },
  { km: 78, zenith: "#b09468", horizon: "#cd9a58", nadir: "#936c39", glow: "#f0d9a6", sun: "#d9bd90", sky: "#c2a273", bounce: "#8f683a", haze: 0.062 },
  { km: 60, zenith: "#d6a565", horizon: "#cf9750", nadir: "#8f6633", glow: "#ffe2a8", sun: "#c2a06c", sky: "#cfa46a", bounce: "#8c6234", haze: 0.054 },
  { km: 30, zenith: "#efc386", horizon: "#d09654", nadir: "#8b602f", glow: "#ffeab8", sun: "#a5834f", sky: "#dcae70", bounce: "#885a2b", haze: 0.029 },
  { km: 8, zenith: "#e6b474", horizon: "#d08f4d", nadir: "#8a5a2b", glow: "#ffd99a", sun: "#8f6e42", sky: "#dba968", bounce: "#865527", haze: 0.019 },
  { km: 1.5, zenith: "#e2ad6b", horizon: "#cf8d4b", nadir: "#8e5829", glow: "#ffd090", sun: "#806139", sky: "#dda766", bounce: "#885829", haze: 0.017 },
  { km: 0, zenith: "#f6b96f", horizon: "#e6aa65", nadir: "#9a6a36", glow: "#ffd090", sun: "#806139", sky: "#e2ab68", bounce: "#93663a", haze: 0.017 },
];

const COLOURS = [
  "zenith",
  "horizon",
  "nadir",
  "glow",
  "sun",
  "sky",
  "bounce",
] as const;

export type Air = Record<(typeof COLOURS)[number], THREE.Color> & {
  haze: number;
};

const LINEAR_KEYS = KEYS.map((k) => ({
  root: Math.cbrt(k.km),
  haze: k.haze,
  colours: Object.fromEntries(
    COLOURS.map((c) => [c, new THREE.Color(k[c])]),
  ) as Record<(typeof COLOURS)[number], THREE.Color>,
}));

export function createAir(): Air {
  return {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    nadir: new THREE.Color(),
    glow: new THREE.Color(),
    sun: new THREE.Color(),
    sky: new THREE.Color(),
    bounce: new THREE.Color(),
    haze: 0,
  };
}

export function airAt(altKm: number, out: Air): Air {
  const root = Math.cbrt(altKm);
  let i = 0;
  while (i < LINEAR_KEYS.length - 2 && LINEAR_KEYS[i + 1]!.root > root) i++;
  const a = LINEAR_KEYS[i]!;
  const b = LINEAR_KEYS[i + 1]!;
  const k = clamp01((a.root - root) / (a.root - b.root));
  for (const c of COLOURS) out[c].lerpColors(a.colours[c], b.colours[c], k);
  out.haze = a.haze + (b.haze - a.haze) * k;
  return out;
}

/** Toward the Sun, late morning in the south-east. */
export const SUN_DIR = new THREE.Vector3(0.66, 0.62, 0.42).normalize();
