// Everything the descent camera can see, on its private render layer.

import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { use, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useMissionStore } from "@/store/missionStore";
import { DESCENT_VIEW_T } from "../data/missionConstants";
import { SUN_DIR, airAt, createAir } from "./lib/atmosphere";
import { smoothstep } from "./lib/curves";
import { descentKit } from "./lib/descentKit";
import { DESCENT_LAYER } from "./lib/descentLayer";
import {
  PROBE_REST_M,
  altitudeKmAt,
  descentClock,
  groundTrack,
  groundY,
  probeOffset,
} from "./lib/descentPath";
import { descentView, type DescentView } from "./lib/descentShot";
import { createGroundUniforms } from "./lib/groundShader";
import { DescentProbe } from "./parts/DescentProbe";
import { HazeDome } from "./parts/HazeDome";
import { LandingDust } from "./parts/LandingDust";
import { LandingSite } from "./parts/LandingSite";
import { Parachute } from "./parts/Parachute";

const GROUND_MAPS = [
  "/textures/titan/ground_far.webp",
  "/textures/titan/ground_mid.webp",
  "/textures/titan/ground_near.webp",
];
const COMPILE_BUDGET_MS = 3000;

const _probe = { x: 0, y: 0, z: 0 };

/** Draws the descent's first view into one pixel, ahead of the real frame. */
function drawAhead(gl: THREE.WebGLRenderer, scene: THREE.Scene): void {
  const eye = new THREE.PerspectiveCamera(60, 1, 0.1, 1e5);
  eye.layers.set(DESCENT_LAYER);
  const { pos, dir } = descentView(descentClock(DESCENT_VIEW_T), {
    pos: { x: 0, y: 0, z: 0 },
    dir: { x: 0, y: 0, z: 0 },
    fov: 0,
  });
  eye.position.set(pos.x, pos.y, pos.z);
  eye.lookAt(pos.x + dir.x, pos.y + dir.y, pos.z + dir.z);
  gl.setScissorTest(true);
  gl.setScissor(0, 0, 1, 1);
  gl.render(scene, eye);
  gl.setScissorTest(false);
}

export function TitanDescentStage({ onReady }: { onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const groupRef = useRef<THREE.Group>(null);
  const compiledRef = useRef(false);
  const drawnRef = useRef(false);
  const sunRef = useRef<THREE.DirectionalLight>(null);
  const skyRef = useRef<THREE.HemisphereLight>(null);
  const view = useRef<DescentView>({
    pos: { x: 0, y: 0, z: 0 },
    dir: { x: 0, y: 0, z: 0 },
    fov: 0,
  });

  const kit = use(descentKit());
  const { grain, shade } = kit;
  // Decoded off the main thread, already flipped.
  const images = useLoader(THREE.ImageBitmapLoader, GROUND_MAPS, (loader) => {
    loader.setOptions({ imageOrientation: "flipY" });
  });
  const [far, mid, near] = useMemo(() => {
    const maps = images.map((image) => {
      const map = new THREE.Texture(image);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 16;
      map.needsUpdate = true;
      return map;
    }) as [THREE.Texture, THREE.Texture, THREE.Texture];
    // Past its edge the terrain repeats mirrored, deep in the haze.
    maps[0].wrapS = maps[0].wrapT = THREE.MirroredRepeatWrapping;
    return maps;
  }, [images]);

  const air = useMemo(() => createAir(), []);
  const uniforms = useMemo(
    () => createGroundUniforms({ far, mid, near, grain, shade }, air),
    [far, mid, near, grain, shade, air],
  );

  useLayoutEffect(() => {
    groupRef.current?.traverse((o) => o.layers.set(DESCENT_LAYER));
  });

  // Uploads one map per frame, then compiles.
  useEffect(() => {
    let cancelled = false;
    const maps = [grain, shade, near, mid, far];
    const next = () => {
      if (cancelled) return;
      const map = maps.shift();
      if (map) {
        gl.initTexture(map);
        requestAnimationFrame(next);
        return;
      }
      const eye = new THREE.PerspectiveCamera();
      eye.layers.set(DESCENT_LAYER);
      const ready = () => {
        if (!cancelled) compiledRef.current = true;
      };
      // compileAsync never settles if a material is disposed mid-compile.
      setTimeout(ready, COMPILE_BUDGET_MS);
      void gl.compileAsync(groupRef.current!, eye, scene).then(ready);
    };
    requestAnimationFrame(next);
    return () => {
      cancelled = true;
      for (const map of [grain, shade, near, mid, far]) map.dispose();
    };
  }, [gl, scene, grain, shade, near, mid, far, onReady]);

  useFrame(() => {
    if (compiledRef.current && !drawnRef.current) {
      drawnRef.current = true;
      // During playback the first draw waits for the haze at the cut.
      if (!useMissionStore.getState().isPlaying) drawAhead(gl, scene);
      onReady();
    }
    const s = descentClock(useMissionStore.getState().currentT);
    const altKm = altitudeKmAt(s);
    airAt(altKm, air);
    uniforms.uHaze.value = air.haze / 1000;
    const y = groundY(s);
    uniforms.uCamH.value = descentView(s, view.current).pos.y - y;
    const [tx, tz] = groundTrack(s);
    uniforms.uTrack.value.set(tx, tz);

    probeOffset(s, _probe);
    const gap = Math.max(0, _probe.y - y - PROBE_REST_M);
    uniforms.uContact.value.set(
      tx + _probe.x,
      tz + _probe.z,
      0.72 + gap * 0.6,
      smoothstep(5, 0, gap),
    );

    sunRef.current?.color.copy(air.sun);
    skyRef.current?.color.copy(air.sky);
    skyRef.current?.groundColor.copy(air.bounce);
  });

  return (
    <group ref={groupRef}>
      <directionalLight
        ref={sunRef}
        position={SUN_DIR.clone().multiplyScalar(100)}
        intensity={2.4}
      />
      <hemisphereLight ref={skyRef} intensity={2.4} />
      <HazeDome uniforms={uniforms} />
      <LandingSite uniforms={uniforms} kit={kit} />
      <DescentProbe />
      <Parachute uniforms={uniforms} />
      <LandingDust />
    </group>
  );
}
