// src/scenes/cassini/finale/parts/RingDiveCameraDriver.tsx
//
// Per-frame camera writer for the two orbital finale tableaus. thirdPerson
// sits behind and above Cassini, pitched to keep Saturn's horizon in frame.

import type { FinaleCameraMode } from "@/store/missionStore";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useMissionStore } from "../../../../store/missionStore";
import {
  FULL_MISSION_SECONDS,
  isOrbitalTableau,
} from "../../data/missionConstants";
import { DEFAULT_TABLEAU_FOV, getActiveTableau } from "../../data/tableaus";
import { missionToDisplay } from "../../lib/tRemap";
import { useTransitionStore } from "../../lib/useTransitionStore";
import { chaseCameraPose, dampChaseHeading } from "../lib/chaseCamera";
import type { RingDiveSample } from "../lib/finaleOrbit";
import { getRingDiveSample } from "../lib/ringDiveTrajectory";
import { getSwingAroundSample } from "../lib/swingAroundTrajectory";

const BLEND_IN_MS = 1500;
// Arriving by scrub or playback from THREE CRESCENTS eases out of its
// telephoto pose. A timeline jump cuts straight to the chase instead.
const ENTRY_BLEND_MS = 1600;
// The aim settles on Cassini this many times faster than the camera moves,
// so the craft is framed early and the move reads as a dolly, not a pan.
const BLEND_AIM_LEAD = 2.2;
// Longest frame the blend clock will count, so a stall can't skip the ease.
const BLEND_MAX_STEP_MS = 1000 / 30;
const POV_FORWARD = 2;
const POV_LOOK_FORWARD = 60;
const POV_LOOK_SENS = 0.003; // rad per pixel dragged
const POV_PITCH_LIMIT = 1.35; // rad, short of the pole

const DEFAULT_UP = new THREE.Vector3(0, 1, 0);
const _lookTarget = new THREE.Vector3();
const _povDir = new THREE.Vector3();
const _povRight = new THREE.Vector3();
const _toOffset = new THREE.Vector3();
const _offsetDir = new THREE.Vector3();
const _upBlend = new THREE.Vector3();
const _swing = new THREE.Quaternion();
const IDENTITY_QUAT = new THREE.Quaternion();
const _sample: RingDiveSample = {
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(1, 0, 0),
};

