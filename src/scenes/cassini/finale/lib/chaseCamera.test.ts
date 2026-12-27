import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FULL_MISSION_SECONDS } from "../../data/missionConstants";
import { displayToMission, missionToDisplay } from "../../lib/tRemap";
import { chaseCameraPose, dampChaseHeading } from "./chaseCamera";
import { DIVE_T_END, SWING_T_END, SWING_T_START } from "./finaleOrbit";
import { getRingDiveSample, type RingDiveSample } from "./ringDiveTrajectory";
import { getSwingAroundSample } from "./swingAroundTrajectory";

const sample: RingDiveSample = {
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
};

/** Largest camera turn per second of playback across both orbital tableaus. */
function fastestTurn(speed: number, fps: number): number {
  const heading = new THREE.Vector3();
  const level = new THREE.Vector3(1, 0, 0);
  const camera = new THREE.PerspectiveCamera();
  const last = new THREE.Quaternion();
  const step = speed / fps / FULL_MISSION_SECONDS;
  const end = missionToDisplay(DIVE_T_END);
  let fastest = 0;
  let first = true;
  for (let d = missionToDisplay(SWING_T_START); d < end; d += step) {
    const t = displayToMission(d);
    if (t < SWING_T_END) getSwingAroundSample(t, sample);
    else getRingDiveSample(t, sample);
    if (first) heading.copy(sample.velocity);
    else dampChaseHeading(heading, sample.velocity, 1 / fps, speed);
    chaseCameraPose(
      sample.position,
      heading,
      t,
      level,
      camera.position,
      camera.up,
    );
    camera.lookAt(sample.position);
    if (!first) {
      const turn = last.angleTo(camera.quaternion);
      fastest = Math.max(fastest, (turn * fps) / speed);
    }
    last.copy(camera.quaternion);
    first = false;
  }
  return fastest;
}

describe("chase camera", () => {
  const normal = fastestTurn(1, 60);

  it.each([
    [2, 60],
    [5, 60],
    [10, 60],
    [1, 120],
    [5, 120],
    [10, 120],
  ])("turns no harder at %dx and %d fps", (speed, fps) => {
    expect(fastestTurn(speed, fps)).toBeLessThan(normal * 1.15);
  });
});
