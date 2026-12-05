// The clover carpet. The surface is split into cube-sphere chunks; every chunk is
// generated from its own random stream, so it is identical however and whenever it
// is asked for. Graphics settings never touch this file's output.
import { hashInts, Rng } from '../core/rng';
import { chord, cross, norm, tangentBasis, V3 } from '../core/vec';
import type { Layout } from './layout';
import { PLANET_R, Terrain } from './terrain';

export const FACE_N = 16;
export const CHUNK_COUNT = 6 * FACE_N * FACE_N;
export const CLOVER_DENSITY = 78; // per square metre
export const STRIDE = 11; // x y z  qx qy qz qw  scale height colour variant
export const THREE_VARIANTS = 3;
export const LUCKY_VARIANT = 3;
/** Base head height in metres of the clover geometry. */
export const CLOVER_HEAD = 0.095;

const FACES: [V3, V3, V3][] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

// A cubic stand-in for tan(a·π/4): evens out cell sizes without trigonometry.
const warp = (a: number) => a * (0.7854 + 0.2146 * a * a);
const unwarp = (w: number) => {
  let a = w;
  for (let i = 0; i < 8; i++) a -= (warp(a) - w) / (0.7854 + 0.6438 * a * a);
  return a;
};

export function faceDir(face: number, a: number, b: number): V3 {
  const [n, u, v] = FACES[face];
  const x = warp(a), y = warp(b);
  return norm([n[0] + u[0] * x + v[0] * y, n[1] + u[1] * x + v[1] * y, n[2] + u[2] * x + v[2] * y]);
}

export function chunkOfDir(d: V3): number {
  const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]);
  const face = ax >= ay && ax >= az ? (d[0] > 0 ? 0 : 1) : ay >= az ? (d[1] > 0 ? 2 : 3) : d[2] > 0 ? 4 : 5;
  const [n, u, v] = FACES[face];
  const k = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
  const a = unwarp((d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / k);
  const b = unwarp((d[0] * v[0] + d[1] * v[1] + d[2] * v[2]) / k);
  const i = Math.min(FACE_N - 1, Math.max(0, Math.floor(((a + 1) / 2) * FACE_N)));
  const j = Math.min(FACE_N - 1, Math.max(0, Math.floor(((b + 1) / 2) * FACE_N)));
  return face * FACE_N * FACE_N + j * FACE_N + i;
}

export function chunkCenter(chunk: number): V3 {
  const face = Math.floor(chunk / (FACE_N * FACE_N));
  const rest = chunk % (FACE_N * FACE_N);
  const i = rest % FACE_N, j = Math.floor(rest / FACE_N);
  return faceDir(face, ((i + 0.5) / FACE_N) * 2 - 1, ((j + 0.5) / FACE_N) * 2 - 1);
}

export const cloverKey = (chunk: number, index: number) => chunk * 1024 + index + 1;
export const keyChunk = (key: number) => Math.floor((key - 1) / 1024);
export const keyIndex = (key: number) => (key - 1) % 1024;

export interface Lucky { chunk: number; index: number; key: number; dir: V3; pos: V3 }

export interface ChunkData { data: Float32Array; count: number }

export class CloverWorld {
  private cache = new Map<number, ChunkData>();
  private obstacles: { dir: V3; r: number }[][] = [];
  lucky!: Lucky;

  constructor(private seed: number, private terrain: Terrain, private layout: Layout) {
    for (let i = 0; i < CHUNK_COUNT; i++) this.obstacles.push([]);
    const add = (dir: V3, r: number) => {
      const reach = (r + 2.4) / PLANET_R;
      for (let c = 0; c < CHUNK_COUNT; c++) {
        if (chord(this.centers(c), dir) < reach) this.obstacles[c].push({ dir, r });
      }
    };
    for (const t of layout.trees) add(t.dir, t.trunk * 1.25);
    for (const r of layout.rocks) add(r.dir, r.size * 0.86);
    this.lucky = this.chooseLucky();
  }

