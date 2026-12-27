// Uniforms and GLSL shared by the haze dome and the ground patch.

import * as THREE from "three";
import { type Air, SUN_DIR } from "./atmosphere";

export interface GroundMaps {
  far: THREE.Texture;
  mid: THREE.Texture;
  near: THREE.Texture;
  grain: THREE.Texture;
  /** Contact shade under the pebbles, landing site at the centre. */
  shade: THREE.Texture;
}

/** Side of the square the contact shade map covers, metres. */
export const SHADE_SPAN_M = 24;

export function createGroundUniforms(maps: GroundMaps, air: Air) {
  return {
    uFar: { value: maps.far },
    uMid: { value: maps.mid },
    uNear: { value: maps.near },
    uGrain: { value: maps.grain },
    uShade: { value: maps.shade },
    uZenith: { value: air.zenith },
    uHorizon: { value: air.horizon },
    uNadir: { value: air.nadir },
    uGlow: { value: air.glow },
    uSkyLight: { value: air.sky },
    uSunLight: { value: air.sun },
    uBounce: { value: air.bounce },
    uSun: { value: SUN_DIR },
    /** Extinction per metre. */
    uHaze: { value: 0 },
    /** Camera height over the ground, metres. */
    uCamH: { value: 1 },
    /** Ground point under the frame origin, metres east and south. */
    uTrack: { value: new THREE.Vector2() },
    /** Probe contact shadow: x, z, radius, strength. */
    uContact: { value: new THREE.Vector4(0, 0, 1, 0) },
  };
}

export type GroundUniforms = ReturnType<typeof createGroundUniforms>;

export const GROUND_GLSL = /* glsl */ `
  uniform sampler2D uFar;
  uniform sampler2D uMid;
  uniform sampler2D uNear;
  uniform sampler2D uGrain;
  uniform sampler2D uShade;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uNadir;
  uniform vec3 uGlow;
  uniform vec3 uSun;
  uniform float uHaze;
  uniform float uCamH;
  uniform vec2 uTrack;
  uniform vec4 uContact;

  // #c89355, off the surface photo.
  const vec3 SOIL = vec3(0.578, 0.292, 0.091);

  // Colour multiplier in full contact shade.
  const vec3 DAMP = vec3(0.3, 0.22, 0.15);

  vec2 mapUv(vec2 g, float span) {
    return vec2(0.5 + g.x / span, 0.5 - g.y / span);
  }

  float inside(vec2 g, float halfSpan) {
    float d = max(abs(g.x), abs(g.y)) / halfSpan;
    return 1.0 - smoothstep(0.72, 0.97, d);
  }

  vec2 turn(vec2 g, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(c * g.x - s * g.y, s * g.x + c * g.y);
  }

  // Slope toward the Sun, read off the cobble heights.
  float relief(vec2 g, float span, float a) {
    vec2 uv = turn(g, a) / span;
    vec2 toSun = turn(normalize(uSun.xz), a) * 0.006;
    return texture2D(uGrain, uv).g - texture2D(uGrain, uv + toSun).g;
  }

  float soil(vec2 g, float span, float a) {
    return texture2D(uGrain, turn(g, a) / span).r - 0.5;
  }

  vec3 groundColor(vec2 g) {
    vec3 c = texture2D(uFar, mapUv(g, 48000.0)).rgb;
    c = mix(c, texture2D(uMid, mapUv(g, 12000.0)).rgb, inside(g, 6000.0));
    c = mix(c, texture2D(uNear, mapUv(g, 2400.0)).rgb, inside(g, 1200.0));

    float low = 1.0 - smoothstep(300.0, 2500.0, uCamH);
    float landed = 1.0 - smoothstep(1.4, 6.2, log(uCamH));
    float r = length(g);
    c += vec3(0.034, 0.016, 0.005) * (1.0 - smoothstep(0.0, 0.1, c.g));

    float f = 1.0;
    float outer = 1.0 - inside(g, 9000.0);
    f += outer * 0.3 * soil(g, 9300.0, 0.7);
    f += outer * 0.22 * relief(g, 5100.0, 1.9);
    f += low * 0.55 * soil(g, 610.0, 0.4);
    f += low * mix(0.5, 0.2, landed) * soil(g, 97.0, 1.3);
    f += low * (1.0 - landed) * 0.55 * relief(g, 160.0, 2.1);
    f += landed * 0.2 * soil(g, 9.0, 0.9);
    f += landed * 0.32 * soil(g, 1.7, 2.6);
    f += landed * 0.3 * soil(g, 0.45, 0.3);
    f += landed * 0.7 * relief(g, 23.0, 0.2) * smoothstep(7.0, 16.0, r);
    // Two tilings in patches hide the repeat.
    float patches = smoothstep(-0.08, 0.08, soil(g, 61.0, 0.2));
    float cobbles = mix(relief(g, 7.0, 1.1), relief(g, 10.7, 2.5), patches);
    f += landed * 0.85 * cobbles * smoothstep(5.0, 11.0, r);

    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 near = SOIL * clamp(lum / 0.17, 0.75, 1.25);
    c = mix(c, near, landed * 0.85) * max(f, 0.0);

    float stone = mix(
      texture2D(uGrain, turn(g, 1.1) / 7.0).g,
      texture2D(uGrain, turn(g, 2.5) / 10.7).g,
      patches
    );
    stone = smoothstep(0.12, 0.4, stone) * landed * smoothstep(15.0, 24.0, r);
    c = mix(c, SOIL * 1.3 * max(f, 0.5), 0.55 * stone);

    float shade = texture2D(uShade, mapUv(g, ${SHADE_SPAN_M.toFixed(1)})).r;
    c *= mix(DAMP, vec3(1.0), mix(1.0, shade, landed * inside(g, ${(SHADE_SPAN_M / 2).toFixed(1)})));
    vec2 q = (g - uContact.xy) / uContact.z;
    vec2 away = q + normalize(uSun.xz) * 0.55;
    float dark = 0.75 * exp(-dot(q, q) * 1.5) + 0.5 * exp(-dot(away, away) * 1.1);
    c *= mix(vec3(1.0), DAMP, min(1.0, uContact.w * dark));
    return c;
  }

  vec3 hazeColor(vec3 d) {
    float up = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-up * 3.2));
    c = mix(c, uNadir, smoothstep(0.0, 0.85, -d.y));
    float s = max(dot(d, uSun), 0.0);
    return c + uGlow * (0.1 * pow(s, 3.0) + 0.3 * pow(s, 14.0));
  }
`;

/** Lit albedo that equals the ground's brightness on a flat, open surface. */
export const LIT_GLSL = /* glsl */ `
  uniform vec3 uSkyLight;
  uniform vec3 uSunLight;
  uniform vec3 uBounce;

  vec3 daylight(vec3 n, vec3 sun) {
    vec3 amb = mix(uBounce * 0.55, uSkyLight, 0.5 + 0.5 * n.y);
    return amb + uSunLight * max(dot(n, sun), 0.0);
  }
`;
