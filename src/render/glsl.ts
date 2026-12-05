// Shared shader chunks: noise, cel lighting, soft shadows, fog, wind and hints.

export const NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; return fract(p * (p + p)); }
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
`;

export const LIGHT = /* glsl */ `
uniform vec3 uSunDir, uLight, uShadow, uShadowLift, uAmbSky, uAmbGround, uRim, uSunGlow;
uniform vec3 uFogColor, uFog;
uniform vec2 uTerminator;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel, uShadowOn, uTime;
uniform vec3 uHintCenter;
uniform float uHintAngle, uHintAmt;

float sampleShadow(vec3 wp, float bias) {
  if (uShadowOn < 0.5) return 1.0;
  vec4 sc = uShadowMatrix * vec4(wp, 1.0);
  vec3 p = sc.xyz / sc.w;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  float z = p.z - bias;
  float r = uShadowTexel * 2.8;
  float s = step(z, texture2D(uShadowMap, p.xy).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2( 0.95,  0.31) * r).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2(-0.95, -0.31) * r).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2(-0.31,  0.95) * r).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2( 0.31, -0.95) * r).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2( 0.42,  0.40) * r).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2(-0.42, -0.40) * r).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2(-0.40,  0.42) * r).r);
  s += step(z, texture2D(uShadowMap, p.xy + vec2( 0.40, -0.42) * r).r);
  s = smoothstep(0.08, 0.92, s / 9.0);
  float edge = max(abs(p.x - 0.5), abs(p.y - 0.5)) * 2.0;
  return mix(s, 1.0, smoothstep(0.82, 1.0, edge));
}

// Two soft cel steps. Shadows are tinted lavender-blue rather than darkened to black.
vec3 toonShade(vec3 albedo, vec3 N, vec3 wp, float shadow, float ao, float rimAmt) {
  vec3 up = normalize(wp);
  vec3 V = normalize(cameraPosition - wp);
  float ndl = dot(N, uSunDir);
  float k = smoothstep(-0.2, 0.04, ndl) * 0.6 + smoothstep(0.36, 0.6, ndl) * 0.4;
  float day = smoothstep(uTerminator.x, uTerminator.y, dot(up, uSunDir));
  k *= shadow * day;
  vec3 col = mix(albedo * uShadow + uShadowLift, albedo * uLight, k);
  float hemi = dot(N, up) * 0.5 + 0.5;
  col += mix(uAmbGround, uAmbSky, hemi) * (0.25 + 0.75 * albedo) * 0.55;
  float fres = 1.0 - clamp(abs(dot(N, V)), 0.0, 1.0);
  fres = fres * fres * fres;
  float back = clamp(dot(-V, uSunDir) * 0.65 + 0.5, 0.0, 1.0);
  col += uRim * fres * back * rimAmt * (0.3 + 0.7 * shadow) * day;
  return col * ao;
}

vec3 applyFog(vec3 col, vec3 wp) {
  vec3 d = wp - cameraPosition;
  float dist = length(d);
  float f = smoothstep(uFog.x, uFog.y, dist) * uFog.z;
  float s = max(dot(d / dist, uSunDir), 0.0);
  vec3 fc = uFogColor + uSunGlow * pow(s, 5.0) * 0.28;
  return mix(col, fc, f);
}

vec3 applyHint(vec3 col, vec3 wp) {
  if (uHintAmt <= 0.001) return col;
  float ang = acos(clamp(dot(normalize(wp), uHintCenter), -1.0, 1.0));
  float edge = (ang - uHintAngle) * 20.0; // metres from the rim
  float inside = 1.0 - smoothstep(-0.25, 0.15, edge);
  float ring = exp(-edge * edge * 7.0);
  float breathe = 0.8 + 0.2 * sin(uTime * 1.3);
  col = mix(col, col * 0.86 + vec3(1.0, 0.86, 0.5) * 0.26, inside * uHintAmt * 0.6);
  col += vec3(1.0, 0.88, 0.58) * ring * 0.42 * breathe * uHintAmt;
  return col;
}
`;

export const WIND = /* glsl */ `
uniform vec3 uWindDir;
uniform float uWind, uWindTime;
// Slow travelling gusts with a little individual flutter.
float gustAt(vec3 base) {
  float travel = dot(base, uWindDir);
  float cross_ = dot(base, uWindDir.zxy);
  float g = 0.5 + 0.5 * sin(travel * 0.62 - uWindTime * 1.05 + sin(cross_ * 0.45 + uWindTime * 0.23) * 2.2);
  float h = 0.5 + 0.5 * sin(travel * 0.23 - uWindTime * 0.37 + cross_ * 0.31);
  return g * g * (0.45 + 0.55 * h);
}
vec3 windAt(vec3 base, float phase) {
  vec3 up = normalize(base);
  vec3 dir = uWindDir - up * dot(uWindDir, up);
  float g = gustAt(base);
  float flick = sin(uWindTime * 2.2 + dot(base, uWindDir) * 2.1 + phase * 6.283);
  float side = sin(uWindTime * 1.5 + phase * 17.0);
  return (dir * (0.22 + 1.15 * g + 0.2 * flick * (0.3 + g)) + cross(up, dir) * side * 0.14) * uWind;
}
`;

export const QUAT = /* glsl */ `
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
`;
