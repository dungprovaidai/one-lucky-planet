import * as THREE from 'three';
import { LIGHT } from './glsl';
import { shared } from './uniforms';

const VERT = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aInfo;
varying vec3 vWorld, vNormal, vColor, vLocal;
varying vec2 vInfo;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vLocal = position;
  vColor = aColor;
  vInfo = aInfo;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const BODY_FRAG = /* glsl */ `
uniform float uGlow;
uniform vec3 uGlowColor;
varying vec3 vWorld, vNormal, vColor;
${LIGHT}
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorld);
  float shadow = sampleShadow(vWorld, 0.002);
  vec3 col = toonShade(vColor, N, vWorld, shadow, 1.0, 0.8);
  col += pow(max(dot(reflect(-uSunDir, N), V), 0.0), 28.0) * 0.28 * shadow;
  col += uGlowColor * uGlow * 0.5;
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const WING_FRAG = /* glsl */ `
uniform vec3 uWing, uWingEdge;
uniform float uOpacity, uPattern, uGlow;
uniform vec3 uGlowColor;
varying vec3 vWorld, vNormal, vLocal;
varying vec2 vInfo;
${LIGHT}
void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  float t = vInfo.y;
  vec3 albedo;
  float alpha = uOpacity;
  if (uPattern > 0.5) {
    // Butterfly: warm body colour, soft dark margin with pale beads, fine veins.
    albedo = mix(uWing * 1.08, uWing, smoothstep(0.0, 0.5, t));
    float a = atan(vLocal.z, vLocal.x);
    float vein = (1.0 - smoothstep(0.02, 0.09, abs(sin(a * 7.0)))) * smoothstep(0.1, 0.4, t);
    albedo = mix(albedo, uWingEdge, vein * 0.32);
    albedo = mix(albedo, uWingEdge, smoothstep(0.78, 0.86, t));
    float bead = (1.0 - smoothstep(0.18, 0.3, abs(fract(a * 6.5) - 0.5))) * (1.0 - smoothstep(0.02, 0.045, abs(t - 0.9)));
    albedo = mix(albedo, vec3(1.0, 0.95, 0.84), bead);
  } else {
    albedo = mix(uWing, uWingEdge, smoothstep(0.7, 1.0, t));
    float vein = 1.0 - smoothstep(0.0, 0.12, abs(sin(vLocal.x * 520.0 + vLocal.z * 900.0)));
    albedo = mix(albedo, uWingEdge, vein * 0.35 * smoothstep(0.2, 0.7, t));
    alpha = uOpacity * (0.7 + 0.5 * smoothstep(0.6, 1.0, t) + vein * 0.2);
  }
  float lit = 0.62 + 0.38 * smoothstep(-0.3, 0.5, abs(dot(N, uSunDir)));
  vec3 col = albedo * mix(uShadow, uLight, lit) + uShadowLift;
  col += albedo * uSunGlow * pow(max(dot(normalize(vWorld - cameraPosition), uSunDir), 0.0), 2.0) * 0.35;
  col += uGlowColor * uGlow * 0.5;
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, alpha);
}
`;

export const insectBodyMaterial = (glow: { value: number }, glowColor: THREE.Color) =>
  new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: BODY_FRAG, side: THREE.DoubleSide,
    uniforms: shared({ uGlow: glow, uGlowColor: { value: glowColor } }),
  });

export function wingMaterial(colour: string, edge: string, opacity: number, pattern: boolean, glow: { value: number }, glowColor: THREE.Color) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: WING_FRAG, side: THREE.DoubleSide, transparent: opacity < 1, depthWrite: opacity >= 1,
    uniforms: shared({
      uWing: { value: new THREE.Color(colour) }, uWingEdge: { value: new THREE.Color(edge) }, uOpacity: { value: opacity },
      uPattern: { value: pattern ? 1 : 0 }, uGlow: glow, uGlowColor: { value: glowColor },
    }),
  });
}
