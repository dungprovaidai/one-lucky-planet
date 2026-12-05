// Wildflowers, ferns, grass and fallen leaves. Colours are palette slots so that
// each theme can tint the same geometry.
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { GeoBuilder } from './geo';

export const SLOT = {
  stem: 0, green: 1, light: 2, white: 3, blush: 4, yellow: 5, violet: 6, orange: 7, fern: 8, fernLight: 9, amber: 10, peach: 11,
} as const;

// aTone = (palette slot, brightness, sway weight, mix-toward-white)
const make = () => new GeoBuilder({ aTone: 4 });
type B = ReturnType<typeof make>;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0);

interface BladeOpts {
  base: THREE.Vector3;
  dir: THREE.Vector3; // initial growth direction
  length: number;
  width: number;
  segments: number;
  bend: number; // positive droops toward the ground
  cup?: number;
  slot: number;
  shade0?: number;
  shade1?: number;
  white?: number;
  sway?: number;
  shape?: (t: number) => number;
}

/** A curved, slightly cupped ribbon: petals, leaves, grass and pinnae. */
function blade(b: B, o: BladeOpts) {
  const shape = o.shape ?? ((t: number) => Math.sin(Math.PI * Math.min(0.96, t * 0.86 + 0.1)));
  const dir = o.dir.clone().normalize();
  const side = V().crossVectors(dir, Y);
  if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
  side.normalize();
  const p = o.base.clone();
  const d = dir.clone();
  let prev: number[] | null = null;
  const step = o.length / o.segments;
  for (let i = 0; i <= o.segments; i++) {
    const t = i / o.segments;
    const w = (o.width / 2) * shape(t);
    const n = V().crossVectors(side, d).normalize();
    if (n.y < 0) n.negate();
    const shade = (o.shade0 ?? 0.82) + ((o.shade1 ?? 1.08) - (o.shade0 ?? 0.82)) * t;
    const tone = [o.slot, shade, (o.sway ?? 0.5) + t * 0.5, o.white ?? 0];
    const cup = (o.cup ?? 0.35) * w;
    const row = [-1, 0, 1].map((s) =>
      b.vertex(p.clone().addScaledVector(side, s * w).addScaledVector(n, Math.abs(s) * cup), n.clone().addScaledVector(side, -s * 0.45).normalize(), {
        aTone: s === 0 ? [tone[0], tone[1] * 0.93, tone[2], tone[3]] : tone,
      }),
    );
    if (prev) {
      b.quad(prev[0], prev[1], row[1], row[0]);
      b.quad(prev[1], prev[2], row[2], row[1]);
    }
    prev = row;
    d.y -= o.bend / o.segments;
    d.normalize();
    p.addScaledVector(d, step);
  }
}

function stalk(b: B, from: THREE.Vector3, to: THREE.Vector3, radius: number, slot: number = SLOT.stem, sides = 4, sag = 0.02) {
  const mid = from.clone().lerp(to, 0.5).add(V(sag, 0, sag * 0.4));
  const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
  let prev: number[] | null = null;
  const rings = 4;
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const c = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const a = V(1, 0, 0).cross(tan).normalize();
    const bb = V().crossVectors(tan, a).normalize();
    const ring: number[] = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const n = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(bb, Math.sin(ang));
      ring.push(b.vertex(c.clone().addScaledVector(n, radius * (1.2 - 0.4 * t)), n, { aTone: [slot, 0.75 + 0.3 * t, t, 0] }));
    }
    if (prev) for (let s = 0; s < sides; s++) b.quad(prev[s], prev[(s + 1) % sides], ring[(s + 1) % sides], ring[s]);
    prev = ring;
  }
}

function dome(b: B, centre: THREE.Vector3, rx: number, ry: number, slot: number, rows: number, cols: number, shade = 1) {
  const grid: number[][] = [];
  for (let j = 0; j <= rows; j++) {
    const phi = (j / rows) * Math.PI * 0.55;
    grid[j] = [];
    for (let i = 0; i < cols; i++) {
      const th = (i / cols) * Math.PI * 2;
      const n = V(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th));
      grid[j][i] = b.vertex(V(centre.x + n.x * rx, centre.y + n.y * ry, centre.z + n.z * rx), n, {
        aTone: [slot, shade * (0.85 + 0.25 * n.y), 1, 0],
      });
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) b.quad(grid[j][i], grid[j + 1][i], grid[j + 1][(i + 1) % cols], grid[j][(i + 1) % cols]);
}

