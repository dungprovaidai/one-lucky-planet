// The terrain shell. Its shader paints a carpet of tiny trefoils that fills the
// gaps between real plants up close and stands in for them far away.
import * as THREE from 'three';
import { LIGHT, NOISE } from '../render/glsl';
import { shared } from '../render/uniforms';
import { faceDir } from '../world/clovers';
import { distM } from '../world/layout';
import type { V3 } from '../core/vec';
import type { World } from '../world/world';

const VERT = /* glsl */ `
attribute vec3 aPaint; // tint, shade, stony
varying vec3 vWorld, vNormal, vPaint;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normal;
  vPaint = aPaint;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uGroundA, uGroundB, uGroundC, uCloverDeep, uCloverMid, uCloverFresh, uCloverTip, uCloverChevron;
uniform vec3 uRockA, uRockB, uMoss, uMossLight, uViewPos;
uniform float uCloverFar;
varying vec3 vWorld, vNormal, vPaint;
${NOISE}
${LIGHT}
void main() {
  vec3 up = normalize(vWorld);
  float big = vnoise(vWorld * 0.55);
  float fine = vnoise(vWorld * 4.0);
  float tint = clamp(vPaint.x + (big - 0.5) * 0.5, 0.0, 1.0);
  vec3 soil = mix(uGroundA, uGroundB, smoothstep(0.1, 0.55, tint));
  soil = mix(soil, uGroundC, smoothstep(0.55, 0.95, tint));

  float dist = distance(vWorld, uViewPos);
  float farness = smoothstep(uCloverFar * 0.45, uCloverFar * 0.95, dist);
  float px = length(fwidth(vWorld));

  // Painted trefoils.
  vec3 leaf = vec3(0.0);
  float cover = 0.0;
  float top = -1.0;
  const float S = 8.5;
  vec3 g = vWorld * S - 0.5;
  vec3 cell = floor(g);
  vec3 t1 = normalize(cross(up, vec3(0.31, 0.27, 0.91)) + vec3(1e-5, 2e-5, 0.0));
  vec3 t2 = cross(up, t1);
  if (px * S < 0.9) {
    for (int k = 0; k < 2; k++) for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      vec3 id = cell + vec3(i, j, k);
      float h = hash13(id);
      vec3 c = id + 0.5 + (vec3(h, fract(h * 17.3), fract(h * 41.7)) - 0.5) * 0.7;
      vec3 d = vWorld * S - c;
      float dn = dot(d, up);
      if (abs(dn) > 0.75) continue;
      float x = dot(d, t1), y = dot(d, t2);
      float a = atan(y, x) + h * 20.0;
      float rr = (0.55 + fract(h * 5.1) * 0.22) * (0.62 + 0.38 * pow(abs(cos(a * 1.5)), 0.45));
      float r = length(vec2(x, y));
      if (r < rr && fract(h * 71.7) > top) {
        top = fract(h * 71.7);
        float q = r / rr;
        vec3 col = mix(uCloverDeep, uCloverMid, smoothstep(0.15, 0.6, fract(h * 3.3) * 0.6 + tint * 0.55));
        col = mix(col, uCloverFresh, smoothstep(0.55, 1.0, tint + fract(h * 9.7) * 0.35 - 0.15));
        col = mix(col, uCloverTip, smoothstep(0.55, 1.0, q) * 0.3);
        col = mix(col, uCloverChevron, (1.0 - smoothstep(0.1, 0.3, abs(q - 0.46))) * 0.07);
        col *= 1.0 - (1.0 - smoothstep(0.0, 0.07, abs(sin(a * 1.5 + 1.5708)) * r * 2.0)) * 0.12;
        leaf = col;
        cover = 1.0 - smoothstep(rr - px * S, rr, r) * 0.5;
      }
    }
  }
  float detail = 1.0 - smoothstep(0.45, 0.9, px * S);
  vec3 average = mix(mix(uCloverDeep, uCloverMid, 0.7), uCloverFresh, smoothstep(0.4, 0.9, tint));
  average = mix(average, soil, 0.18) * (0.92 + 0.16 * fine);
  vec3 near = mix(soil * (0.9 + 0.2 * fine), leaf * mix(0.8, 1.0, farness), cover);
  vec3 albedo = mix(average, near, detail);

  // At arm's length the ground reads as dim understorey: soil, specks and sprigs.
  float close = 1.0 - smoothstep(1.0, 3.4, distance(vWorld, cameraPosition));
  if (close > 0.0) {
    float grain = vnoise(vWorld * 90.0);
    float crumb = vnoise(vWorld * 38.0 + 3.0);
    vec3 under = mix(uGroundA * 0.7, uGroundB * 0.86, smoothstep(0.35, 0.7, crumb));
    under = mix(under, uCloverFresh * 0.8, smoothstep(0.7, 0.76, grain) * 0.8);
    under = mix(under, vec3(0.34, 0.26, 0.2), smoothstep(0.62, 0.8, vnoise(vWorld * 17.0)) * 0.45);
    albedo = mix(albedo, mix(under, albedo * 0.8, cover * 0.35), close * 0.85);
  }

  float shadeAmt = vPaint.y;
  albedo *= 1.0 - shadeAmt * 0.34;

  // Stony ground: broad flat slabs with moss in the seams.
  float stony = vPaint.z;
  if (stony > 0.01) {
    float n = vnoise(vWorld * 0.9) * 0.7 + vnoise(vWorld * 2.7) * 0.3;
    float slab = smoothstep(0.47, 0.5, n + (stony - 0.75) * 0.35);
    float seam = 1.0 - smoothstep(0.0, 0.07, abs(n + (stony - 0.75) * 0.35 - 0.5));
    vec3 stone = mix(uRockB, uRockA, vnoise(vWorld * 1.7));
    stone = mix(stone, mix(uMoss, uMossLight, fine), smoothstep(0.56, 0.72, vnoise(vWorld * 1.4 + 5.0)));
    stone = mix(stone, uMossLight, seam * 0.6);
    albedo = mix(albedo, stone, slab * (1.0 - farness * 0.2) * 0.92);
  }

  vec3 N = normalize(vNormal);
  float bump = vnoise(vWorld * 2.2);
  N = normalize(N + (vec3(bump, vnoise(vWorld * 2.2 + 9.0), vnoise(vWorld * 2.2 + 4.0)) - 0.5) * 0.32);
  float shadow = sampleShadow(vWorld, 0.0012);
  float ao = mix(0.94, 1.0, farness);
  float nearEye = 1.0 - smoothstep(0.7, 2.6, distance(vWorld, cameraPosition));
  shadow = mix(shadow, 1.0, nearEye * 0.35);
  vec3 col = toonShade(albedo, N, vWorld, shadow, ao, 0.25 + farness * 0.35);
  col = max(mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, 1.0 + (1.0 - shadow) * 0.3), 0.0);
  col = applyHint(col, vWorld);
  col = applyFog(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}
`;