function smootherstep(x: number): number {
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function logLerp(a: number, b: number, e: number): number {
  return Math.exp(
    THREE.MathUtils.lerp(
      Math.log(Math.max(a, 1e-3)),
      Math.log(Math.max(b, 1e-3)),
      e,
    ),
  );
}

function tanFovLerp(a: number, b: number, e: number): number {
  const ta = Math.tan(THREE.MathUtils.degToRad(a / 2));
  const tb = Math.tan(THREE.MathUtils.degToRad(b / 2));
  return THREE.MathUtils.radToDeg(
    2 * Math.atan(THREE.MathUtils.lerp(ta, tb, e)),
  );
}

// Drives the camera outright while an orbital tableau is active and mode
// is thirdPerson; hands off cleanly otherwise.
export function RingDiveCameraDriver() {
  const { camera, controls, gl } = useThree() as unknown as {
    camera: THREE.Camera;
    controls: { target?: THREE.Vector3 } | null;
    gl: THREE.WebGLRenderer;
  };
  const finaleCameraMode = useMissionStore((s) => s.finaleCameraMode);
  const wasActiveRef = useRef(false);
  const savedUpRef = useRef(new THREE.Vector3(0, 1, 0));
  const prevModeRef = useRef<FinaleCameraMode>(finaleCameraMode);
  const userInteractedRef = useRef(false);
  const povYawRef = useRef(0);
  const povPitchRef = useRef(0);
  const povDragRef = useRef<{ x: number; y: number } | null>(null);
  // Damped heading, and its last usable horizontal part.
  const chaseFwdRef = useRef(new THREE.Vector3());
  const chaseLevelRef = useRef(new THREE.Vector3(1, 0, 0));
  // Pose the camera held when this driver took over, eased out of. The
  // offset is relative to Cassini so the craft's own motion isn't blended.
  const blendElapsedMsRef = useRef(Infinity);
  const blendMsRef = useRef(BLEND_IN_MS);
  const blendFromFovRef = useRef(DEFAULT_TABLEAU_FOV);
  const blendFromOffsetRef = useRef(new THREE.Vector3());
  const blendFromTargetRef = useRef(new THREE.Vector3());
  const blendFromUpRef = useRef(new THREE.Vector3(0, 1, 0));
  // Last frame's t and reset nonce, to tell a scrub or jump from playback.
  const lastTRef = useRef<number | null>(null);
  const lastNonceRef = useRef(useMissionStore.getState().cameraResetNonce);
  const tableauId = useMissionStore((s) => getActiveTableau(s.currentT).id);

  // A mode or tableau change drops the grab-to-take-over state, unless it's
  // just the boundary between the two orbital tableaus.
  useEffect(() => {
    if (
      isOrbitalTableau(tableauId) &&
      prevModeRef.current === finaleCameraMode
    ) {
      return;
    }
    userInteractedRef.current = false;
    povYawRef.current = 0;
    povPitchRef.current = 0;
  }, [finaleCameraMode, tableauId]);

  // thirdPerson lets the user grab OrbitControls and fly off; the driver
  // stays hands-off until the mode or tableau changes again.
  useEffect(() => {
    if (!controls) return;
    const c = controls as {
      addEventListener?: (e: string, h: () => void) => void;
      removeEventListener?: (e: string, h: () => void) => void;
    };
    const onStart = () => {
      userInteractedRef.current = true;
    };
    c.addEventListener?.("start", onStart);
    return () => c.removeEventListener?.("start", onStart);
  }, [controls]);

  useEffect(() => {
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the latest ref
      camera.up.copy(savedUpRef.current);
    };
  }, [camera]);

  // Drag only accumulates yaw/pitch while pov is the live mode.
  useEffect(() => {
    const el = gl.domElement;
    const povActive = () => {
      const s = useMissionStore.getState();
      return (
        s.finaleCameraMode === "pov" &&
        isOrbitalTableau(getActiveTableau(s.currentT).id)
      );
    };
    const onDown = (e: PointerEvent) => {
      if (!povActive() || e.button !== 0) return;
      povDragRef.current = { x: e.clientX, y: e.clientY };
      el.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      const drag = povDragRef.current;
      if (!drag) return;
      if (!povActive()) {
        povDragRef.current = null;
        return;
      }
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      povYawRef.current += dx * POV_LOOK_SENS;
      povPitchRef.current = THREE.MathUtils.clamp(
        povPitchRef.current + dy * POV_LOOK_SENS,
        -POV_PITCH_LIMIT,
        POV_PITCH_LIMIT,
      );
    };
    const onUp = () => {
      povDragRef.current = null;
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
  }, [gl]);

  useFrame((_, delta) => {
    const store = useMissionStore.getState();
    const t = store.currentT;
    const lastT = lastTRef.current;
    lastTRef.current = t;
    // Playback moves display time by at most one clamped frame's worth;
    // anything more is a scrub or seek.
    const playStep = store.isPlaying
      ? (Math.min(delta, 0.1) * store.playbackSpeed) / FULL_MISSION_SECONDS
      : 0;
    const seeked =
      lastT !== null &&
      Math.abs(missionToDisplay(t) - missionToDisplay(lastT)) >
        playStep * 1.5 + 1e-7;
    const jumped = store.cameraResetNonce !== lastNonceRef.current;
    lastNonceRef.current = store.cameraResetNonce;
    const tableau = getActiveTableau(t);
    const isOrbital = isOrbitalTableau(tableau.id);
    // A jump (timeline label, reset) is a fresh start: drop any grab and
    // pov look-around, and cut to the chase rather than easing in.
    if (jumped && isOrbital) {
      userInteractedRef.current = false;
      povYawRef.current = 0;
      povPitchRef.current = 0;
    }
    const isWide = finaleCameraMode === "wide";
    const flyingPhase = useTransitionStore.getState().phase === "flying";

    // wide is a one-time snap back to the tableau's own preset, then the
    // driver steps aside and OrbitControls takes the frame.
    const modeChanged = prevModeRef.current !== finaleCameraMode;
    prevModeRef.current = finaleCameraMode;
    if (modeChanged && isWide && isOrbital && !flyingPhase) {
      camera.position.set(
        tableau.camera.pos[0],
        tableau.camera.pos[1],
        tableau.camera.pos[2],
      );
      _lookTarget.set(
        tableau.camera.lookAt[0],
        tableau.camera.lookAt[1],
        tableau.camera.lookAt[2],
      );
      camera.up.copy(DEFAULT_UP);
      if (controls?.target) controls.target.copy(_lookTarget);
      camera.lookAt(_lookTarget);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.updateProjectionMatrix();
      }
    }

    // pov always drives (this driver has the drag look-around, not
    // OrbitControls); thirdPerson lets a grab hand off to the user.
    const isPov = finaleCameraMode === "pov";
    const shouldDrive =
      isOrbital &&
      !isWide &&
      !flyingPhase &&
      (isPov || !userInteractedRef.current);

    if (!shouldDrive) {
      if (wasActiveRef.current) camera.up.copy(savedUpRef.current);
      wasActiveRef.current = false;
      return;
    }

    const snapChase = !wasActiveRef.current || modeChanged;
    if (!wasActiveRef.current) savedUpRef.current.copy(camera.up);
    // Sampled here rather than read off Spacecraft's shared ref: Spacecraft
    // mounts behind a Suspense and its frame runs after this one, so the ref
    // is a frame old, and on the first orbital frame it's from the last visit.
    if (tableau.id === "finale_swing_around") getSwingAroundSample(t, _sample);
    else getRingDiveSample(t, _sample);
    const pos = _sample.position;
    const fwd = _sample.velocity;
    if (snapChase) {
      blendElapsedMsRef.current = 0;
      blendMsRef.current = wasActiveRef.current ? BLEND_IN_MS : ENTRY_BLEND_MS;
      blendFromFovRef.current =
        camera instanceof THREE.PerspectiveCamera
          ? camera.fov
          : DEFAULT_TABLEAU_FOV;
      blendFromOffsetRef.current.copy(camera.position).sub(pos);
      if (controls?.target) blendFromTargetRef.current.copy(controls.target);
      else {
        blendFromTargetRef.current
          .set(0, 0, -100)
          .applyQuaternion(camera.quaternion)
          .add(camera.position);
      }
      blendFromUpRef.current.copy(camera.up);
    } else {
      blendElapsedMsRef.current += Math.min(delta * 1000, BLEND_MAX_STEP_MS);
    }
    if (jumped) blendElapsedMsRef.current = Infinity;
    wasActiveRef.current = true;
    camera.up.copy(DEFAULT_UP);

    if (isPov) {
      camera.position.copy(pos).addScaledVector(fwd, POV_FORWARD);
      _povDir.copy(fwd);
      if (_povDir.lengthSq() < 1e-8) _povDir.set(0, 0, 1);
      _povDir.normalize();
      if (povYawRef.current !== 0) {
        _povDir.applyAxisAngle(DEFAULT_UP, povYawRef.current);
      }
      if (povPitchRef.current !== 0) {
        _povRight.crossVectors(_povDir, DEFAULT_UP);
        if (_povRight.lengthSq() > 1e-8) {
          _povRight.normalize();
          _povDir.applyAxisAngle(_povRight, povPitchRef.current);
        }
      }
      _lookTarget
        .copy(camera.position)
        .addScaledVector(_povDir, POV_LOOK_FORWARD);
    } else {
      const chaseFwd = chaseFwdRef.current;
      // After a scrub the heading is a new one, not a turn to ease into.
      if (snapChase || seeked || jumped) {
        chaseFwd.copy(fwd);
      } else {
        const speed = store.isPlaying ? store.playbackSpeed : 1;
        dampChaseHeading(chaseFwd, fwd, delta, speed);
      }
      chaseCameraPose(
        pos,
        chaseFwd,
        t,
        chaseLevelRef.current,
        camera.position,
        camera.up,
      );
      _lookTarget.copy(pos);
    }

    const fov = tableau.camera.fov ?? DEFAULT_TABLEAU_FOV;
    const b = blendElapsedMsRef.current / blendMsRef.current;
    if (b < 1) {
      // Swing the offset from Cassini round to the chase offset, with its
      // length in log space so the approach slows as it closes. The aim and
      // roll lead, so Cassini is centred well before the camera arrives.
      const e = smootherstep(Math.max(0, b));
      const ea = smootherstep(Math.min(1, Math.max(0, b) * BLEND_AIM_LEAD));
      _toOffset.copy(camera.position).sub(pos);
      const fromOffset = blendFromOffsetRef.current;
      const fromLen = fromOffset.length();
      const toLen = _toOffset.length();
      if (fromLen > 1e-6 && toLen > 1e-6) {
        _offsetDir.copy(fromOffset).divideScalar(fromLen);
        _swing.setFromUnitVectors(_offsetDir, _toOffset.divideScalar(toLen));
        _swing.slerpQuaternions(IDENTITY_QUAT, _swing, e);
        _offsetDir.applyQuaternion(_swing);
        camera.position
          .copy(pos)
          .addScaledVector(_offsetDir, logLerp(fromLen, toLen, e));
      } else {
        camera.position.copy(pos).add(_toOffset.lerp(fromOffset, 1 - e));
      }
      _lookTarget.lerpVectors(blendFromTargetRef.current, _lookTarget, ea);
      _upBlend.lerpVectors(blendFromUpRef.current, camera.up, ea);
      if (_upBlend.lengthSq() > 1e-8) camera.up.copy(_upBlend.normalize());
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = tanFovLerp(blendFromFovRef.current, fov, e);
      }
    } else if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = fov;
    }
    if (controls?.target) controls.target.copy(_lookTarget);
    camera.lookAt(_lookTarget);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.updateProjectionMatrix();
    }
  });

  return null;
}
