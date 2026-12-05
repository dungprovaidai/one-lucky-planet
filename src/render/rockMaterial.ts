import * as THREE from 'three';
import { uRockColours } from '../entities/ground';
import { LIGHT, NOISE } from './glsl';
import { shared } from './uniforms';

const VERT = /* glsl */ `
varying vec3 vWorld, vNormal, vLocal;
void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  vWorld = w.xyz;
  vLocal = position;
  vNormal = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uRockA, uRockB, uMoss, uMossLight;
varying vec3 vWorld, vNormal, vLocal;
${NOISE}
${LIGHT}
void main() {
  vec3 up = normalize(vWorld);
  vec3 N = normalize(vNormal);
  float n1 = vnoise(vWorld * 1.6);
  float n2 = vnoise(vWorld * 6.0);
  float n3 = vnoise(vWorld * 19.0);
  vec3 stone = mix(uRockB, uRockA, smoothstep(0.25, 0.75, n1 * 0.7 + N.y * 0.0 + dot(N, up) * 0.3));
  stone *= 0.95 + 0.1 * n2;
  stone = mix(stone, uRockA * 1.12, smoothstep(0.74, 0.8, vnoise(vWorld * 3.1 + 7.0)) * 0.45);
  // Painted strata and fine cracks.
  float strata = vnoise(vWorld * vec3(1.3, 5.5, 1.3));
  stone *= 1.0 - (1.0 - smoothstep(0.012, 0.05, abs(strata - 0.52))) * 0.2;
  stone = mix(stone, stone * vec3(1.12, 1.02, 0.9), smoothstep(0.5, 0.75, vnoise(vWorld * 2.3 + 11.0)));
  float mossy = dot(N, up) * 0.72 + (n1 - 0.5) * 0.85 + (n2 - 0.5) * 0.32 + (n3 - 0.5) * 0.14;
  float moss = smoothstep(0.47, 0.54, mossy);
  vec3 mossCol = mix(uMoss, uMossLight, smoothstep(0.35, 0.75, n2 * 0.6 + n3 * 0.5));
  vec3 albedo = mix(stone, mossCol, moss);
  // A soft lip of shade under the moss edge.
  albedo *= 1.0 - smoothstep(0.36, 0.47, mossy) * (1.0 - moss) * 0.24;
  vec3 bumpN = normalize(N + moss * (vec3(n3, vnoise(vWorld * 19.0 + 3.0), vnoise(vWorld * 19.0 + 8.0)) - 0.5) * 0.8);
  float ao = mix(0.62, 1.0, smoothstep(-0.32, 0.38, vLocal.y));
  // Separate the planes: a cool sky tone on top, a warmer one toward the sun's side.
  vec3 side = normalize(cross(uSunDir, up) + vec3(1e-5, 2e-5, 0.0));
  albedo *= 0.9 + 0.2 * smoothstep(-0.2, 0.9, dot(N, up));
  albedo *= 1.0 + 0.12 * dot(N, side);
  float shadow = sampleShadow(vWorld, 0.0025);
  vec3 col = toonShade(albedo, bumpN, vWorld, shadow, ao, 0.75);
  col = applyHint(col, vWorld);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const rockMaterial = () =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: shared({ ...uRockColours }) });

export const solidDepthMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    uniforms: shared(),
    colorWrite: false,
  });

/** Draws opaque scenery as "nothing" during picking so that it still occludes. */
export const solidPickMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
    uniforms: shared(),
    side: THREE.DoubleSide,
  });