export const uRockColours = {
  uRockA: { value: new THREE.Color() },
  uRockB: { value: new THREE.Color() },
  uMoss: { value: new THREE.Color() },
  uMossLight: { value: new THREE.Color() },
};

export function buildGround(world: World, viewPos: { value: THREE.Vector3 }): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: shared({ ...uRockColours, uViewPos: viewPos }),
  });
  const { terrain, layout } = world;
  const PATCHES = 4, QUADS = 28;
  for (let face = 0; face < 6; face++) {
    for (let pj = 0; pj < PATCHES; pj++) {
      for (let pi = 0; pi < PATCHES; pi++) {
        const pos: number[] = [], nor: number[] = [], paint: number[] = [], idx: number[] = [];
        for (let j = 0; j <= QUADS; j++) {
          for (let i = 0; i <= QUADS; i++) {
            const a = ((pi + i / QUADS) / PATCHES) * 2 - 1;
            const b = ((pj + j / QUADS) / PATCHES) * 2 - 1;
            const d: V3 = faceDir(face, a, b);
            const p = terrain.point(d);
            const n = terrain.normal(d);
            pos.push(p[0], p[1], p[2]);
            nor.push(n[0], n[1], n[2]);
            const patch = layout.patch(d[0] * 6 + 7, d[1] * 6, d[2] * 6);
            const tint = 0.52 + patch * 0.5 + layout.patch(d[0] * 14, d[1] * 14 + 3, d[2] * 14) * 0.2 + terrain.height(d) * 0.1;
            let shade = 0;
            for (const t of layout.trees) {
              const m = distM(t.dir, d);
              if (m < t.canopy) shade = Math.max(shade, (1 - m / t.canopy) * 0.55);
              if (m < t.trunk * 3) shade = Math.max(shade, (1 - m / (t.trunk * 3)) * 0.95);
            }
            for (const r of layout.rocks) {
              const m = distM(r.dir, d);
              if (m < r.size * 1.5) shade = Math.max(shade, (1 - m / (r.size * 1.5)) * 0.85);
            }
            const s = distM(layout.stony, d);
            const stony = Math.max(0, Math.min(1, (14 - s) / 6));
            paint.push(tint, shade, stony);
          }
        }
        for (let j = 0; j < QUADS; j++) {
          for (let i = 0; i < QUADS; i++) {
            const a = j * (QUADS + 1) + i, b = a + 1, c = a + QUADS + 1, e = c + 1;
            idx.push(a, b, e, a, e, c);
          }
        }
        // Make sure the shell faces outward whatever the face orientation.
        const v = (k: number) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
        const outward = v(idx[1]).sub(v(idx[0])).cross(v(idx[2]).sub(v(idx[0]))).dot(v(idx[0]));
        if (outward < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 3));
        g.setIndex(idx);
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, material);
        mesh.renderOrder = 5;
        group.add(mesh);
      }
    }
  }
  return group;
}
