// A light puff of dust thrown out from under the probe at touchdown.

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { makeLogDepthShaderMaterial } from "../../lib/logDepthShaderMaterial";
import { FALL_SECONDS, WIND, groundY } from "../lib/descentPath";
import { descentView, type DescentView } from "../lib/descentShot";
import { seededRandom } from "../lib/seededRandom";
import { useDescentFrame } from "../lib/useDescentFrame";

const COUNT = 90;
const LIFE_S = 3.2;

const VERT = /* glsl */ `
  attribute vec4 seed;
  uniform float uAge;
  uniform float uPxPerM;
  uniform vec2 uWind;
  varying float vAlpha;
  void main() {
    float reach = 0.55 + (0.35 + 1.1 * seed.y) * (1.0 - exp(-uAge * 2.2));
    vec3 p = vec3(cos(seed.x) * reach, 0.0, sin(seed.x) * reach);
    p.xz += uWind * 0.35 * uAge;
    p.y = 0.04 + (0.08 + 0.34 * seed.z) * (1.0 - exp(-uAge * 1.8));
    float size = 0.22 + 0.5 * seed.w + 0.35 * uAge;
    vAlpha = smoothstep(0.0, 0.12, uAge) * exp(-uAge * 1.1) * 0.24;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = size * uPxPerM / max(-mv.z, 0.1);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  varying float vAlpha;
  uniform vec3 uColor;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = vAlpha * smoothstep(1.0, 0.0, d);
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }
`;

export function LandingDust() {
  const gl = useThree((s) => s.gl);
  const view = useRef<DescentView>({
    pos: { x: 0, y: 0, z: 0 },
    dir: { x: 0, y: 0, z: 0 },
    fov: 0,
  });

  const points = useMemo(() => {
    const rnd = seededRandom(9);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3),
    );
    const seed = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) {
      seed.set([rnd() * Math.PI * 2, rnd(), rnd(), rnd()], i * 4);
    }
    geometry.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    const material = makeLogDepthShaderMaterial({
      uniforms: {
        uAge: { value: 0 },
        uPxPerM: { value: 1 },
        uWind: { value: new THREE.Vector2(...WIND) },
        uColor: { value: new THREE.Color("#d3a063") },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Points(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    return mesh;
  }, []);

  useEffect(
    () => () => {
      points.geometry.dispose();
      points.material.dispose();
    },
    [points],
  );

  useDescentFrame((s) => {
    const age = s - FALL_SECONDS;
    points.visible = age > 0 && age < LIFE_S;
    if (!points.visible) return;
    points.position.y = groundY(s);
    const u = points.material.uniforms;
    u.uAge!.value = age;
    const { fov } = descentView(s, view.current);
    u.uPxPerM!.value =
      gl.domElement.height / (2 * Math.tan((fov * Math.PI) / 360));
  });

  return <primitive object={points} />;
}
