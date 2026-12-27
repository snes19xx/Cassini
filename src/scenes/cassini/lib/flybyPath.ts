// Cassini's path past each solo icy moon, moon at the origin.

import * as THREE from "three";
import { FLYBYS, flybyFor } from "../data/flybys";
import { TABLEAUS } from "../data/tableaus";
import trajectories from "../data/trajectories.json";
import { missionToDisplay } from "./tRemap";

/** Half the path length the scene covers, in miss distances. */
export const FLYBY_SPAN: Record<string, number> = {
  enceladus: 2.2,
  iapetus: 1.3,
  mimas: 2.2,
  tethys: 2.2,
  dione: 2.2,
  rhea: 2.2,
};

interface FlybyTrack {
  curve: THREE.CatmullRomCurve3;
  dStart: number;
  dClosest: number;
  dEnd: number;
  /** Curve parameter covered per unit of display time. */
  rate: number;
}

const SAMPLES: Record<
  string,
  { missKm: number; speedKms: number; halfSpanSec: number; points: number[][] }
> = trajectories.flybys;

const UP = new THREE.Vector3(0, 1, 0);

const TRACKS = new Map(
  FLYBYS.map((f): [string, FlybyTrack] => {
    const tab = TABLEAUS.find((tb) => tb.id === f.tableauId);
    const data = SAMPLES[f.tableauId];
    const span = FLYBY_SPAN[f.tableauId];
    if (!tab?.saturnBackdrop || !tab.moonEffectiveRadius || !data || !span) {
      throw new Error(`flybyPath: incomplete flyby "${f.tableauId}"`);
    }

    // The samples have Saturn along +X.
    const [sx, , sz] = tab.saturnBackdrop.pos;
    const yaw = Math.atan2(-sz, sx);
    const miss = tab.moonEffectiveRadius * f.drawnMiss;
    const points = data.points.map((p) =>
      new THREE.Vector3()
        .fromArray(p)
        .applyAxisAngle(UP, yaw)
        .multiplyScalar(miss),
    );

    const sampleSpan = (data.halfSpanSec * data.speedKms) / data.missKm;
    const dStart = missionToDisplay(tab.tStart);
    const dEnd = missionToDisplay(tab.tEnd);
    return [
      f.tableauId,
      {
        curve: new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5),
        dStart,
        dClosest: missionToDisplay(f.t),
        dEnd,
        rate: span / sampleSpan / (dEnd - dStart),
      },
    ];
  }),
);

function trackPoint(
  track: FlybyTrack,
  d: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const u = 0.5 + (d - track.dClosest) * track.rate;
  return track.curve.getPoint(THREE.MathUtils.clamp(u, 0, 1), out);
}

/** Cassini at mission t, or null for a tableau with no flyby. */
export function flybyPosition(
  tableauId: string,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 | null {
  const track = TRACKS.get(tableauId);
  if (!track) return null;
  const d = THREE.MathUtils.clamp(
    missionToDisplay(t),
    track.dStart,
    track.dEnd,
  );
  return trackPoint(track, d, out);
}

/** Real height above the moon, and how many times closer the scene draws it. */
export function flybyDistance(
  tableauId: string,
): { altitudeKm: number; closerBy: number } | null {
  const flyby = flybyFor(tableauId);
  const data = SAMPLES[tableauId];
  if (!flyby || !data) return null;
  return {
    altitudeKm: data.missKm - flyby.radiusKm,
    closerBy: data.missKm / (flyby.radiusKm * flyby.drawnMiss),
  };
}

/** Same path, clamped to the samples only. */
export function flybyCoast(
  tableauId: string,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 | null {
  const track = TRACKS.get(tableauId);
  return track ? trackPoint(track, missionToDisplay(t), out) : null;
}