/** The white clover blossom: a rounded head of many small upturned florets. */
export function puffGeometry(variant: number, detailed: boolean): THREE.BufferGeometry {
  const rng = new Rng(500 + variant);
  const b = make();
  const h = 0.19 + variant * 0.028;
  const K = 1.3; // head size
  const head = V(rng.range(-0.025, 0.025), h, rng.range(-0.025, 0.025));
  stalk(b, V(0, 0, 0), head.clone().add(V(0, -0.02, 0)), 0.0048, SLOT.stem, detailed ? 5 : 3, 0.022);
  const n = detailed ? 96 : 32;
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 1.45; // 1 .. -0.45
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996;
    const d = V(Math.cos(a) * r, y, Math.sin(a) * r);
    const low = THREE.MathUtils.clamp((0.35 - y) * 1.3, 0, 1);
    const dir = d.clone().add(V(0, 0.55 - low * 0.9, 0)).normalize();
    blade(b, {
      base: head.clone().addScaledVector(d, 0.016 * K),
      dir,
      length: (detailed ? 0.03 : 0.033) * K * rng.range(0.85, 1.12),
      width: (detailed ? 0.0152 : 0.027) * K,
      segments: detailed ? 3 : 2,
      bend: -0.55 + low * 0.6,
      cup: 0.9,
      slot: low > 0.45 ? SLOT.blush : SLOT.white,
      shade0: 0.7 - low * 0.06,
      shade1: 1.02 - low * 0.07,
      white: low > 0.45 ? 0.35 : 0,
      sway: 0.9,
      shape: detailed ? (t) => [0.45, 0.92, 1, 0.5][Math.round(t * 3)] : (t) => [0.5, 1, 0.4][Math.round(t * 2)],
    });
  }
  dome(b, head.clone().add(V(0, -0.012, 0)), 0.031, 0.042, SLOT.white, 3, 8, 0.95);
  for (let k = 0; k < 2; k++) {
    const a = k * 2.6 + variant;
    trefoil(b, V(Math.cos(a) * 0.035, 0.065 + k * 0.025, Math.sin(a) * 0.035), 0.036, a);
    stalk(b, V(0, 0, 0), V(Math.cos(a) * 0.035, 0.065 + k * 0.025, Math.sin(a) * 0.035), 0.0025, SLOT.stem, 3, 0.008);
  }
  return b.build();
}

function trefoil(b: B, centre: THREE.Vector3, size: number, turn: number) {
  for (let i = 0; i < 3; i++) {
    const a = turn + (i * Math.PI * 2) / 3;
    blade(b, {
      base: centre, dir: V(Math.cos(a), 0.22, Math.sin(a)), length: size, width: size * 1.05, segments: 3, bend: 0.35, cup: 0.45,
      slot: SLOT.green, shade0: 0.82, shade1: 1.14, sway: 0.5, shape: (t) => [0.12, 0.72, 1, 0.55][Math.round(t * 3)],
    });
  }
}

export function daisyGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(600 + variant);
  const b = make();
  const head = V(rng.range(-0.02, 0.02), 0.15 + variant * 0.03, rng.range(-0.02, 0.02));
  stalk(b, V(), head, 0.0032);
  const tilt = new THREE.Quaternion().setFromUnitVectors(Y, V(rng.range(-0.3, 0.3), 1, rng.range(-0.3, 0.3)).normalize());
  const n = 15;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.range(-0.07, 0.07);
    blade(b, {
      base: head.clone().add(V(Math.cos(a) * 0.01, 0, Math.sin(a) * 0.01).applyQuaternion(tilt)),
      dir: V(Math.cos(a), 0.2 + (i % 2) * 0.08, Math.sin(a)).applyQuaternion(tilt),
      length: 0.034, width: 0.011, segments: 3, bend: 0.3, cup: 0.4, slot: SLOT.white, shade0: 0.9, shade1: 1.08, sway: 0.9,
      shape: (t) => [0.4, 0.95, 1, 0.45][Math.round(t * 3)],
    });
  }
  dome(b, head.clone().add(V(0, 0.001, 0)), 0.013, 0.01, SLOT.yellow, 3, 9);
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7;
    blade(b, { base: V(0, 0.01, 0), dir: V(Math.cos(a), 0.7, Math.sin(a)), length: 0.07, width: 0.017, segments: 3, bend: 0.8, slot: SLOT.green, sway: 0.2 });
  }
  return b.build();
}

function cupFlower(b: B, head: THREE.Vector3, petals: number, length: number, width: number, slot: number, lift: number, rng: Rng) {
  const turn = rng.range(0, 6.28);
  for (let i = 0; i < petals; i++) {
    const a = turn + (i / petals) * Math.PI * 2;
    blade(b, {
      base: head, dir: V(Math.cos(a), lift, Math.sin(a)), length, width, segments: 3, bend: 0.1, cup: 0.55, slot,
      shade0: 0.82, shade1: 1.14, sway: 0.9, shape: (t) => [0.2, 0.85, 1, 0.4][Math.round(t * 3)],
    });
  }
  dome(b, head.clone().add(V(0, 0.002, 0)), length * 0.22, length * 0.2, slot === SLOT.yellow ? SLOT.orange : SLOT.yellow, 2, 6);
}

