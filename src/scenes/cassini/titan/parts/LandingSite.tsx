// The ground Huygens lands on: a shallow relief patch and its cobbles.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { makeLogDepthShaderMaterial } from "../../lib/logDepthShaderMaterial";
import { groundTrack, groundY } from "../lib/descentPath";
import {
  GROUND_GLSL,
  type GroundUniforms,
  LIT_GLSL,
} from "../lib/groundShader";
import type { DescentKit } from "../lib/descentKit";
import { type Pebble, groundLump } from "../lib/pebbles";
import { useDescentFrame } from "../lib/useDescentFrame";

const VISIBLE_BELOW_M = 60;
const NEAR_M = 7;

const PATCH_VERT = /* glsl */ `
  varying vec2 vGround;
  varying vec3 vNormalW;
  void main() {
    vGround = position.xz;
    vNormalW = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PATCH_FRAG = /* glsl */ `
  varying vec2 vGround;
  varying vec3 vNormalW;
  ${GROUND_GLSL}
  void main() {
    vec3 n = normalize(vNormalW);
    float slope = dot(n, uSun) / uSun.y - 1.0;
    vec3 c = groundColor(vGround) * (1.0 + 0.4 * slope);
    float alpha = 1.0 - smoothstep(9.0, 13.5, length(vGround));
    gl_FragColor = vec4(c, alpha);
    #include <colorspace_fragment>
  }
`;

const STONE_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPos;
  varying float vUp;
  varying vec3 vTone;
  void main() {
    vec4 local = instanceMatrix * vec4(position, 1.0);
    mat3 m = mat3(instanceMatrix);
    // Undoes the uneven scale on normals.
    vec3 sq = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
    vNormalW = m * (normal / sq);
    vPos = position * length(m[0]);
    vUp = position.y;
    vTone = instanceColor;
    gl_Position = projectionMatrix * modelViewMatrix * local;
  }
`;

const STONE_FRAG = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPos;
  varying float vUp;
  varying vec3 vTone;
  uniform sampler2D uGrain;
  uniform vec3 uSun;
  ${LIT_GLSL}
  void main() {
    vec2 a = vPos.xz * 2.6 + vTone.xy * 7.0;
    vec2 b = vPos.xy * 2.6 + vTone.yz * 5.0;
    float g = texture2D(uGrain, a).r + texture2D(uGrain, b).r - 1.0;
    float pits = texture2D(uGrain, a * 0.45).g;
    vec3 n = normalize(vNormalW);
    vec3 light = daylight(n, uSun) / daylight(vec3(0.0, 1.0, 0.0), uSun);
    vec3 c = vTone * (1.0 + 0.5 * g - 0.15 * pits) * light;
    c *= mix(0.45, 1.0, smoothstep(-0.28, 0.3, vUp));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

const STONE_DARK = new THREE.Color("#bd8a4e");
const STONE_PALE = new THREE.Color("#e8b574");

function stoneMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  pebbles: Pebble[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, pebbles.length);
  const at = new THREE.Object3D();
  const tone = new THREE.Color();
  pebbles.forEach((p, i) => {
    at.position.set(p.x, groundLump(p.x, p.z) + p.r * p.flat * 0.12, p.z);
    at.rotation.set(0, p.turn, 0);
    at.scale.set(p.r, p.r * p.flat, p.r * p.squash);
    at.updateMatrix();
    mesh.setMatrixAt(i, at.matrix);
    mesh.setColorAt(i, tone.lerpColors(STONE_DARK, STONE_PALE, p.tone));
  });
  mesh.frustumCulled = false;
  return mesh;
}

export function LandingSite({
  uniforms,
  kit,
}: {
  uniforms: GroundUniforms;
  kit: DescentKit;
}) {
  const groupRef = useRef<THREE.Group>(null);

  const patch = useMemo(() => {
    const material = makeLogDepthShaderMaterial({
      uniforms,
      vertexShader: PATCH_VERT,
      fragmentShader: PATCH_FRAG,
      transparent: true,
    });
    const mesh = new THREE.Mesh(kit.patch, material);
    mesh.renderOrder = -900;
    return mesh;
  }, [uniforms, kit]);

  const stones = useMemo(() => {
    const material = makeLogDepthShaderMaterial({
      uniforms: {
        uGrain: uniforms.uGrain,
        uSun: uniforms.uSun,
        uSkyLight: uniforms.uSkyLight,
        uSunLight: uniforms.uSunLight,
        uBounce: uniforms.uBounce,
      },
      vertexShader: STONE_VERT,
      fragmentShader: STONE_FRAG,
    });
    const meshes: THREE.InstancedMesh[] = [];
    for (const [shape, { fine, coarse }] of kit.stones.entries()) {
      const stonesOf = kit.pebbles.filter((p) => p.shape === shape);
      const near = stonesOf.filter((p) => Math.hypot(p.x, p.z) < NEAR_M);
      const far = stonesOf.filter((p) => Math.hypot(p.x, p.z) >= NEAR_M);
      meshes.push(
        stoneMesh(fine, material, near),
        stoneMesh(coarse, material, far),
      );
    }
    return { meshes, material };
  }, [uniforms, kit]);

  useEffect(
    () => () => {
      patch.geometry.dispose();
      patch.material.dispose();
    },
    [patch],
  );
  useEffect(
    () => () => {
      for (const m of stones.meshes) {
        m.geometry.dispose();
        m.dispose();
      }
      stones.material.dispose();
    },
    [stones],
  );

  useDescentFrame((s) => {
    const group = groupRef.current;
    if (!group) return;
    const y = groundY(s);
    group.visible = y > -VISIBLE_BELOW_M;
    const [x, z] = groundTrack(s);
    group.position.set(-x, y, -z);
  });

  return (
    <group ref={groupRef}>
      <primitive object={patch} />
      {stones.meshes.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </group>
  );
}
