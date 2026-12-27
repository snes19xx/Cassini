// Fills the frame with haze over the cut into the descent and the cut out.

import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useMissionStore } from "@/store/missionStore";
import { inDescentView } from "../../lib/titanCamera";
import { airAt, createAir } from "../lib/atmosphere";
import { DESCENT_LAYER } from "../lib/descentLayer";
import { altitudeKmAt, cutHaze, descentClock } from "../lib/descentPath";

const VERT = /* glsl */ `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    gl_FragColor = vec4(uColor, uOpacity);
    #include <colorspace_fragment>
  }
`;

export function CutHaze({ readyRef }: { readyRef: RefObject<boolean> }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const air = useMemo(() => createAir(), []);
  const geometry = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: air.horizon }, uOpacity: { value: 0 } },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    [air],
  );
  useEffect(() => {
    meshRef.current?.layers.enable(DESCENT_LAYER);
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const { currentT, titanCameraOverride } = useMissionStore.getState();
    const s = descentClock(currentT);
    const waiting =
      !readyRef.current && inDescentView(currentT, titanCameraOverride);
    const opacity = waiting
      ? 1
      : titanCameraOverride === "wide"
        ? 0
        : cutHaze(s);
    mesh.visible = opacity > 0;
    if (!mesh.visible) return;
    airAt(altitudeKmAt(s), air);
    material.uniforms.uOpacity!.value = opacity;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      renderOrder={10000}
      frustumCulled={false}
      visible={false}
    />
  );
}