export function buttercupGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(700 + variant);
  const b = make();
  for (let i = 0; i < 3; i++) {
    const head = V(rng.range(-0.05, 0.05), rng.range(0.1, 0.19), rng.range(-0.05, 0.05));
    stalk(b, V(), head, 0.0024, SLOT.stem, 3, 0.012);
    cupFlower(b, head, 5, 0.025, 0.026, SLOT.yellow, 0.55, rng);
  }
  for (let k = 0; k < 3; k++) trefoil(b, V(rng.range(-0.04, 0.04), 0.045, rng.range(-0.04, 0.04)), 0.032, k * 2);
  return b.build();
}

export function violetGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(800 + variant);
  const b = make();
  for (let i = 0; i < 6; i++) {
    const head = V(rng.range(-0.07, 0.07), rng.range(0.09, 0.15), rng.range(-0.07, 0.07));
    stalk(b, V(), head, 0.0019, SLOT.stem, 3, 0.014);
    cupFlower(b, head, 5, 0.018, 0.016, SLOT.violet, 0.4, rng);
  }
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9;
    blade(b, { base: V(0, 0.01, 0), dir: V(Math.cos(a), 0.9, Math.sin(a)), length: 0.085, width: 0.012, segments: 3, bend: 0.9, slot: SLOT.green, sway: 0.25 });
  }
  return b.build();
}

export function fernGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(900 + variant);
  const b = make();
  const fronds = 7 + variant;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + rng.range(-0.25, 0.25);
    const len = rng.range(0.34, 0.56);
    const rise = rng.range(0.8, 1.5);
    const p = V(0, 0.01, 0);
    const d = V(Math.cos(a), rise, Math.sin(a)).normalize();
    const side = V().crossVectors(d, Y).normalize();
    const n = 12;
    let prev = p.clone();
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      d.y -= (0.17 + rise * 0.03);
      d.normalize();
      p.addScaledVector(d, len / n);
      stalk(b, prev, p.clone(), 0.0032 * (1 - t * 0.7), SLOT.fern, 3, 0);
      if (i > 1) {
        const size = len * 0.2 * (1 - t * 0.78);
        for (const s of [-1, 1]) {
          blade(b, {
            base: p, dir: side.clone().multiplyScalar(s).addScaledVector(d, 0.65).add(V(0, 0.12, 0)), length: size, width: size * 0.42,
            segments: 3, bend: 0.45, cup: 0.4, slot: t > 0.55 || f % 3 === 0 ? SLOT.fernLight : SLOT.fern, shade0: 0.8, shade1: 1.15, sway: t * 0.7,
            shape: (u) => [0.5, 1, 0.75, 0.04][Math.round(u * 3)],
          });
        }
      }
      prev = p.clone();
    }
  }
  return b.build();
}

export function tuftGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(1000 + variant);
  const b = make();
  for (let i = 0; i < 11; i++) {
    const a = rng.range(0, 6.28);
    blade(b, {
      base: V(Math.cos(a) * rng.range(0, 0.03), -0.005, Math.sin(a) * rng.range(0, 0.03)),
      dir: V(Math.cos(a) * 0.5, 1.4, Math.sin(a) * 0.5), length: rng.range(0.13, 0.27), width: 0.012, segments: 4, bend: rng.range(0.4, 1.0), cup: 0.5,
      slot: i % 3 === 0 ? SLOT.light : SLOT.green, shade0: 0.7, shade1: 1.2, sway: 0.2, shape: (t) => 1 - t * t * 0.94,
    });
  }
  return b.build();
}

export function fallenLeafGeometry(): THREE.BufferGeometry {
  const b = make();
  blade(b, {
    base: V(-0.045, 0.012, 0), dir: V(1, 0.12, 0), length: 0.09, width: 0.056, segments: 5, bend: 0.28, cup: 0.75,
    slot: SLOT.amber, shade0: 0.85, shade1: 1.1, sway: -0.5, shape: (t) => [0.08, 0.7, 1, 0.9, 0.55, 0.02][Math.round(t * 5)],
  });
  return b.build();
}

/** A tussock of broad trefoils, used only to dress the planet when seen from afar. */
export function clumpGeometry(variant: number): THREE.BufferGeometry {
  const rng = new Rng(1100 + variant);
  const b = make();
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, 6.28), r = rng.range(0, 0.42);
    const c = V(Math.cos(a) * r, rng.range(0.07, 0.22), Math.sin(a) * r);
    const turn = rng.range(0, 6.28);
    for (let k = 0; k < 3; k++) {
      const t = turn + (k * Math.PI * 2) / 3;
      blade(b, {
        base: c, dir: V(Math.cos(t), 0.28, Math.sin(t)), length: 0.19, width: 0.21, segments: 2, bend: 0.4, cup: 0.4,
        slot: i % 3 === 0 ? SLOT.light : SLOT.green, shade0: 0.8, shade1: 1.2, sway: 0, shape: (u) => [0.15, 1, 0.55][Math.round(u * 2)],
      });
    }
  }
  return b.build();
}

export function dotFlowerGeometry(slot: number = SLOT.white): THREE.BufferGeometry {
  const b = make();
  dome(b, V(0, 0.24, 0), 0.13, 0.12, slot, 3, 7, 1.05);
  return b.build();
}
