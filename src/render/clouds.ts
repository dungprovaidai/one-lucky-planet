// Big fluffy cumulus, painted procedurally: each cloud is a card carrying a
// normal map built from overlapping soft spheres, lit live in cel steps.
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { makeNoise } from '../core/noise';
import type { Theme } from '../world/themes';
import { SKY_GRADIENT } from './sky';
import { shared } from './uniforms';

const W = 512, H = 288;

function paintCloud(variant: number): THREE.DataTexture {
  const rng = new Rng(9100 + variant * 31);
  const noise = makeNoise(77 + variant);
  const aspect = W / H;
  const circles: [number, number, number][] = [];
  const baseY = 0.25;
  const cx = aspect / 2;
  const span = aspect * 0.36;
  const lean = rng.range(-0.18, 0.18);
  for (let i = 0; i < 9; i++) {
    const t = i / 8 - 0.5;
    const r = rng.range(0.095, 0.15) * (1.15 - Math.abs(t));
    circles.push([cx + t * 2 * span + rng.range(-0.05, 0.05), baseY + r * 0.45, r]);
  }
  const towers = 3 + (variant % 3);
  for (let i = 0; i < towers; i++) {
    const x = cx + lean + rng.range(-span * 0.6, span * 0.6);
    const near = 1 - Math.abs(x - cx - lean) / span;
    const r = rng.range(0.13, 0.19) * (0.65 + near * 0.6);
    const y = baseY + 0.1 + near * rng.range(0.1, 0.27);
    circles.push([x, y, r]);
  }
  const big = circles.slice();
  for (let i = 0; i < 34; i++) {
    const [x, y, r] = big[rng.int(big.length)];
    const a = rng.range(0.15, Math.PI - 0.15);
    const rr = r * rng.range(0.28, 0.52);
    circles.push([x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82, rr]);
  }

  const height = new Float32Array(W * H);
  const alpha = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / H, v = (j + 0.5) / H;
      const du = noise(u * 11, v * 11, 1) * 0.016 + noise(u * 29, v * 29, 2) * 0.007;
      const dv = noise(u * 11, v * 11, 3) * 0.016 + noise(u * 29, v * 29, 4) * 0.007;
      const x = u + du, y = v + dv;
      let h = 0, cover = -1;
      for (const [px, py, r] of circles) {
        const dx = x - px, dy = y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 > (r + 0.05) * (r + 0.05)) continue;
        const d = Math.sqrt(d2);
        if (r - d > cover) cover = r - d;
        if (d < r) {
          // Soft maximum keeps each lobe readable without hard creases.
          const z = Math.sqrt(r * r - d2) + (py - baseY) * 0.12;
          const k = 0.022;
          const m = Math.max(h, z);
          h = m + k * Math.log(1 + Math.exp(-Math.abs(h - z) / k)) * 0.6;
        }
      }
      const flat = THREE.MathUtils.smoothstep(y + noise(u * 5, v * 5, 9) * 0.025, baseY - 0.05, baseY + 0.07);
      alpha[j * W + i] = THREE.MathUtils.smoothstep(cover, -0.004, 0.02) * flat;
      height[j * W + i] = h;
    }
  }
  const data = new Uint8Array(W * H * 4);
  const at = (i: number, j: number) => height[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const k = 3;
      let nx = -(at(i + k, j) - at(i - k, j)) * H / (2 * k);
      let ny = -(at(i, j + k) - at(i, j - k)) * H / (2 * k);
      let nz = 1.35;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const o = (j * W + i) * 4;
      const v = (j + 0.5) / H;
      data[o] = Math.round((nx * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(THREE.MathUtils.smoothstep(v + noise(i / 60, j / 60, 5) * 0.05, baseY - 0.02, baseY + 0.33) * 255);
      data[o + 3] = Math.round(alpha[j * W + i] * 255);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export const cloudUniforms = {
  uCloudLit: { value: new THREE.Color() },
  uCloudMid: { value: new THREE.Color() },
  uCloudShade: { value: new THREE.Color() },
};

interface Cloud {
  mesh: THREE.Mesh;
  azimuth: number;
  elevation: number; // relative to the geometric horizontal
  distance: number;
  drift: number;
}

export class Clouds {
  readonly group = new THREE.Group();
  private textures: THREE.DataTexture[] = [];
  private clouds: Cloud[] = [];
  private geo = new THREE.PlaneGeometry(1, H / W);

  constructor() {
    for (let i = 0; i < 6; i++) this.textures.push(paintCloud(i));
  }

  setTheme(theme: Theme, seed: number, density = 1) {
    for (const c of this.clouds) {
      this.group.remove(c.mesh);
      (c.mesh.material as THREE.Material).dispose();
    }
    this.clouds = [];
    cloudUniforms.uCloudLit.value.set(theme.cloud.lit);
    cloudUniforms.uCloudMid.value.set(theme.cloud.mid);
    cloudUniforms.uCloudShade.value.set(theme.cloud.shade);
    const rng = new Rng(seed ^ 0x5eed);
    const add = (azimuth: number, elevation: number, width: number, distance: number, opacity: number) => {
      const material = new THREE.ShaderMaterial({
        uniforms: shared({
          ...cloudUniforms,
          uMap: { value: this.textures[rng.int(this.textures.length)] },
          uOpacity: { value: opacity },
          uFlip: { value: rng.chance(0.5) ? 1 : 0 },
          uHaze: { value: THREE.MathUtils.clamp(0.2 - Math.abs(elevation + 0.2) * 0.8, 0.02, 0.2) + (distance - 130) * 0.0006 },
        }),
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float uFlip;
          varying vec2 vUv;
          varying vec3 vDir, vRight, vUpAxis, vBack;
          void main() {
            vUv = uv;
            if (uFlip > 0.5) vUv.x = 1.0 - vUv.x;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vRight = normalize(modelMatrix[0].xyz) * (uFlip > 0.5 ? -1.0 : 1.0);
            vUpAxis = normalize(modelMatrix[1].xyz);
            vBack = normalize(modelMatrix[2].xyz);
            vDir = w.xyz - cameraPosition;
            gl_Position = projectionMatrix * viewMatrix * w;
            gl_Position.z = gl_Position.w * 0.99999;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          uniform vec3 uCloudLit, uCloudMid, uCloudShade;
          uniform float uOpacity, uHaze;
          varying vec2 vUv;
          varying vec3 vDir, vRight, vUpAxis, vBack;
          ${SKY_GRADIENT}
          void main() {
            vec4 t = texture2D(uMap, vUv);
            if (t.a < 0.004) discard;
            vec2 n = t.rg * 2.0 - 1.0;
            float nz = sqrt(max(0.0, 1.0 - dot(n, n)));
            vec3 N = normalize(vec3(n, nz));
            // Light in the card's own frame, tipped upward so tops always read.
            vec3 L = normalize(vec3(dot(uSunDir, vRight), dot(uSunDir, vUpAxis) + 0.55, dot(uSunDir, vBack) * 0.6 + 0.4));
            float ndl = dot(N, L);
            vec3 col = mix(uCloudShade, uCloudMid, smoothstep(0.1, 0.5, ndl));
            col = mix(col, uCloudLit, smoothstep(0.62, 0.9, ndl));
            col = mix(mix(uCloudShade, uCloudMid, 0.18), col, 0.22 + 0.78 * t.b);
            vec3 dir = normalize(vDir);
            float s = max(dot(dir, uSunDir), 0.0);
            col += uSunGlow * pow(s, 4.0) * (1.0 - smoothstep(0.2, 1.0, t.a)) * 0.55;
            col += uSunGlow * smoothstep(0.45, 0.9, 1.0 - nz) * clamp(dot(vec3(n, 0.0), normalize(L + vec3(1e-4))), 0.0, 1.0) * 0.2;
            col = mix(col, skyGradient(dir), uHaze);
            gl_FragColor = vec4(col, t.a * uOpacity);
          }
        `,
      });
      const mesh = new THREE.Mesh(this.geo, material);
      mesh.scale.set(width, width, 1);
      mesh.frustumCulled = false;
      mesh.renderOrder = 30 + Math.round((260 - distance) / 4);
      this.group.add(mesh);
      this.clouds.push({ mesh, azimuth, elevation, distance, drift: rng.range(0.0016, 0.0042) });
    };

    const s = theme.cloud.scale;
    const n = Math.max(8, Math.round(theme.cloud.count * density));
    const low = Math.round(n * 0.5);
    // A ring of great cumulus standing on the horizon...
    for (let i = 0; i < low; i++) {
      const az = (i / low) * Math.PI * 2 + rng.range(-0.18, 0.18);
      const tall = i % 3 === 0;
      add(az, rng.range(-0.2, -0.06) + (tall ? 0.08 : 0), rng.range(tall ? 120 : 82, tall ? 165 : 120) * s, rng.range(178, 225), 1);
    }
    // ...a few towering ones to anchor the view...
    for (let i = 0; i < 4; i++) add(i * 1.62 + rng.range(-0.3, 0.3), rng.range(-0.04, 0.05), rng.range(135, 175) * s, rng.range(215, 240), 1);
    // ...smaller companions higher up...
    for (let i = 0; i < Math.round(n * 0.3); i++) add(rng.range(0, 6.28), rng.range(0.1, 0.5), rng.range(36, 72) * s, rng.range(160, 230), 0.94);
    // ...and a few below, since the planet floats.
    for (let i = 0; i < Math.round(n * 0.2); i++) add(rng.range(0, 6.28), rng.range(-1.0, -0.45), rng.range(60, 110) * s, rng.range(150, 200), 0.92);
    for (let i = 0; i < theme.cloud.sea; i++) add(rng.range(0, 6.28), rng.range(-0.72, -0.34), rng.range(80, 130), rng.range(115, 150), 0.97);
  }

  /** The cloudscape lives in the viewer's sky frame. */
  update(time: number, centre: THREE.Vector3, frame: THREE.Quaternion, up: THREE.Vector3) {
    const dir = new THREE.Vector3(), right = new THREE.Vector3(), top = new THREE.Vector3(), back = new THREE.Vector3();
    const m = new THREE.Matrix4();
    for (const c of this.clouds) {
      const az = c.azimuth + time * c.drift;
      const ce = Math.cos(c.elevation);
      dir.set(Math.cos(az) * ce, Math.sin(c.elevation), Math.sin(az) * ce).applyQuaternion(frame);
      c.mesh.position.copy(centre).addScaledVector(dir, c.distance);
      back.copy(dir).negate();
      right.crossVectors(up, back);
      if (right.lengthSq() < 1e-4) right.set(1, 0, 0).applyQuaternion(frame);
      right.normalize();
      top.crossVectors(back, right);
      m.makeBasis(right, top, back);
      c.mesh.quaternion.setFromRotationMatrix(m);
    }
  }
}
