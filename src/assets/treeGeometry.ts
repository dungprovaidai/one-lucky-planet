// Gnarled trunks with flared roots, and canopies built from clusters of leaves.
import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { TreeKind } from '../world/layout';
import { GeoBuilder } from './geo';

interface Puff { c: THREE.Vector3; r: number }

function tube(b: GeoBuilder, pts: THREE.Vector3[], r0: number, r1: number, sides: number, rings: number, flare: number, rng: Rng) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const phase = rng.range(0, 6.28);
  const frames = curve.computeFrenetFrames(rings, false);
  let prev: number[] | null = null;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const c = curve.getPointAt(t);
    const base = r0 + (r1 - r0) * Math.pow(t, 0.8);
    const ring: number[] = [];
    const ringPts: THREE.Vector3[] = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const root = Math.pow(Math.max(0, Math.cos(a * 5 + phase)), 2) * 1.5 + 0.35;
      const f = flare * Math.exp(-Math.max(0, c.y) * 4.5) * root;
      const ridge = Math.sin(a * 7 + c.y * 5.5 + phase) * 0.065 + Math.sin(a * 13 - c.y * 9) * 0.025;
      const r = base * (1 + f + ridge);
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      ringPts.push(c.clone().addScaledVector(n, r));
      ring.push(b.vertex(ringPts[s], n, { aBark: [ridge * 8, t] }));
    }
    if (prev) for (let s = 0; s < sides; s++) b.quad(prev[s], prev[(s + 1) % sides], ring[(s + 1) % sides], ring[s]);
    prev = ring;
  }
}

export interface TreeGeometry { trunk: THREE.BufferGeometry; canopy: THREE.BufferGeometry }

