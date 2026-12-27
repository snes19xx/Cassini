// src/scenes/cassini/finale/parts/PrewarmTerminal.tsx
//
// Idle-time shader pre-warm for the finale subtrees, so the compile stalls
// on SWING AROUND and SATURN'S ATMOSPHERE entry pay at browser idle instead.

import { Trail } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BloomEffect,
  EffectComposer as PostEffectComposer,
  EffectPass,
  RenderPass,
} from "postprocessing";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useMissionStore } from "../../../../store/missionStore";
import { HULL_GROUP_NAME } from "../../Spacecraft";
import { isTerminalTableau } from "../../data/missionConstants";
import { getActiveTableau } from "../../data/tableaus";
import { createTerminalDeckMaterial } from "../../parts/SaturnBody";
import { CassiniTrail } from "./CassiniTrail";
import { RingBackdrop } from "./RingBackdrop";
import { RingParticleField } from "./RingParticleField";
import { SkyDome } from "./SkyDome";
import { VolumetricRings } from "./VolumetricRings";

let warmed = false;

type Phase = "pending" | "warming" | "done";

// Keeps the warm out of the opening settle, after texture decodes and
// first-paint shader compiles.
const WARM_HOLDOFF_MS = 8000;
// Holdoff from the first hull while nothing is playing.
const PAUSED_HOLDOFF_MS = 4000;
// FAMILY PORTRAIT, still enough to hide the compile during playback.
const QUIET_T = 0.81;
const COMPILE_BUDGET_MS = 1500;
// Backstop against a wedged compileAsync; the warm window always closes.
const WARM_MAX_MS = 4000;

/**
 * compileAsync with a render target bound, so the cached programs are the
 * ones the terminal actually draws with. Three keys programs on output
 * colour space, and FinaleBloom's RenderPass draws into an offscreen buffer.
 */
function compileForComposer(
  gl: THREE.WebGLRenderer,
  target: THREE.WebGLRenderTarget,
  object: THREE.Object3D,
  camera: THREE.Camera,
  targetScene?: THREE.Scene,
): Promise<unknown> {
  const prev = gl.getRenderTarget();
  gl.setRenderTarget(target);
  try {
    return gl.compileAsync(object, camera, targetScene);
  } finally {
    gl.setRenderTarget(prev);
  }
}

/** Resolves when `p` settles or the budget expires; never rejects, never hangs. */
function withBudget(p: Promise<unknown>, budgetMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, budgetMs);
    const settle = () => {
      clearTimeout(timer);
      resolve();
    };
    p.then(settle, settle);
  });
}

// Matches FinaleBloom's variant knobs; only intensity differs, and that's
// a uniform, not a shader permutation.
const WARM_BLOOM = { luminanceThreshold: 3.0, levels: 6 };

/** Compiles FinaleBloom's shader chain against a throwaway offscreen target. */
function warmBloomOffscreen(gl: THREE.WebGLRenderer, camera: THREE.Camera) {
  let composer: PostEffectComposer | undefined;
  const warmScene = new THREE.Scene();
  const prevSize = gl.getSize(new THREE.Vector2());
  const prevPixelRatio = gl.getPixelRatio();
  try {
    composer = new PostEffectComposer(gl, {
      frameBufferType: THREE.HalfFloatType,
    });
    composer.autoRenderToScreen = false;
    composer.addPass(new RenderPass(warmScene, camera));
    composer.addPass(
      new EffectPass(
        camera,
        new BloomEffect({
          luminanceThreshold: WARM_BLOOM.luminanceThreshold,
          intensity: 0,
          levels: WARM_BLOOM.levels,
          mipmapBlur: true,
        }),
      ),
    );
    composer.render();
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[PrewarmTerminal] offscreen bloom warm skipped", err);
    }
  } finally {
    composer?.dispose();
    gl.setRenderTarget(null);
    gl.setPixelRatio(prevPixelRatio);
    gl.setSize(prevSize.x, prevSize.y, false);
  }
}

