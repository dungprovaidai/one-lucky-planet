import * as THREE from 'three';
import { LIGHT, NOISE, WIND } from './glsl';
import { shared } from './uniforms';

const TRUNK_VERT = /* glsl */ `
attribute vec2 aBark;
varying vec3 vWorld, vNormal, vLocal;
varying vec2 vBark;
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(position, 1.0);
  vWorld = w.xyz;
  vLocal = position;
  vBark = aBark;
  vNormal = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const TRUNK_FRAG = /* glsl */ `
uniform vec3 uTrunkA, uTrunkB, uMoss, uMossLight;
varying vec3 vWorld, vNormal, vLocal;
varying vec2 vBark;
${NOISE}
${LIGHT}
void main() {
  vec3 N = normalize(vNormal);
  vec3 p = vLocal * vec3(9.0, 2.2, 9.0);
  float streak = vnoise(p);
  float fine = vnoise(vLocal * vec3(26.0, 7.0, 26.0));
  vec3 albedo = mix(uTrunkB, uTrunkA, smoothstep(0.3, 0.7, streak * 0.75 + vBark.x * 0.3 + 0.1));
  albedo *= 1.0 - (1.0 - smoothstep(0.03, 0.09, abs(streak - 0.5))) * 0.22;
  albedo *= 0.93 + 0.14 * fine;
  float moss = smoothstep(0.78, 0.86, vnoise(vLocal * 7.0) * 0.7 + (0.5 - vLocal.y) * 0.38 + vnoise(vLocal * 23.0) * 0.34);
  albedo = mix(albedo, mix(uMoss, uMossLight, fine), moss * 0.9);
  float ao = mix(0.62, 1.0, smoothstep(-0.05, 0.6, vLocal.y)) * mix(1.0, 0.78, smoothstep(0.6, 1.0, vBark.y));
  float shadow = sampleShadow(vWorld, 0.004);
  vec3 col = toonShade(albedo, N, vWorld, shadow, ao, 1.1);
  col = applyHint(col, vWorld);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const CANOPY_VERT = /* glsl */ `
attribute vec4 aCard;
attribute vec3 aCenter;
varying vec3 vWorld, vNormal;
varying vec4 vCard;
varying float vPuff;
${WIND}
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(position, 1.0);
  vec3 centre = (m * vec4(aCenter, 1.0)).xyz;
  vec3 sway = windAt(centre * 0.45, aCard.z * 0.2);
  w.xyz += sway * 0.055 * clamp(position.y * 0.45, 0.0, 1.5);
  float f = sin(uWindTime * (2.1 + aCard.z * 1.7) + aCard.z * 40.0);
  w.xyz += normalize(mat3(m) * normal) * f * 0.018 * (aCard.x + aCard.y) * (0.4 + gustAt(centre)) * uWind;
  vWorld = w.xyz;
  vCard = aCard;
  vec3 fromPuff = position - aCenter;
  vPuff = fromPuff.y / (length(fromPuff) + 0.25);
  vNormal = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// A little rosette of rounded, lobed leaves inside each card.
const LEAF_SHAPE = /* glsl */ `
float leafSpray(vec2 uv, float seed, out float vein, out float which) {
  vein = 0.0; which = 0.0;
  float inside = 0.0;
  for (int i = 0; i < 5; i++) {
    float a = float(i) * 1.2566 + seed * 6.283;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 p = uv - dir * 0.47;
    vec2 q = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x)));
    float ang = atan(q.y, q.x);
    float lobe = 1.0 + 0.09 * cos(ang * 7.0);
    float d = length(q / vec2(0.5, 0.36)) / lobe;
    if (d < 1.0) {
      inside = 1.0;
      which = fract(float(i) * 0.37 + seed);
      vein = (1.0 - smoothstep(0.018, 0.05, abs(q.y))) * (1.0 - smoothstep(0.2, 0.4, q.x));
    }
  }
  if (length(uv) < 0.34) inside = 1.0;
  return inside;
}
`;

const CANOPY_FRAG = /* glsl */ `
uniform vec3 uFoliageA, uFoliageB, uFoliageDeep;
varying vec3 vWorld, vNormal;
varying vec4 vCard;
varying float vPuff;
${LIGHT}
${LEAF_SHAPE}
void main() {
  float vein, which;
  if (leafSpray(vCard.xy, vCard.z, vein, which) < 0.5) discard;
  vec3 up = normalize(vWorld);
  vec3 N = normalize(vNormal);
  float ndl = dot(N, uSunDir);
  float shadow = sampleShadow(vWorld + uSunDir * 0.22, 0.006);
  float day = smoothstep(uTerminator.x, uTerminator.y, dot(up, uSunDir));
  float tone = (vCard.z - 0.5) * 0.28 + (which - 0.5) * 0.14;
  float sky = dot(N, up);
  float k1 = smoothstep(-0.34, 0.02, ndl + tone + (vCard.w - 0.5) * 0.7 + sky * 0.28);
  float k2 = smoothstep(0.26, 0.5, ndl + tone * 1.2 + (vCard.w - 0.55) * 0.35) * (0.25 + 0.75 * shadow) * day;
  // Every clump is darker underneath, so the crown reads as many soft masses.
  float clump = smoothstep(-0.25, 0.55, vPuff + tone * 1.4);
  vec3 shaded = mix(uFoliageDeep * 0.84, mix(uFoliageDeep, uFoliageB, 0.5), clump);
  vec3 col = mix(shaded, mix(uFoliageB * 0.8, uFoliageB * 1.08, clump), k1);
  col = mix(col, uFoliageA, k2 * (0.55 + 0.45 * clump));
  col *= mix(uShadow + vec3(0.3), uLight, clamp(k1 * 0.4 + k2 * 0.75, 0.0, 1.0));
  col += uShadowLift * 0.6 + uAmbSky * 0.1 * (sky * 0.5 + 0.5);
  col = mix(col, uFoliageA * uLight, vein * 0.16 * k1);
  col *= 0.97 + 0.06 * which;
  vec3 V = normalize(cameraPosition - vWorld);
  float trans = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  col += uFoliageA * uSunGlow * trans * 0.38 * (0.4 + 0.6 * vCard.w);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  col += uRim * fres * clamp(dot(-V, uSunDir) * 0.7 + 0.4, 0.0, 1.0) * 0.4;
  col = applyHint(col, vWorld);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const CANOPY_DEPTH_FRAG = /* glsl */ `
varying vec3 vWorld, vNormal;
varying vec4 vCard;
${LEAF_SHAPE}
void main() {
  float vein, which;
  if (leafSpray(vCard.xy, vCard.z, vein, which) < 0.5) discard;
  gl_FragColor = vec4(1.0);
}
`;

const CANOPY_PICK_FRAG = CANOPY_DEPTH_FRAG.replace('gl_FragColor = vec4(1.0);', 'gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);');

export function trunkMaterial(colours: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({ vertexShader: TRUNK_VERT, fragmentShader: TRUNK_FRAG, uniforms: shared(colours) });
}

export function canopyMaterial(colours: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({ vertexShader: CANOPY_VERT, fragmentShader: CANOPY_FRAG, uniforms: shared(colours), side: THREE.DoubleSide });
}

export function canopyDepthMaterial() {
  return new THREE.ShaderMaterial({ vertexShader: CANOPY_VERT, fragmentShader: CANOPY_DEPTH_FRAG, uniforms: shared(), side: THREE.DoubleSide, colorWrite: false });
}

export function canopyPickMaterial() {
  return new THREE.ShaderMaterial({ vertexShader: CANOPY_VERT, fragmentShader: CANOPY_PICK_FRAG, uniforms: shared(), side: THREE.DoubleSide });
}