export function treeGeometry(kind: TreeKind, variant: number): TreeGeometry {
  const rng = new Rng(4000 + variant * 131 + (kind === 'oak' ? 0 : kind === 'blossom' ? 1 : 2) * 977);
  const trunk = new GeoBuilder({ aBark: 2 });
  const puffs: Puff[] = [];
  const j = (s: number) => rng.range(-s, s);

  if (kind === 'bush') {
    puffs.push({ c: new THREE.Vector3(0, 0.55, 0), r: 0.55 });
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + j(0.4);
      puffs.push({ c: new THREE.Vector3(Math.cos(a) * 0.45, 0.3 + j(0.1), Math.sin(a) * 0.45), r: 0.34 + j(0.07) });
    }
    tube(trunk, [new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(j(0.05), 0.25, j(0.05)), new THREE.Vector3(0, 0.5, 0)], 0.1, 0.05, 8, 4, 0.3, rng);
  } else if (variant === 3) {
    // The great old tree: a broad twisted bole under a many-lobed crown.
    const spine = [
      new THREE.Vector3(0, -0.4, 0),
      new THREE.Vector3(0.28, 1.1, -0.12),
      new THREE.Vector3(-0.2, 2.5, 0.16),
      new THREE.Vector3(0.1, 3.8, 0),
    ];
    tube(trunk, spine, 0.66, 0.34, 56, 30, 0.9, rng);
    const crown = new THREE.Vector3(0.1, 5.2, 0);
    puffs.push({ c: crown.clone(), r: 1.55 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + j(0.2);
      const out = rng.range(2.1, 2.7);
      puffs.push({ c: crown.clone().add(new THREE.Vector3(Math.cos(a) * out, rng.range(-0.8, 0.15), Math.sin(a) * out)), r: rng.range(0.9, 1.2) });
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.6 + j(0.3);
      puffs.push({ c: crown.clone().add(new THREE.Vector3(Math.cos(a) * 1.3, rng.range(0.8, 1.25), Math.sin(a) * 1.3)), r: rng.range(0.9, 1.15) });
    }
    puffs.push({ c: crown.clone().add(new THREE.Vector3(j(0.3), 2.0, j(0.3))), r: 0.95 });
    for (let i = 1; i <= 8; i++) {
      const from = spine[2].clone().lerp(spine[3], rng.range(0.0, 0.95));
      const to = puffs[i].c.clone().lerp(from, 0.14);
      const bend = from.clone().lerp(to, 0.5).add(new THREE.Vector3(j(0.2), rng.range(0.05, 0.55), j(0.2)));
      tube(trunk, [from, bend, to], rng.range(0.14, 0.21), 0.04, 12, 10, 0, rng);
    }
  } else {
    const h = kind === 'oak' ? 2.55 : 2.2;
    const lean = new THREE.Vector3(j(0.3), 0, j(0.3));
    const spine = [
      new THREE.Vector3(0, -0.25, 0),
      new THREE.Vector3(lean.x * 0.1 + j(0.1), h * 0.28, lean.z * 0.1 + j(0.1)),
      new THREE.Vector3(lean.x * 0.55 + j(0.2), h * 0.64, lean.z * 0.55 + j(0.2)),
      new THREE.Vector3(lean.x, h, lean.z),
    ];
    const r0 = kind === 'oak' ? 0.34 : 0.24;
    tube(trunk, spine, r0, r0 * 0.5, 40, 22, 0.85, rng);
    const crown = new THREE.Vector3(lean.x, h + 0.95, lean.z);
    puffs.push({ c: crown.clone(), r: 1.05 + j(0.1) });
    const ring = kind === 'oak' ? 6 : 5;
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2 + j(0.3);
      const out = rng.range(1.05, 1.45);
      puffs.push({ c: crown.clone().add(new THREE.Vector3(Math.cos(a) * out, rng.range(-0.55, 0.18), Math.sin(a) * out)), r: rng.range(0.66, 0.9) });
    }
    puffs.push({ c: crown.clone().add(new THREE.Vector3(j(0.4), 0.9, j(0.4))), r: 0.76 });
    puffs.push({ c: crown.clone().add(new THREE.Vector3(j(0.9), 0.55, j(0.9))), r: 0.66 });
    // Branches reach into the outer clusters.
    for (let i = 1; i < puffs.length - 2; i += 1) {
      const from = spine[2].clone().lerp(spine[3], rng.range(0.1, 0.9));
      const to = puffs[i].c.clone().lerp(from, 0.18);
      const bend = from.clone().lerp(to, 0.5).add(new THREE.Vector3(j(0.15), rng.range(-0.05, 0.3), j(0.15)));
      tube(trunk, [from, bend, to], r0 * rng.range(0.28, 0.4), 0.035, 9, 8, 0, rng);
    }
  }

  const canopy = new GeoBuilder({ aCard: 4, aCenter: 3 });
  const size = kind === 'bush' ? 0.15 : variant === 3 ? 0.25 : kind === 'blossom' ? 0.18 : 0.215;
  const crownMid = puffs.reduce((s, p) => s.add(p.c), new THREE.Vector3()).divideScalar(puffs.length);
  let top = -Infinity, bottom = Infinity;
  for (const p of puffs) {
    top = Math.max(top, p.c.y + p.r);
    bottom = Math.min(bottom, p.c.y - p.r);
  }
  const Z = new THREE.Vector3(0, 0, 1);
  for (const puff of puffs) {
    const n = Math.round(puff.r * puff.r * (kind === 'blossom' ? 330 : 270) * (kind === 'bush' ? 2.1 : variant === 3 ? 0.72 : 1));
    for (let i = 0; i < n; i++) {
      // Fibonacci points give even coverage; jitter keeps it organic.
      const y = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + j(0.5);
      const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const depth = i % 5 === 0 ? rng.range(0.6, 0.82) : rng.range(0.86, 1.07);
      const pos = puff.c.clone().addScaledVector(d, puff.r * depth);
      pos.y = puff.c.y + (pos.y - puff.c.y) * 0.86;
      const q = new THREE.Quaternion().setFromUnitVectors(Z, d);
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(j(0.7), j(0.7), rng.range(0, 6.28))));
      const s = size * rng.range(0.78, 1.25);
      const outward = pos.clone().sub(crownMid).normalize();
      const normal = d.clone().multiplyScalar(0.72).addScaledVector(outward, 0.5).normalize();
      const tone = (pos.y - bottom) / (top - bottom);
      const seed = rng.next();
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) =>
        canopy.vertex(new THREE.Vector3(u * s, v * s, 0).applyQuaternion(q).add(pos), normal, {
          aCard: [u, v, seed, tone],
          aCenter: [puff.c.x, puff.c.y, puff.c.z],
        }),
      );
      // Plain winding: cards are drawn double-sided.
      canopy.tri(corners[0], corners[1], corners[2]);
      canopy.tri(corners[0], corners[2], corners[3]);
    }
  }
  return { trunk: trunk.build(), canopy: canopy.build() };
}
