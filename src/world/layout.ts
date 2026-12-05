// Composed placement of everything that is not a clover.
import { makeNoise, Noise3 } from '../core/noise';
import { hashInts, Rng } from '../core/rng';
import { chord, cross, norm, offsetDir, randomDir, randomDisc, tangentBasis, V3 } from '../core/vec';
import { PLANET_R, Terrain } from './terrain';

export type TreeKind = 'oak' | 'blossom' | 'bush';
export interface Tree { dir: V3; kind: TreeKind; scale: number; yaw: number; variant: number; trunk: number; canopy: number }
export interface Rock { dir: V3; size: number; squash: number; yaw: number; variant: number; solid: boolean }
export type FlowerKind = 'puff' | 'daisy' | 'buttercup' | 'violet';
export const FLOWER_KINDS: FlowerKind[] = ['puff', 'daisy', 'buttercup', 'violet'];
export interface Plant { dir: V3; scale: number; yaw: number; tint: number }
export interface Flower extends Plant { kind: FlowerKind }

export interface Layout {
  spawn: V3;
  spawnForward: V3;
  stony: V3;
  trees: Tree[];
  rocks: Rock[];
  flowers: Flower[];
  ferns: Plant[];
  tufts: Plant[];
  leaves: Plant[];
  /** Patchiness field used for clover size and colour, and ground colour. */
  patch: Noise3;
}

export const distM = (a: V3, b: V3) => chord(a, b) * PLANET_R;

