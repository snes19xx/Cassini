// The real flyby behind each solo icy-moon tableau.

import { displayToMission, missionToDisplay } from "../lib/tRemap";
import { TABLEAUS } from "./tableaus";

export interface Flyby {
  tableauId: string;
  /** Closest approach, UTC. */
  dateMs: number;
  /** Mission t of closest approach. */
  t: number;
}

// Fraction of the tableau's playback time.
const CLOSEST_APPROACH_AT = 0.55;

// JPL Horizons, Cassini relative to each moon.
const CLOSEST_APPROACH_MS: [tableauId: string, dateMs: number][] = [
  ["enceladus", Date.UTC(2005, 6, 14, 19, 55)],
  ["iapetus", Date.UTC(2007, 8, 10, 14, 16)],
  ["mimas", Date.UTC(2010, 1, 13, 17, 22)],
  ["tethys", Date.UTC(2010, 7, 14, 6, 3)],
  ["dione", Date.UTC(2010, 9, 17, 1, 4)],
  ["rhea", Date.UTC(2011, 0, 11, 4, 53)],
];

function closestApproachT(tableauId: string): number {
  const tab = TABLEAUS.find((tb) => tb.id === tableauId);
  if (!tab) throw new Error(`flybys: no tableau "${tableauId}"`);
  const d0 = missionToDisplay(tab.tStart);
  const d1 = missionToDisplay(tab.tEnd);
  return displayToMission(d0 + (d1 - d0) * CLOSEST_APPROACH_AT);
}

export const FLYBYS: readonly Flyby[] = CLOSEST_APPROACH_MS.map(
  ([tableauId, dateMs]) => ({
    tableauId,
    dateMs,
    t: closestApproachT(tableauId),
  }),
);

export function flybyFor(tableauId: string): Flyby | null {
  return FLYBYS.find((f) => f.tableauId === tableauId) ?? null;
}
