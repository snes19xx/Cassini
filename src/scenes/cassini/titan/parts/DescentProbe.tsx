// Huygens at true size under its parachute.

import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SUN_DIR } from "../lib/atmosphere";
import {
  WIND,
  probeOffset,
  restTilt,
  spinAngle,
  sway,
} from "../lib/descentPath";
import { useDescentFrame } from "../lib/useDescentFrame";

const PROBE_WIDTH_M = 1.3;

/** Haze above and ground below, for the foil to reflect. */
function createHazeEnvironment(gl: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const geometry = new THREE.SphereGeometry(10, 32, 24);
  const pos = geometry.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const up = new THREE.Color("#f3c98e");
  const level = new THREE.Color("#d39a58");
  const down = new THREE.Color("#9c6a3a");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    if (y > 0) c.lerpColors(level, up, y);
    else c.lerpColors(level, down, Math.min(1, -y * 5));
    const s = (pos.getX(i) * SUN_DIR.x + pos.getZ(i) * SUN_DIR.z) / 10 + y * SUN_DIR.y;
    c.multiplyScalar(0.75 + 2.4 * Math.max(0, s) ** 10);
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  const pmrem = new THREE.PMREMGenerator(gl);
  const target = pmrem.fromScene(scene, 0.02);
  pmrem.dispose();
  geometry.dispose();
  material.dispose();
  return target;
}

type Part = [geometry: THREE.BufferGeometry, color: string, metal: number];

/** Upper deck hardware the hull model leaves out, under crinkled foil. */
function createDeck(crinkle: THREE.Texture | null): THREE.Group {
  const parts: Part[] = [];
  const add = (
    geometry: THREE.BufferGeometry,
    at: [x: number, y: number, z: number],
    color: string,
    metal = 0.2,
  ) => {
    geometry.translate(...at);
    parts.push([geometry, color, metal]);
  };
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.025, 48), [0, 0.26, 0], "#b9b2a4", 0.5);
  add(new THREE.CylinderGeometry(0.15, 0.16, 0.13, 32), [0.02, 0.33, -0.02], "#d8d2c4");
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 32), [0.02, 0.4, -0.02], "#8b8377", 0.6);
  add(new THREE.BoxGeometry(0.15, 0.07, 0.1), [-0.24, 0.3, 0.08], "#3f3a35", 0.4);
  add(new THREE.BoxGeometry(0.09, 0.05, 0.13), [0.24, 0.29, 0.12], "#a8803a", 0.7);
  add(new THREE.BoxGeometry(0.1, 0.06, 0.08), [0.06, 0.3, 0.27], "#4a443d", 0.4);
  for (const [x, z] of [[-0.12, -0.26], [0.27, -0.14]] as const) {
    add(new THREE.CylinderGeometry(0.028, 0.034, 0.05, 12), [x, 0.295, z], "#77706a", 0.6);
    add(new THREE.CylinderGeometry(0.013, 0.013, 0.26, 10), [x, 0.43, z], "#e9e4d8");
  }
  for (let i = 0; i < 36; i++) {
    const vane = new THREE.BoxGeometry(0.004, 0.05, 0.075);
    vane.rotateZ(0.25);
    vane.translate(0.605, 0.085, 0);
    vane.rotateY((i / 36) * Math.PI * 2);
    parts.push([vane, "#cfc6b4", 0.4]);
  }
  const deck = new THREE.Group();
  const skirt = new THREE.CylinderGeometry(0.4, 0.57, 0.17, 48, 4, true);
  skirt.translate(0, 0.165, 0);
  deck.add(
    new THREE.Mesh(
      skirt,
      new THREE.MeshStandardMaterial({
        color: "#8a6d46",
        metalness: 0.75,
        roughness: 0.42,
        normalMap: crinkle,
        normalScale: new THREE.Vector2(1.6, 1.6),
      }),
    ),
  );
  for (const [geometry, color, metalness] of parts) {
    deck.add(
      new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.55 }),
      ),
    );
  }
  return deck;
}

export function DescentProbe() {
  const { scene } = useGLTF("/assets/CassiniHuygensAwithout_Cassini.glb");
  const gl = useThree((s) => s.gl);
  const leanRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);

  const model = useMemo(() => {
    const copy = scene.clone();
    copy.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const material = (child.material as THREE.MeshStandardMaterial).clone();
      material.transparent = false;
      material.opacity = 1;
      if (material.normalMap) {
        material.color.set("#c9985a");
        material.roughness = 0.36;
        material.normalScale.setScalar(2);
      }
      child.material = material;
    });
    const size = new THREE.Box3().setFromObject(copy).getSize(new THREE.Vector3());
    copy.scale.setScalar(PROBE_WIDTH_M / Math.max(size.y, size.z));
    return copy;
  }, [scene]);

  const deck = useMemo(() => {
    let foil: THREE.Texture | null = null;
    model.traverse((child) => {
      if (child instanceof THREE.Mesh) foil ??= child.material.normalMap;
    });
    const crinkle = (foil as THREE.Texture | null)?.clone() ?? null;
    if (crinkle) {
      crinkle.wrapS = crinkle.wrapT = THREE.RepeatWrapping;
      crinkle.repeat.set(5, 0.4);
    }
    return createDeck(crinkle);
  }, [model]);

  useEffect(() => {
    const materials: THREE.MeshStandardMaterial[] = [];
    for (const root of [model, deck]) {
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) materials.push(child.material);
      });
    }
    const env = createHazeEnvironment(gl);
    for (const m of materials) m.envMap = env.texture;
    return () => {
      env.dispose();
      for (const m of materials) m.dispose();
      (deck.children[0] as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshStandardMaterial
      >).material.normalMap?.dispose();
      for (const part of deck.children) (part as THREE.Mesh).geometry.dispose();
    };
  }, [gl, model, deck]);

  useDescentFrame((s) => {
    const lean = leanRef.current;
    if (!lean) return;
    probeOffset(s, lean.position);
    const [rx, rz] = sway(s);
    const rest = restTilt(s);
    lean.rotation.set(rx + rest * WIND[1], 0, rz - rest * WIND[0]);
    spinRef.current!.rotation.y = spinAngle(s);
  });

  return (
    <group ref={leanRef}>
      <group ref={spinRef}>
        <group rotation={[0, 0, -Math.PI / 2]}>
          <primitive object={model} />
        </group>
        <primitive object={deck} />
      </group>
    </group>
  );
}
