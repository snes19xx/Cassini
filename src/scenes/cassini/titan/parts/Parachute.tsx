// The stabiliser parachute, its lines, and its collapse after touchdown.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { makeLogDepthShaderMaterial } from "../../lib/logDepthShaderMaterial";
import {
  BRIDLE_LEGS,
  LINES,
  LINE_POINTS,
  RINGS,
  SECTORS,
  bridlePoint,
  canopyIndex,
  canopyPoint,
  linePoint,
  swivelPoint,
} from "../lib/canopy";
import { smoothstep } from "../lib/curves";
import {
  FALL_SECONDS,
  SWING_PIVOT_M,
  groundY,
  sway,
} from "../lib/descentPath";
import { type GroundUniforms, LIT_GLSL } from "../lib/groundShader";
import { useDescentFrame } from "../lib/useDescentFrame";

const VERT = /* glsl */ `
  attribute vec2 cell;
  varying vec3 vNormalW;
  varying vec3 vToEye;
  varying vec2 vCell;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormalW = mat3(modelMatrix) * normal;
    vToEye = cameraPosition - wp.xyz;
    vCell = cell;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vToEye;
  varying vec2 vCell;
  uniform vec3 uSun;
  ${LIT_GLSL}
  void main() {
    vec3 n = normalize(vNormalW);
    if (dot(n, vToEye) < 0.0) n = -n;
    float through = max(dot(-n, uSun), 0.0);
    vec3 light = daylight(n, uSun) * 0.95 + uSunLight * 0.75 * through;
    float seam = abs(fract(vCell.x + 0.5) - 0.5);
    float line = 1.0 - smoothstep(0.0, max(fwidth(vCell.x) * 1.2, 0.03), seam);
    vec3 cloth = vec3(0.98, 0.96, 0.92) * (1.0 - 0.2 * line);
    gl_FragColor = vec4(cloth * light, 1.0);
    #include <colorspace_fragment>
  }
`;

const _p = { x: 0, y: 0, z: 0 };
const LINE_SEGMENTS = LINES * (LINE_POINTS - 1) + BRIDLE_LEGS;

function writeCanopy(attr: THREE.BufferAttribute, u: number, floorY: number) {
  for (let ring = 0; ring < RINGS; ring++) {
    for (let j = 0; j < SECTORS; j++) {
      canopyPoint(ring, j, u, floorY, _p);
      attr.setXYZ(ring * SECTORS + j, _p.x, _p.y, _p.z);
    }
  }
  attr.needsUpdate = true;
}

function writeLines(attr: THREE.BufferAttribute, u: number, floorY: number) {
  let at = 0;
  const push = () => attr.setXYZ(at++, _p.x, _p.y, _p.z);
  for (let i = 0; i < LINES; i++) {
    for (let k = 0; k < LINE_POINTS - 1; k++) {
      linePoint(i, k, u, floorY, _p);
      push();
      linePoint(i, k + 1, u, floorY, _p);
      push();
    }
  }
  for (let leg = 0; leg < BRIDLE_LEGS; leg++) {
    bridlePoint(leg, u, _p);
    push();
    swivelPoint(u, floorY, _p);
    push();
  }
  attr.needsUpdate = true;
}

export function Parachute({ uniforms }: { uniforms: GroundUniforms }) {
  const swingRef = useRef<THREE.Group>(null);
  const breathRef = useRef<THREE.Group>(null);
  // Seconds after touchdown the vertices were last written for.
  const shapedRef = useRef(NaN);

  const canopy = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const count = RINGS * SECTORS;
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(count * 3), 3),
    );
    const cell = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      cell[i * 2] = ((i % SECTORS) * LINES) / SECTORS;
      cell[i * 2 + 1] = Math.floor(i / SECTORS);
    }
    geometry.setAttribute("cell", new THREE.BufferAttribute(cell, 2));
    geometry.setIndex(canopyIndex());
    const material = makeLogDepthShaderMaterial({
      uniforms: {
        uSun: uniforms.uSun,
        uSkyLight: uniforms.uSkyLight,
        uSunLight: uniforms.uSunLight,
        uBounce: uniforms.uBounce,
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  }, [uniforms]);

  const lines = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(LINE_SEGMENTS * 6), 3),
    );
    const mesh = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({
        color: "#efe2cb",
        transparent: true,
        opacity: 0.7,
      }),
    );
    mesh.frustumCulled = false;
    return mesh;
  }, []);

  useEffect(
    () => () => {
      for (const m of [canopy, lines]) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
    [canopy, lines],
  );

  useDescentFrame((s) => {
    const swing = swingRef.current;
    if (!swing) return;
    const [rx, rz] = sway(s);
    swing.rotation.set(rx, 0, rz);

    const u = Math.max(0, s - FALL_SECONDS);
    const breath = 1 - smoothstep(0, 0.4, u);
    const pulse = breath * (0.014 * Math.sin(5.3 * s) + 0.008 * Math.sin(9.1 * s));
    breathRef.current!.scale.set(1 + pulse, 1 - pulse * 0.4, 1 + pulse);

    if (u === shapedRef.current) return;
    shapedRef.current = u;
    const floorY = u > 0 ? groundY(s) : -1e6;
    writeCanopy(
      canopy.geometry.getAttribute("position") as THREE.BufferAttribute,
      u,
      floorY,
    );
    canopy.geometry.computeVertexNormals();
    writeLines(
      lines.geometry.getAttribute("position") as THREE.BufferAttribute,
      u,
      floorY,
    );
  });

  return (
    <group ref={swingRef} position={[0, SWING_PIVOT_M, 0]}>
      <group ref={breathRef} position={[0, -SWING_PIVOT_M, 0]}>
        <primitive object={canopy} />
        <primitive object={lines} />
      </group>
    </group>
  );
}
