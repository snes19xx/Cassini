// The real flyby behind each solo icy-moon tableau.

import { displayToMission, missionToDisplay } from "../lib/tRemap";
import { TABLEAUS } from "./tableaus";

export interface Flyby {
  tableauId: string;
  /** Closest approach, UTC. */
  dateMs: number;
  /** Mission t of closest approach. */
  t: number;
  /** Mean radius of the moon. */
  radiusKm: number;
  /** Miss distance in the scene, as a multiple of moonEffectiveRadius. */
  drawnMiss: number;
}

// Fraction of the tableau's playback time.
const CLOSEST_APPROACH_AT = 0.55;

// Dates from JPL Horizons, Cassini relative to each moon.
const CLOSEST_APPROACH: [
  tableauId: string,
  dateMs: number,
  radiusKm: number,
  drawnMiss: number,
][] = [
  ["enceladus", Date.UTC(2005, 6, 14, 19, 55), 252.1, 1.67], // real ratio
  ["iapetus", Date.UTC(2007, 8, 10, 14, 16), 734.5, 3.22], // real ratio
  ["mimas", Date.UTC(2010, 1, 13, 17, 22), 198.2, 2], // real ratio 49
  ["tethys", Date.UTC(2010, 7, 14, 6, 3), 531.1, 2], // real ratio 73
  ["dione", Date.UTC(2010, 9, 17, 1, 4), 561.4, 2], // real ratio 57
  ["rhea", Date.UTC(2011, 0, 11, 4, 53), 763.8, 1.2], // real ratio 1.09
];

function closestApproachT(tableauId: string): number {
  const tab = TABLEAUS.find((tb) => tb.id === tableauId);
  if (!tab) throw new Error(`flybys: no tableau "${tableauId}"`);
  const d0 = missionToDisplay(tab.tStart);
  const d1 = missionToDisplay(tab.tEnd);
  return displayToMission(d0 + (d1 - d0) * CLOSEST_APPROACH_AT);
}

export const FLYBYS: readonly Flyby[] = CLOSEST_APPROACH.map(
  ([tableauId, dateMs, radiusKm, drawnMiss]) => ({
    tableauId,
    dateMs,
    t: closestApproachT(tableauId),
    radiusKm,
    drawnMiss,
  }),
);

export function flybyFor(tableauId: string): Flyby | null {
  return FLYBYS.find((f) => f.tableauId === tableauId) ?? null;
}