export function PrewarmTerminal() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);

  const [phase, setPhase] = useState<Phase>(warmed ? "done" : "pending");
  const groupRef = useRef<THREE.Group>(null);
  // The orbital finale draws straight to the screen, not through the
  // composer, so its programs are keyed without a render target.
  const orbitalGroupRef = useRef<THREE.Group>(null);
  const compiledRef = useRef(false);
  const warmFramesRef = useRef(0);
  const warmStartMsRef = useRef(0);

  const deckMaterial = useMemo(() => createTerminalDeckMaterial(), []);
  useEffect(() => () => deckMaterial.dispose(), [deckMaterial]);

  const hullReady = useMissionStore((s) => s.hullReady);
  const startedRef = useRef(false);
  const start = useCallback(() => {
    if (startedRef.current || warmed) return;
    startedRef.current = true;
    const t = useMissionStore.getState().currentT;
    if (isTerminalTableau(getActiveTableau(t).id)) {
      warmed = true;
      setPhase("done");
      return;
    }
    setPhase("warming");
  }, []);

  useEffect(() => {
    if (warmed || !hullReady) return;
    const id = setTimeout(() => {
      if (!useMissionStore.getState().isPlaying) start();
    }, PAUSED_HOLDOFF_MS);
    return () => clearTimeout(id);
  }, [hullReady, start]);

  useEffect(() => {
    if (warmed) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const kick = () => {
      if (cancelled) return;
      const quiet = () => {
        const { isPlaying, currentT } = useMissionStore.getState();
        return !isPlaying || currentT >= QUIET_T;
      };
      if (quiet()) {
        start();
        return;
      }
      unsubscribe = useMissionStore.subscribe(() => {
        if (!quiet()) return;
        unsubscribe?.();
        start();
      });
    };
    let idleId: number | undefined;
    let idleTimeoutId: ReturnType<typeof setTimeout> | undefined;
    const holdId = setTimeout(() => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(kick, { timeout: 8000 });
      } else {
        idleTimeoutId = setTimeout(kick, 1000);
      }
    }, WARM_HOLDOFF_MS);
    return () => {
      cancelled = true;
      unsubscribe?.();
      clearTimeout(holdId);
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId);
      if (idleTimeoutId !== undefined) clearTimeout(idleTimeoutId);
    };
  }, [start]);

  // Second pass caches the +1-light permutation TerminalSunFill adds.
  useEffect(() => {
    if (phase !== "warming") return;
    let cancelled = false;
    const group = groupRef.current;
    const orbitalGroup = orbitalGroupRef.current;
    warmStartMsRef.current = performance.now();
    // Stands in for the composer's HalfFloat buffer; only its being a
    // non-XR target matters to the program key.
    const composerTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
    });
    (async () => {
      try {
        if (orbitalGroup) {
          await withBudget(
            gl.compileAsync(orbitalGroup, camera, scene),
            COMPILE_BUDGET_MS,
          );
        }
        if (group) {
          await withBudget(
            compileForComposer(gl, composerTarget, group, camera, scene),
            COMPILE_BUDGET_MS,
          );
        }
        const fill = new THREE.DirectionalLight("#ffffff", 0);
        fill.layers.enable(0);
        fill.layers.enable(1);
        scene.add(fill);
        // material.transparent is part of three's program hash, and
        // applyOpacityErosion flips it at disintegration 0.3. Compile the
        // transparent hull variant in this pass too.
        const flipped: THREE.Material[] = [];
        scene.getObjectByName(HULL_GROUP_NAME)?.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const mat = child.material;
          if (mat instanceof THREE.MeshStandardMaterial && !mat.transparent) {
            mat.transparent = true;
            flipped.push(mat);
          }
        });
        try {
          await withBudget(
            compileForComposer(gl, composerTarget, scene, camera),
            COMPILE_BUDGET_MS,
          );
        } finally {
          scene.remove(fill);
          fill.dispose();
          for (const mat of flipped) mat.transparent = false;
        }
        if (!cancelled) warmBloomOffscreen(gl, camera);
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn("[PrewarmTerminal] compile pass failed", err);
        }
      } finally {
        composerTarget.dispose();
        if (!cancelled) compiledRef.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, gl, camera, scene]);

  useFrame(() => {
    if (phase !== "warming") return;
    warmFramesRef.current += 1;
    const expired = performance.now() - warmStartMsRef.current > WARM_MAX_MS;
    if ((compiledRef.current && warmFramesRef.current >= 4) || expired) {
      warmed = true;
      setPhase("done");
    }
  });

  if (phase !== "warming") return null;

  return (
    <>
      <group ref={orbitalGroupRef} visible={false}>
        <VolumetricRings />
        <RingParticleField />
      </group>
      <group ref={groupRef} visible={false}>
        <SkyDome />
        <RingBackdrop />
        <CassiniTrail />
        <mesh material={deckMaterial}>
          <sphereGeometry args={[1, 8, 4]} />
        </mesh>
        <Trail width={1} color="#ffffff" length={2} decay={1} local={false}>
          <mesh>
            <sphereGeometry args={[0.1, 6, 6]} />
            <meshBasicMaterial transparent depthWrite={false} />
          </mesh>
        </Trail>
      </group>
    </>
  );
}