  private centerCache: V3[] = [];
  centers(c: number): V3 {
    return (this.centerCache[c] ??= chunkCenter(c));
  }

  chunk(c: number): ChunkData {
    let d = this.cache.get(c);
    if (!d) {
      d = this.generate(c);
      this.cache.set(c, d);
    }
    return d;
  }

  private generate(c: number): ChunkData {
    const rng = new Rng(hashInts(this.seed, 31, c));
    const face = Math.floor(c / (FACE_N * FACE_N));
    const rest = c % (FACE_N * FACE_N);
    const ci = rest % FACE_N, cj = Math.floor(rest / FACE_N);
    const a0 = (ci / FACE_N) * 2 - 1, b0 = (cj / FACE_N) * 2 - 1;
    const step = 2 / FACE_N;

    const p00 = faceDir(face, a0, b0), p11 = faceDir(face, a0 + step, b0 + step);
    const p10 = faceDir(face, a0 + step, b0), p01 = faceDir(face, a0, b0 + step);
    const diag = cross([p11[0] - p00[0], p11[1] - p00[1], p11[2] - p00[2]], [p01[0] - p10[0], p01[1] - p10[1], p01[2] - p10[2]]);
    const area = 0.5 * Math.sqrt(diag[0] * diag[0] + diag[1] * diag[1] + diag[2] * diag[2]) * PLANET_R * PLANET_R;
    const k = Math.min(31, Math.max(1, Math.round(Math.sqrt(area * CLOVER_DENSITY))));

    const data = new Float32Array(k * k * STRIDE);
    const obstacles = this.obstacles[c];
    const lucky = this.lucky;
    let count = 0;

    for (let j = 0; j < k; j++) {
      for (let i = 0; i < k; i++) {
        const a = a0 + ((i + rng.range(-0.1, 1.1)) / k) * step;
        const b = b0 + ((j + rng.range(-0.1, 1.1)) / k) * step;
        const r1 = rng.next(), r2 = rng.next(), r3 = rng.next(), r4 = rng.next();
        let yx = rng.range(-1, 1), yz = rng.range(-1, 1);
        const tx = rng.range(-1, 1), tz = rng.range(-1, 1);
        const variant = rng.int(THREE_VARIANTS);

        const dir = faceDir(face, a, b);
        let blocked = false;
        for (const o of obstacles) {
          const dx = dir[0] - o.dir[0], dy = dir[1] - o.dir[1], dz = dir[2] - o.dir[2];
          if ((dx * dx + dy * dy + dz * dz) * PLANET_R * PLANET_R < o.r * o.r) { blocked = true; break; }
        }
        if (blocked) continue;

        const big = this.layout.patch(dir[0] * 11, dir[1] * 11, dir[2] * 11);
        const hue = this.layout.patch(dir[0] * 6 + 7, dir[1] * 6, dir[2] * 6);
        // About a third form a low understory that closes the carpet.
        const low = r2 < 0.36;
        const scale = low
          ? Math.max(0.62, Math.min(1.05, 0.82 + big * 0.2 + (r1 - 0.5) * 0.3))
          : Math.max(0.68, Math.min(1.38, 0.98 + big * 0.34 + (r1 - 0.5) * 0.42));
        const height = low
          ? 0.3 + r4 * 0.3
          : Math.max(0.7, Math.min(1.75, 1.04 + big * 0.55 + (r2 - 0.68) * 0.9));
        const colour = Math.max(0, Math.min(0.999, 0.5 + hue * 0.55 + (r3 - 0.5) * 0.5));

        // Orientation: stand on the slope, random heading, slight lean.
        const n = this.terrain.normal(dir, 0.35);
        const [t, bt] = tangentBasis(n);
        const up = norm([n[0] + t[0] * tx * 0.16 + bt[0] * tz * 0.16, n[1] + t[1] * tx * 0.16 + bt[1] * tz * 0.16, n[2] + t[2] * tx * 0.16 + bt[2] * tz * 0.16]);
        const l = Math.sqrt(yx * yx + yz * yz) || 1;
        yx /= l; yz /= l;
        const [u, w] = tangentBasis(up);
        const x: V3 = [u[0] * yx + w[0] * yz, u[1] * yx + w[1] * yz, u[2] * yx + w[2] * yz];
        const z = cross(x, up);
        const q = quatFromBasis(x, up, z);

        const h = this.terrain.radius(dir) - 0.004 - r4 * 0.006;
        const o = count * STRIDE;
        data[o] = dir[0] * h;
        data[o + 1] = dir[1] * h;
        data[o + 2] = dir[2] * h;
        data[o + 3] = q[0];
        data[o + 4] = q[1];
        data[o + 5] = q[2];
        data[o + 6] = q[3];
        data[o + 7] = scale;
        data[o + 8] = height;
        data[o + 9] = colour;
        data[o + 10] = variant;
        if (lucky && lucky.chunk === c && lucky.index === count) data[o + 10] = LUCKY_VARIANT;
        count++;
      }
    }
    return { data, count };
  }