export function makeLayout(seed: number, terrain: Terrain): Layout {
  const rng = new Rng(hashInts(seed, 21));
  const next = () => rng.next();
  const patch = makeNoise(hashInts(seed, 22));

  const spawn = randomDir(next);
  const [t0] = tangentBasis(spawn);
  const spawnForward = t0;
  const spawnRight = norm(cross(spawnForward, spawn));
  /** Direction at (forward, right) metres from the spawn point. */
  const at = (f: number, r: number): V3 =>
    norm([
      spawn[0] + (spawnForward[0] * f + spawnRight[0] * r) / PLANET_R,
      spawn[1] + (spawnForward[1] * f + spawnRight[1] * r) / PLANET_R,
      spawn[2] + (spawnForward[2] * f + spawnRight[2] * r) / PLANET_R,
    ]);

  // The far, lower side of the world (as seen from the title view) is rocky.
  const stony = norm([-spawn[0] - spawnForward[0] * 0.8, -spawn[1] - spawnForward[1] * 0.8, -spawn[2] - spawnForward[2] * 0.8]);

  // ---------- trees ----------
  const trees: Tree[] = [];
  const addTree = (dir: V3, kind: TreeKind, scale: number, great = false): boolean => {
    const canopy = (kind === 'bush' ? 0.75 : great ? 3.7 : 1.9) * scale;
    for (const o of trees) if (distM(o.dir, dir) < (canopy + o.canopy) * 0.82) return false;
    if (distM(dir, spawn) < 3.2) return false;
    trees.push({
      dir, kind, scale, canopy,
      yaw: rng.range(0, 6.283),
      variant: great ? 3 : rng.int(3),
      trunk: (kind === 'bush' ? 0.16 : great ? 0.66 : 0.36) * scale,
    });
    return true;
  };
  // Composed opening view: a great tree on the left, companions along the horizon.
  addTree(at(8.6, -5.2), 'oak', 1.15, true); // the great tree
  addTree(at(13.5, 3.8), rng.chance(0.5) ? 'oak' : 'blossom', 1.0);
  addTree(at(12.5, -13), 'blossom', 0.85);
  addTree(at(3.5, -8.5), 'bush', 1.2);
  // The face the title view looks at: its own small composition of colour and stone.
  const top = at(8.6, -5.2);
  const lean = spawnForward[0] * top[0] + spawnForward[1] * top[1] + spawnForward[2] * top[2];
  const face = norm([-spawnForward[0] + top[0] * lean, -spawnForward[1] + top[1] * lean, -spawnForward[2] + top[2] * lean]);
  const across = norm([top[1] * face[2] - top[2] * face[1], top[2] * face[0] - top[0] * face[2], top[0] * face[1] - top[1] * face[0]]);
  /** (right, up) metres on that face, as the title camera sees it. */
  const onFace = (r: number, u: number): V3 =>
    norm([
      face[0] + (across[0] * r + top[0] * u) / PLANET_R,
      face[1] + (across[1] * r + top[1] * u) / PLANET_R,
      face[2] + (across[2] * r + top[2] * u) / PLANET_R,
    ]);
  addTree(onFace(-9, 4), 'blossom', 1.05);
  addTree(onFace(-11.5, 0), 'oak', 0.8);
  addTree(onFace(8, 6), 'oak', 0.95);
  addTree(onFace(11, -4.5), 'blossom', 0.72);
  addTree(onFace(-6, 6.5), 'bush', 1.1);
  // Groves.
  for (let g = 0; g < 5; g++) {
    const c = randomDir(next);
    const kind: TreeKind = g % 3 === 1 ? 'blossom' : 'oak';
    const n = 2 + rng.int(3);
    for (let i = 0; i < n; i++) {
      const [u, v] = randomDisc(next);
      addTree(offsetDir(c, u * 5.5, v * 5.5, PLANET_R), i === n - 1 && rng.chance(0.5) ? 'bush' : kind, rng.range(0.72, 1.08));
    }
  }
  for (let i = 0; i < 60 && trees.length < 36; i++) {
    addTree(randomDir(next), rng.chance(0.35) ? 'bush' : rng.chance(0.3) ? 'blossom' : 'oak', rng.range(0.62, 0.95));
  }

  // ---------- rocks ----------
  const rocks: Rock[] = [];
  const addRock = (dir: V3, size: number, force = false): boolean => {
    if (!force && distM(dir, spawn) < size + 1.4) return false;
    for (const t of trees) if (distM(t.dir, dir) < t.trunk + size * 0.7) return false;
    for (const o of rocks) if (distM(o.dir, dir) < (size + o.size) * 0.6) return false;
    rocks.push({
      dir, size,
      squash: rng.range(0.62, 0.95),
      yaw: rng.range(0, 6.283),
      variant: rng.int(5),
      solid: size > 0.3,
    });
    return true;
  };
  const cluster = (c: V3, big: number, small: number, spread: number) => {
    addRock(c, big);
    for (let i = 0; i < small; i++) {
      const [u, v] = randomDisc(next);
      addRock(offsetDir(c, u * spread, v * spread, PLANET_R), big * rng.range(0.16, 0.55));
    }
  };
  cluster(at(4.1, 2.7), 1.0, 6, 1.7);
  cluster(at(4.5, -2.7), 0.52, 4, 1.1);
  for (const t of trees) {
    if (t.kind !== 'bush' && rng.chance(0.5)) {
      const [u, v] = randomDisc(next);
      cluster(offsetDir(t.dir, u * 2 + 0.9, v * 2, PLANET_R), rng.range(0.4, 0.8), 3, 1.1);
    }
  }
  for (let i = 0; i < 20; i++) cluster(randomDir(next), rng.range(0.28, 0.85), rng.int(4), 1.3);
  cluster(onFace(5.5, -6.5), 1.5, 6, 2.2);
  cluster(onFace(-4.5, -9), 0.9, 4, 1.6);
  cluster(onFace(-8.5, 2), 0.6, 3, 1.2);
  // The stony side of the planet: broad outcrops with clover in every gap.
  cluster(stony, 3.0, 6, 4.6);
  for (let i = 0; i < 7; i++) {
    const [u, v] = randomDisc(next);
    cluster(offsetDir(stony, u * 9.5, v * 9.5, PLANET_R), rng.range(1.4, 2.5), 2, 3.0);
  }
  for (let i = 0; i < 8; i++) {
    const [u, v] = randomDisc(next);
    cluster(offsetDir(stony, u * 10.5, v * 10.5, PLANET_R), rng.range(0.5, 1.1), 2, 1.6);
  }

  const blocked = (d: V3, pad: number): boolean => {
    for (const t of trees) if (distM(t.dir, d) < t.trunk * 1.5 + pad) return true;
    for (const r of rocks) if (distM(r.dir, d) < r.size * 0.92 + pad) return true;
    return false;
  };

  // ---------- flowers ----------
  const flowers: Flower[] = [];
  const addPatch = (c: V3, kind: FlowerKind, count: number, spread: number) => {
    for (let i = 0; i < count; i++) {
      const [u, v] = randomDisc(next);
      const dir = offsetDir(c, u * spread, v * spread, PLANET_R);
      const scale = rng.range(0.72, 1.2);
      const yaw = rng.range(0, 6.283);
      const tint = rng.next();
      if (!blocked(dir, 0.06) && distM(dir, spawn) > 0.55) flowers.push({ dir, kind, scale, yaw, tint });
    }
  };
  addPatch(at(1.9, 1.05), 'puff', 9, 0.65);
  addPatch(at(1.6, -1.35), 'puff', 6, 0.55);
  addPatch(at(3.0, 0.2), 'puff', 6, 1.2);
  addPatch(at(4.2, -0.6), 'daisy', 10, 1.1);
  addPatch(at(3.4, 2.1), 'violet', 12, 0.7);
  addPatch(at(6.5, 0.8), 'puff', 14, 2.0);
  addPatch(onFace(0.5, 2.5), 'puff', 46, 3.6);
  addPatch(onFace(-3.5, -3), 'daisy', 52, 3.2);
  addPatch(onFace(6.5, 1), 'buttercup', 44, 3.0);
  addPatch(onFace(-6.5, -5.5), 'violet', 40, 2.6);
  addPatch(onFace(2, -5), 'daisy', 20, 1.8);
  for (let i = 0; i < 125; i++) {
    const c = randomDir(next);
    addPatch(c, 'puff', 3 + rng.int(9), rng.range(0.6, 2.0));
  }
  for (let i = 0; i < 38; i++) addPatch(randomDir(next), 'daisy', 5 + rng.int(12), rng.range(0.5, 1.6));
  for (let i = 0; i < 26; i++) addPatch(randomDir(next), 'buttercup', 6 + rng.int(12), rng.range(0.5, 1.4));
  for (let i = 0; i < 26; i++) addPatch(randomDir(next), 'violet', 6 + rng.int(14), rng.range(0.4, 1.1));
  // A single puff here and there keeps the meadow from feeling bare between patches.
  for (let i = 0; i < 520; i++) addPatch(randomDir(next), 'puff', 1, 0.2);

  // ---------- ferns, tufts, fallen leaves ----------
  const ferns: Plant[] = [];
  const addFern = (dir: V3, scale: number) => {
    const yaw = rng.range(0, 6.283);
    const tint = rng.next();
    if (!blocked(dir, 0.05) && distM(dir, spawn) > 1.8) ferns.push({ dir, scale, yaw, tint });
  };
  const ringAround = (c: V3, radius: number, count: number, add: (d: V3) => void) => {
    for (let i = 0; i < count; i++) {
      let u = 0, v = 0, l = 0;
      [u, v] = randomDisc(next);
      l = Math.sqrt(u * u + v * v) || 1;
      const r = radius * rng.range(1.0, 1.45);
      add(offsetDir(c, (u / l) * r, (v / l) * r, PLANET_R));
    }
  };
  for (const r of rocks) if (r.size > 0.45) ringAround(r.dir, r.size + 0.12, 1 + rng.int(3), (d) => addFern(d, rng.range(0.55, 1.1)));
  for (const t of trees) if (t.kind !== 'bush') ringAround(t.dir, t.trunk * 2 + 0.3, rng.int(4), (d) => addFern(d, rng.range(0.6, 1.15)));

  const tufts: Plant[] = [];
  const addTuft = (dir: V3, scale: number) => {
    const yaw = rng.range(0, 6.283);
    const tint = rng.next();
    if (!blocked(dir, 0.02)) tufts.push({ dir, scale, yaw, tint });
  };
  for (let i = 0; i < 520; i++) {
    const c = randomDir(next);
    const n = 1 + rng.int(4);
    for (let k = 0; k < n; k++) {
      const [u, v] = randomDisc(next);
      addTuft(offsetDir(c, u * 0.5, v * 0.5, PLANET_R), rng.range(0.55, 1.15));
    }
  }
  for (const r of rocks) if (r.size > 0.25) ringAround(r.dir, r.size * 0.95, 3 + rng.int(5), (d) => addTuft(d, rng.range(0.6, 1.1)));

  const leaves: Plant[] = [];
  for (const t of trees) {
    if (t.kind === 'bush') continue;
    const n = 36 + rng.int(30);
    for (let i = 0; i < n; i++) {
      const [u, v] = randomDisc(next);
      const dir = offsetDir(t.dir, u * t.canopy * 1.35, v * t.canopy * 1.35, PLANET_R);
      const scale = rng.range(0.65, 1.25);
      const yaw = rng.range(0, 6.283);
      const tint = t.kind === 'blossom' ? 2 + rng.next() : rng.next();
      if (!blocked(dir, 0)) leaves.push({ dir, scale, yaw, tint });
    }
  }

  return { spawn, spawnForward, stony, trees, rocks, flowers, ferns, tufts, leaves, patch };
}
