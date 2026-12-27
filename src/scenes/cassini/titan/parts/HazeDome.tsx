// Titan's sky, haze and terrain on one inward sphere, drawn behind everything.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { descentView, type DescentView } from "../lib/descentShot";
import { GROUND_GLSL, type GroundUniforms } from "../lib/groundShader";
import { useDescentFrame } from "../lib/useDescentFrame";

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vDir = wp.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uEye;
  ${GROUND_GLSL}

  const float SHEET_GAP = 7000.0;

  // Thin uneven haze sheets at set heights, sliding past on the way down.
  float sheets(vec3 d, vec2 eye) {
    float sum = 0.0;
    float dy = abs(d.y) < 0.02 ? 0.02 * sign(d.y + 1e-5) : d.y;
    for (int i = 0; i < 3; i++) {
      float h = mod(float(i) * SHEET_GAP - uCamH, SHEET_GAP * 3.0) - SHEET_GAP * 1.5;
      float dist = h / dy;
      if (dist <= 0.0) continue;
      float n = texture2D(uGrain, (eye + d.xz * dist) / 21000.0 + float(i) * 0.37).r - 0.5;
      float edge = smoothstep(1.0, 0.7, abs(h) / (SHEET_GAP * 1.5));
      sum += n * edge * exp(-dist / 16000.0);
    }
    return sum;
  }

  void main() {
    vec3 d = normalize(vDir);
    vec2 eye = uTrack + uEye.xz;
    vec3 col = hazeColor(d);

    float dist = uCamH / max(-d.y, 1e-5);
    vec3 ground = groundColor(eye + d.xz * dist);
    float clear = exp(-uHaze * dist);
    float blur = max(fwidth(d.y) * 1.2, 1e-5);
    col = mix(col, ground, clear * smoothstep(0.0, -blur, d.y));

    float high = smoothstep(4000.0, 22000.0, uCamH);
    col *= 1.0 + high * 0.4 * sheets(d, eye) * smoothstep(0.03, 0.2, abs(d.y));

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    gl_FragColor.rgb += (grain - 0.5) / 160.0;
  }
`;

export function HazeDome({ uniforms }: { uniforms: GroundUniforms }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const view = useRef<DescentView>({
    pos: { x: 0, y: 0, z: 0 },
    dir: { x: 0, y: 0, z: 0 },
    fov: 0,
  });
  const eye = useMemo(() => new THREE.Vector3(), []);
  const geometry = useMemo(() => new THREE.SphereGeometry(100, 48, 32), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uEye: { value: eye } },
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
      }),
    [uniforms, eye],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useDescentFrame((s) => {
    const { pos } = descentView(s, view.current);
    eye.set(pos.x, pos.y, pos.z);
    meshRef.current?.position.copy(eye);
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      renderOrder={-1000}
      frustumCulled={false}
    />
  );
}
