import * as THREE from 'three';
import { LIGHT, WIND } from './glsl';
import { shared } from './uniforms';

export const uPalette = { value: Array.from({ length: 12 }, () => new THREE.Color()) };

const VERT = /* glsl */ `
attribute vec4 aTone;
uniform vec3 uPalette[12];
uniform vec3 uPlayer;
uniform vec4 uPush[8];
varying vec3 vWorld, vNormal, vAlbedo;
varying float vHeight, vSoft;
${WIND}
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(position, 1.0);
  vec3 root = (m * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 up = normalize(root);
  float phase = fract(dot(root, vec3(12.7, 7.1, 3.9)));
  float sway = max(aTone.z, 0.0);
  float h = clamp(position.y / 0.2, 0.0, 1.8);
  w.xyz += windAt(root, phase) * h * h * sway * 0.016;
  vec3 dp = root - uPlayer;
  float dl = length(dp);
  if (dl < 0.6) {
    vec3 away = dp - up * dot(dp, up);
    w.xyz += away / (length(away) + 1e-4) * (1.0 - smoothstep(0.15, 0.6, dl)) * 0.08 * min(h, 1.2);
  }
  vec3 headPos = root + up * 0.1;
  for (int i = 0; i < 8; i++) {
    vec4 q = uPush[i];
    if (q.w < 0.002) continue;
    vec3 d = headPos - q.xyz;
    d -= up * dot(d, up);
    float l = length(d);
    w.xyz += d / (l + 1e-4) * (1.0 - smoothstep(0.03, 0.18, l)) * q.w * 0.11 * min(h, 1.0) * step(0.0, aTone.z);
  }
  vWorld = w.xyz;
  vNormal = normalize(mat3(m) * normal);
  vec3 albedo = uPalette[int(aTone.x + 0.5)];
  // Fallen leaves choose their colour per instance.
  #ifdef USE_INSTANCING_COLOR
    if (aTone.z < 0.0) albedo = instanceColor.r > 1.5 ? uPalette[4] : mix(uPalette[10], uPalette[11], instanceColor.r);
    else albedo *= 0.92 + 0.16 * instanceColor.g;
  #endif
  albedo = mix(albedo, vec3(1.0), aTone.w);
  vSoft = aTone.x > 2.5 && aTone.x < 6.5 ? 1.0 : 0.0;
  vAlbedo = albedo * aTone.y;
  vHeight = aTone.z < 0.0 ? 1.0 : clamp(position.y / 0.11, 0.0, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
varying vec3 vWorld, vNormal, vAlbedo;
varying float vHeight, vSoft;
${LIGHT}
void main() {
  vec3 up = normalize(vWorld);
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  N = normalize(mix(N, up, 0.42));
  // Petals are thin and bright: light wraps right around them.
  N = normalize(mix(N, uSunDir, vSoft * 0.3));
  float shadow = sampleShadow(vWorld, 0.002);
  float ao = mix(0.62, 1.0, vHeight);
  vec3 col = toonShade(vAlbedo, N, vWorld, shadow, ao, 0.45);
  float trans = pow(max(dot(normalize(vWorld - cameraPosition), uSunDir), 0.0), 3.0) * shadow;
  col += vAlbedo * uSunGlow * trans * 0.4;
  col = mix(col, vAlbedo * mix(uShadow, uLight, 0.55 + 0.25 * dot(N, up) + 0.2 * shadow) * 1.04, vSoft * 0.62);
  col = applyHint(col, vWorld);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const plantMaterial = () =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: shared({ uPalette }), side: THREE.DoubleSide });

export const plantDepthMaterial = () =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', uniforms: shared({ uPalette }), side: THREE.DoubleSide, colorWrite: false });

export const plantPickMaterial = () =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }', uniforms: shared({ uPalette }), side: THREE.DoubleSide });
