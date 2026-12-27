// Cassini's 22 Grand Finale dives, timed in spacecraft UTC.

import {
  dateMsToT,
  formatMissionDate,
} from "@/scenes/cassini/data/missionDates";

export interface Dive {
  index: number;
  t: number;
  date: string;
  dateMs: number;
  isFinalFive: boolean;
  notes?: string;
}

const DIVE_META: ReadonlyArray<readonly [dateMs: number, notes?: string]> = [
  [Date.UTC(2017, 3, 26, 9, 0), "First pass through the ring gap"],
  [Date.UTC(2017, 4, 2, 19, 38)],
  [Date.UTC(2017, 4, 9, 6, 13)],
  [Date.UTC(2017, 4, 15, 16, 42)],
  [Date.UTC(2017, 4, 22, 3, 11)],
  [Date.UTC(2017, 4, 28, 14, 22), "Farthest into the D ring"],
  [Date.UTC(2017, 5, 4, 1, 38)],
  [Date.UTC(2017, 5, 10, 12, 49)],
  [Date.UTC(2017, 5, 16, 23, 52)],
  [Date.UTC(2017, 5, 23, 10, 54)],
  [Date.UTC(2017, 5, 29, 22, 10), "D ring, no antenna shield"],
  [Date.UTC(2017, 6, 6, 9, 31)],
  [Date.UTC(2017, 6, 12, 20, 44)],
  [Date.UTC(2017, 6, 19, 7, 50)],
  [Date.UTC(2017, 6, 25, 18, 55)],
  [Date.UTC(2017, 7, 1, 6, 5)],
  [Date.UTC(2017, 7, 7, 17, 19), "Last dive before the Final Five"],
  [Date.UTC(2017, 7, 14, 4, 22), "Final Five #1, first atmospheric dip"],
  [Date.UTC(2017, 7, 20, 15, 23), "Final Five #2"],
  [Date.UTC(2017, 7, 27, 2, 20), "Final Five #3, lowest dip"],
  [Date.UTC(2017, 8, 2, 13, 17), "Final Five #4"],
  [Date.UTC(2017, 8, 9, 0, 18), "Final Five #5, last atmospheric dip"],
];

const FIRST_FINAL_FIVE = 18;

export const DIVES: ReadonlyArray<Dive> = DIVE_META.map(
  ([dateMs, notes], i): Dive => {
    const t = dateMsToT(dateMs);
    return {
      index: i + 1,
      t,
      date: formatMissionDate(t),
      dateMs,
      isFinalFive: i + 1 >= FIRST_FINAL_FIVE,
      ...(notes !== undefined ? { notes } : {}),
    };
  },
);

/** The dives ticked on the timeline. */
export const DIVE_MARKS: ReadonlyArray<Dive> = DIVES.filter((d) =>
  [1, 11, FIRST_FINAL_FIVE, 22].includes(d.index),
);

/** Number of dives at or before t. */
export function currentDiveIndex(t: number): number {
  return DIVES.filter((d) => d.t <= t).length;
}

export function nextDive(t: number): Dive | null {
  for (const d of DIVES) {
    if (t < d.t) return d;
  }
  return null;
}
