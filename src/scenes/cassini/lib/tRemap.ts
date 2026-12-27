// Piecewise-linear bijection between missionT (raw 0-1 timeline) and
// displayT (0-1 scrubber position). REMAP_POINTS pairs [missionT, displayT],
// with an anchor on every late tableau boundary.

// Wall-clock budget at 1x, seconds per segment:
//   CRUISE               0.0      -> 0.180      4.3
//   SATURN ORBIT INS.    0.180    -> 0.353     35.7   (30.7 approach + 5.0 fling)
//   HUYGENS RELEASE      0.353    -> 0.3653     7.4
//   HUYGENS DESCENT      0.3653   -> 0.395     20.0
//   ON THE SURFACE       0.395    -> 0.4        4.0
//   BACK TO TITAN        0.4      -> 0.42       4.0
//   ICY MOONS            0.42     -> 0.810     90.6
//   FAMILY PORTRAIT      0.810    -> 0.870     12.4
//   THREE CRESCENTS      0.870    -> 0.945     13.0
//   SWING AROUND         0.945    -> 0.978     31.0
//   RING DIVE            0.978    -> 0.994677  60.0
//   SATURN'S ATMOSPHERE  0.994677 -> 0.999115  23.7
//   END OF MISSION       0.999115 -> 1.0        7.3

// Terminal durations are held to the decimal so the finale shot schedule
// lands on the same T+ seconds.

import {
  DESCENT_VIEW_END_T,
  DESCENT_VIEW_T,
  DISINTEGRATION_T_START,
  TERMINAL_T_START,
  TOUCHDOWN,
} from "../data/missionConstants";

export const REMAP_POINTS: [number, number][] = [
  [0.000000, 0.000000],
  [0.180000, 0.013611],  // Cruise/arrival boundary, 4.3s cruise
  [0.253196, 0.054920],  // Camera Test (Oct 2002)
  [0.336770, 0.102083],  // Saturn Orbit Insertion
  [0.352000, 0.123997],
  [0.353000, 0.127648],  // Arrival/titan_huygens boundary
  [DESCENT_VIEW_T, 0.151199],
  [TOUCHDOWN, 0.215024],
  [DESCENT_VIEW_END_T, 0.227789],
  [0.420000, 0.240554],  // ENCELADUS start
  [0.421000, 0.241152],
  [0.440000, 0.260299],
  [0.447560, 0.271787],
  [0.497000, 0.294765],
  [0.501000, 0.305442],
  [0.522000, 0.318786],
  [0.551000, 0.334800],
  [0.593402, 0.353483],
  [0.619000, 0.372631],
  [0.637000, 0.391779],
  [0.659000, 0.410925],
  [0.687000, 0.433902],
  [0.699000, 0.456880],
  [0.722000, 0.476027],
  [0.739519, 0.491343],
  [0.791065, 0.514322],
  [0.810000, 0.529639],  // FAMILY PORTRAIT start
  [0.870000, 0.569242],  // THREE CRESCENTS start
  [0.945000, 0.610728],  // SWING AROUND start
  [0.978000, 0.709623],  // RING DIVE start
  [TERMINAL_T_START, 0.901096],       // SATURN'S ATMOSPHERE start
  [DISINTEGRATION_T_START, 0.976729], // END OF MISSION start
  [1.000000, 1.000000],  // Signal lost / impact
];

export function missionToDisplay(mt: number): number {
  mt = Math.max(0, Math.min(1, mt));
  for (let i = 1; i < REMAP_POINTS.length; i++) {
    const pt0 = REMAP_POINTS[i - 1];
    const pt1 = REMAP_POINTS[i];
    if (!pt0 || !pt1) continue;
    const [m0, d0] = pt0;
    const [m1, d1] = pt1;
    if (mt <= m1) {
      const frac = m1 === m0 ? 0 : (mt - m0) / (m1 - m0);
      return d0 + frac * (d1 - d0);
    }
  }
  return 1;
}

export function displayToMission(dt: number): number {
  dt = Math.max(0, Math.min(1, dt));
  for (let i = 1; i < REMAP_POINTS.length; i++) {
    const pt0 = REMAP_POINTS[i - 1];
    const pt1 = REMAP_POINTS[i];
    if (!pt0 || !pt1) continue;
    const [m0, d0] = pt0;
    const [m1, d1] = pt1;
    if (dt <= d1) {
      const frac = d1 === d0 ? 0 : (dt - d0) / (d1 - d0);
      return m0 + frac * (m1 - m0);
    }
  }
  return 1;
}
