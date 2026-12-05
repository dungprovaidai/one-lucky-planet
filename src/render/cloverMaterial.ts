import * as THREE from 'three';
import { LIGHT, NOISE, QUAT, WIND } from './glsl';
import { shared } from './uniforms';

export const uViewPos = { value: new THREE.Vector3() };

// One vertex shader for drawing, picking and shadows, so that what you click is
// exactly what you see, wind and parted leaves included.
const VERT = /* glsl */ `
attribute vec4 aLeaf, aMotion;
attribute vec3 aHead, iPos;
attribute vec4 iQuat, iData; // scale, height, colour, key
uniform vec3 uPlayer, uViewPos;
uniform vec4 uPush[8];
uniform float uCloverFar;
varying vec3 vWorld, vNormal;
varying vec4 vLeaf;
varying float vColour, vHeight, vGust, vKey, vLeafId, vSeed;
${WIND}
${QUAT}
void main() {
  float scale = iData.x, hs = iData.y;
  float phase = fract(iData.w * 0.61803398875);
  vec3 p = position;
  float isLeaf = aMotion.z;
  if (isLeaf > 0.5) p.y += (hs - 1.0) * aHead.y; else p.y *= hs;
  float gust = gustAt(iPos);
  if (isLeaf > 0.5) {
    float r = length(position.xz - aHead.xz);
    float f = sin(uWindTime * (2.4 + phase * 1.9) + aMotion.x * 2.1 + phase * 40.0);
    p.y += f * r * (0.035 + 0.2 * gust) * uWind * aMotion.y;
  }
  vHeight = clamp(p.y / (aHead.y * 1.05), 0.0, 1.2) * mix(0.82, 1.08, clamp(hs - 0.5, 0.0, 1.0));
  float fade = 1.0 - smoothstep(uCloverFar * 0.8, uCloverFar, distance(iPos, uViewPos));
  p *= scale * mix(0.35, 1.0, fade);
  vec3 up = normalize(iPos);
  vec3 wp = qrot(iQuat, p) + iPos;
  vNormal = qrot(iQuat, normal);

  float bend = clamp(dot(wp - iPos, up) / 0.12, 0.0, 1.5);
  bend *= bend;
  vec3 w = windAt(iPos, phase);
  wp += w * bend * 0.017;
  wp -= up * length(w) * bend * 0.0035;

  vec3 dp = iPos - uPlayer;
  float dl = length(dp);
  if (dl < 0.5) {
    vec3 away = dp - up * dot(dp, up);
    away /= length(away) + 1e-4;
    float k = 1.0 - smoothstep(0.12, 0.5, dl);
    wp += away * k * 0.05 * bend;
    wp -= up * k * 0.022 * bend;
  }

  vec3 headPos = iPos + up * (aHead.y * hs * scale);
  for (int i = 0; i < 8; i++) {
    vec4 q = uPush[i];
    if (q.w < 0.002) continue;
    vec3 d = headPos - q.xyz;
    d -= up * dot(d, up);
    float l = length(d);
    float k = (1.0 - smoothstep(0.03, 0.17, l)) * q.w;
    float b = clamp(bend, 0.0, 1.0);
    wp += (d / (l + 1e-4)) * k * 0.1 * b;
    wp -= up * k * 0.028 * b;
  }

  vWorld = wp;
  vLeaf = aLeaf;
  vColour = iData.z;
  vGust = gust;
  vKey = iData.w;
  // Derived here because large keys lose precision when interpolated.
  vSeed = fract(mod(iData.w, 977.0) * 0.61803398875);
  vLeafId = aMotion.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uCloverDeep, uCloverMid, uCloverFresh, uCloverTip, uCloverChevron, uCloverStem;
uniform float uDroplets, uHoverKey, uSelectKey;
varying vec3 vWorld, vNormal;
varying vec4 vLeaf;
varying float vColour, vHeight, vGust, vKey, vLeafId, vSeed;
${NOISE}
${LIGHT}
void main() {
  float x = vLeaf.x, y = vLeaf.y, e = vLeaf.z;
  float kind = floor(vLeaf.w + 0.5);
  vec3 base = mix(uCloverDeep, uCloverMid, smoothstep(0.02, 0.48, vColour));
  base = mix(base, uCloverFresh, smoothstep(0.48, 0.98, vColour));
  float seed = vSeed;
  vec3 albedo = base;
  vec3 drop = vec3(0.0);
  float dropMask = 0.0;

  if (kind == 1.0) {
    albedo = mix(base * 0.78, base, smoothstep(0.02, 0.55, y));
    albedo = mix(albedo, uCloverTip, smoothstep(0.42, 1.05, y) * 0.5);
    float aa = fwidth(y) + fwidth(x) + 1e-4;
    float midrib = (1.0 - smoothstep(0.012, 0.012 + aa * 1.4, abs(x))) * (1.0 - smoothstep(0.55, 0.82, y));
    float q = (y - abs(x) * 0.78) * 6.2;
    float vein = 1.0 - smoothstep(0.035, 0.035 + aa * 8.0, abs(fract(q) - 0.5) * 0.5);
    vein *= smoothstep(0.03, 0.12, abs(x)) * (1.0 - smoothstep(0.55, 0.9, e)) * step(0.16, y);
    vein *= 1.0 - smoothstep(0.03, 0.09, aa);
    float d = y - (0.36 + abs(x) * 0.7);
    float chevron = (1.0 - smoothstep(0.03, 0.095 + aa, abs(d))) * (1.0 - smoothstep(0.27, 0.45, abs(x)));
    // Markings melt away with distance, where they would only smear into spokes.
    float detail = 1.0 - smoothstep(0.07, 0.2, aa);
    albedo = mix(albedo, uCloverChevron, chevron * (0.28 + 0.52 * fract(seed * 7.31)) * detail);
    albedo = mix(albedo, uCloverChevron, (midrib * 0.46 + vein * 0.12) * detail);
    albedo = mix(albedo, uCloverTip * 1.04, smoothstep(0.89, 0.99, e) * 0.42 * detail);
    albedo *= 1.0 + sign(x) * 0.028;
  } else if (kind == 2.0) {
    albedo = mix(base, uCloverChevron, 0.18) * 0.86;
  } else if (kind == 3.0) {
    albedo = mix(base, uCloverTip, 0.55);
  } else if (kind == 4.0) {
    albedo = mix(base, uCloverStem, 0.55);
  } else {
    albedo = mix(uCloverDeep * 0.85, uCloverStem, smoothstep(0.0, 0.85, vHeight));
  }

  vec3 up = normalize(vWorld);
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  N = normalize(mix(N, up, 0.28));
  float ao = mix(0.6, 1.0, smoothstep(0.05, 0.95, vHeight));
  float shadow = sampleShadow(vWorld, 0.0016);
  // Up close, one thin leaf shading another is kept light and green; a grey
  // silhouette there reads as if the leaves were see-through.
  float close = 1.0 - smoothstep(0.7, 2.6, distance(vWorld, cameraPosition));
  shadow = mix(shadow, 1.0, close * 0.5);
  vec3 col = toonShade(albedo, N, vWorld, shadow, ao, 0.4);
  col = max(mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.0 + (1.0 - shadow) * 0.4), 0.0);

  vec3 viewRay = normalize(vWorld - cameraPosition);
  float trans = pow(max(dot(viewRay, uSunDir), 0.0), 3.0) * shadow;
  float leafy = kind >= 1.0 && kind <= 3.0 ? 1.0 : 0.0;
  col += albedo * uSunGlow * trans * 0.34 * leafy;
  col += uCloverTip * vGust * 0.085 * smoothstep(0.25, 1.0, y) * shadow * leafy;

  if (kind == 1.0 && uDroplets > 0.01) {
    for (int i = 0; i < 2; i++) {
      float h = hash11(seed * 91.7 + vLeafId * 13.1 + float(i) * 5.7);
      if (h > uDroplets * 0.62) continue;
      vec2 c = vec2((fract(h * 37.1) - 0.5) * 0.55, 0.38 + fract(h * 71.3) * 0.46);
      float r = 0.045 + fract(h * 13.7) * 0.055;
      vec2 o = (vec2(x, y) - c) / r;
      float dd = length(o);
      if (dd > 1.35) continue;
      float body = 1.0 - smoothstep(0.86, 1.0, dd);
      col *= 1.0 - (1.0 - smoothstep(0.9, 1.35, dd)) * (1.0 - body) * 0.2 * step(o.y, 0.1);
      col = mix(col, col * 1.12 + uSunGlow * 0.05 + vec3(0.03), body);
      col *= 1.0 - body * smoothstep(0.35, 0.95, dd) * 0.16;
      float spec = 1.0 - smoothstep(0.12, 0.34, length(o - vec2(-0.32, 0.34)));
      float crescent = (1.0 - smoothstep(0.1, 0.5, length(o - vec2(0.28, -0.42)))) * 0.35;
      col += (spec * 0.75 + crescent) * body * (0.45 + 0.55 * shadow) * mix(vec3(1.0), uSunGlow, 0.4);
    }
  }

  // Hovering or choosing a plant lifts it gently; every plant is treated alike.
  float hover = step(abs(vKey - uHoverKey), 0.5);
  float chosen = step(abs(vKey - uSelectKey), 0.5);
  float rimEdge = smoothstep(0.82, 1.0, e) * leafy;
  col += hover * (vec3(0.07, 0.07, 0.045) + vec3(0.22, 0.19, 0.1) * rimEdge);
  col += chosen * (vec3(0.05, 0.05, 0.03) + vec3(0.42, 0.36, 0.18) * rimEdge * (0.8 + 0.2 * sin(uTime * 3.0)));

  col = applyHint(col, vWorld);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

const PICK_FRAG = /* glsl */ `
varying float vKey;
void main() {
  float k = floor(vKey + 0.5);
  gl_FragColor = vec4(mod(k, 256.0) / 255.0, mod(floor(k / 256.0), 256.0) / 255.0, floor(k / 65536.0) / 255.0, 1.0);
}
`;

const uniforms = () => shared({ uViewPos });

export const cloverMaterial = () =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: uniforms(), side: THREE.DoubleSide });

export const cloverPickMaterial = () =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: PICK_FRAG, uniforms: uniforms(), side: THREE.DoubleSide });

export const cloverDepthMaterial = () =>
  new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    uniforms: uniforms(),
    side: THREE.DoubleSide,
    colorWrite: false,
  });