  /** Is a spot open ground where a plant can be seen and reached? */
  isOpen(d: V3): boolean {
    const m = (a: V3) => chord(a, d) * PLANET_R;
    const L = this.layout;
    if (m(L.spawn) < 9) return false;
    for (const t of L.trees) if (m(t.dir) < t.trunk * 1.8 + 0.7) return false;
    for (const r of L.rocks) if (m(r.dir) < r.size * 1.05 + 0.55) return false;
    for (const f of L.ferns) if (m(f.dir) < 0.55 * f.scale + 0.12) return false;
    for (const f of L.flowers) if (m(f.dir) < 0.2) return false;
    for (const f of L.tufts) if (m(f.dir) < 0.2) return false;
    return true;
  }

  private chooseLucky(): Lucky {
    const rng = new Rng(hashInts(this.seed, 41));
    for (let attempt = 0; ; attempt++) {
      let x = 0, y = 0, z = 0, l2 = 0;
      do {
        x = rng.range(-1, 1); y = rng.range(-1, 1); z = rng.range(-1, 1);
        l2 = x * x + y * y + z * z;
      } while (l2 > 1 || l2 < 0.04);
      const d = norm([x, y, z]);
      if (!this.isOpen(d) && attempt < 600) continue;

      const c = chunkOfDir(d);
      const { data, count } = this.generate(c);
      let best = -1;
      let bestScore = Infinity;
      for (let i = 0; i < count; i++) {
        const o = i * STRIDE;
        const s = data[o + 7], h = data[o + 8];
        if (s < 0.88 || s > 1.2 || h < 0.95 || h > 1.4) continue;
        const p: V3 = norm([data[o], data[o + 1], data[o + 2]]);
        const dist = chord(p, d);
        if (dist >= bestScore) continue;
        // Reject plants hidden under a taller neighbour.
        let covered = false;
        for (let j = 0; j < count && !covered; j++) {
          if (j === i) continue;
          const q = j * STRIDE;
          const dx = data[q] - data[o], dy = data[q + 1] - data[o + 1], dz = data[q + 2] - data[o + 2];
          // Leaf heads sit at 0.095 m × height × scale above their roots.
          if (dx * dx + dy * dy + dz * dz < 0.085 * 0.085 && 0.095 * (data[q + 8] * data[q + 7] - h * s) > 0.01) covered = true;
        }
        if (covered || !this.isOpen(p)) continue;
        bestScore = dist;
        best = i;
      }
      if (best < 0) continue;
      const o = best * STRIDE;
      const pos: V3 = [data[o], data[o + 1], data[o + 2]];
      return { chunk: c, index: best, key: cloverKey(c, best), dir: norm(pos), pos };
    }
  }
}

export function quatFromBasis(x: V3, y: V3, z: V3): [number, number, number, number] {
  const m00 = x[0], m10 = x[1], m20 = x[2];
  const m01 = y[0], m11 = y[1], m21 = y[2];
  const m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}
