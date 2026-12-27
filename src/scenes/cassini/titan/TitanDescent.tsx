// Cuts the camera down to Huygens for its landing and back to Titan after.

import { useFrame, useThree } from "@react-three/fiber";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { useMissionStore } from "@/store/missionStore";
import { TITAN_TABLEAU_ID, isArrivalTableau } from "../arrival/lib/arrivalShot";
import { DESCENT_VIEW_END_T } from "../data/missionConstants";
import { DEFAULT_TABLEAU_FOV, TABLEAUS, getActiveTableau } from "../data/tableaus";
import { inDescentView } from "../lib/titanCamera";
import { useTransitionStore } from "../lib/useTransitionStore";
import { descentKit } from "./lib/descentKit";
import { createLayerGate } from "./lib/descentLayer";
import { descentClock } from "./lib/descentPath";
import { descentView, type DescentView } from "./lib/descentShot";
import { CutHaze } from "./parts/CutHaze";
import { TitanDescentStage } from "./TitanDescentStage";

const TITAN = TABLEAUS.find((tb) => tb.id === TITAN_TABLEAU_ID)!;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
// Waits after the first hull on the opening screen.
const KIT_HOLDOFF_MS = 1500;
const STAGE_HOLDOFF_MS = 6500;
const _aim = new THREE.Vector3();

function viewWanted(): boolean {
  const { currentT, titanCameraOverride } = useMissionStore.getState();
  return (
    inDescentView(currentT, titanCameraOverride) &&
    useTransitionStore.getState().phase !== "flying"
  );
}

export function TitanDescent() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as {
    target?: THREE.Vector3;
  } | null;
  const gate = useMemo(() => createLayerGate(), []);
  const readyRef = useRef(false);
  const nonceRef = useRef(0);
  const view = useRef<DescentView>({
    pos: { x: 0, y: 0, z: 0 },
    dir: { x: 0, y: 0, z: 0 },
    fov: 0,
  });

  const hullReady = useMissionStore((s) => s.hullReady);
  const [early, setEarly] = useState(false);
  useEffect(() => {
    if (!hullReady) return;
    const kitId = setTimeout(() => void descentKit(), KIT_HOLDOFF_MS);
    const stageId = setTimeout(() => {
      if (!useMissionStore.getState().isPlaying) setEarly(true);
    }, STAGE_HOLDOFF_MS);
    return () => {
      clearTimeout(kitId);
      clearTimeout(stageId);
    };
  }, [hullReady]);

  const staged = useMissionStore((s) => {
    const { id, kind } = getActiveTableau(s.currentT);
    if (kind === "cruise") return early;
    return isArrivalTableau(id) || id === TITAN_TABLEAU_ID;
  });
  const onReady = useCallback(() => {
    readyRef.current = true;
  }, []);
  useEffect(() => {
    if (!staged) readyRef.current = false;
  }, [staged]);

  useEffect(() => () => gate.exit(), [gate]);

  // Ahead of TransitionDriver, which may start a fly from the camera's pose.
  useFrame(() => {
    if (!gate.active || viewWanted()) return;
    gate.exit();
    camera.up.copy(WORLD_UP);
    const state = useMissionStore.getState();
    if (
      state.currentT >= DESCENT_VIEW_END_T &&
      state.titanCameraOverride === "shoulder"
    ) {
      state.setTitanCameraOverride(null);
    }
    // A jump has framed its target tableau already.
    if (state.cameraResetNonce !== nonceRef.current) return;
    camera.position.set(...TITAN.camera.pos);
    _aim.set(...TITAN.camera.lookAt);
    controls?.target?.copy(_aim);
    camera.lookAt(_aim);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = TITAN.camera.fov ?? DEFAULT_TABLEAU_FOV;
      camera.updateProjectionMatrix();
    }
  }, -2.5);

  useFrame(() => {
    if (!viewWanted()) return;
    gate.enter(camera);
    const { currentT, cameraResetNonce } = useMissionStore.getState();
    nonceRef.current = cameraResetNonce;
    const { pos, dir, fov } = descentView(descentClock(currentT), view.current);
    camera.up.copy(WORLD_UP);
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z);
    if (camera instanceof THREE.PerspectiveCamera && camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  return (
    <>
      <CutHaze readyRef={readyRef} />
      {staged && (
        <Suspense fallback={null}>
          <TitanDescentStage onReady={onReady} />
        </Suspense>
      )}
    </>
  );
}
