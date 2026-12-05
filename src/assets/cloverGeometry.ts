// The hero asset: heart-shaped leaflets with a central fold, real thickness,
// natural attachment and a thin curved stem. Three- and four-leaf plants are made
// by exactly the same code; the only difference is the number of leaflets.
import * as THREE from 'three';
import { Rng } from '../core/rng';
import { CLOVER_HEAD, LUCKY_VARIANT } from '../world/clovers';
import { GeoBuilder } from './geo';

export const LEAF_LENGTH = 0.07;

export interface LeafSpec { azimuth: number; elevation: number; length: number }
export interface PlantSpec { leaves: LeafSpec[]; headX: number; headZ: number; bendX: number; bendZ: number }

export function plantSpec(variant: number, seed = 7): PlantSpec {
  const rng = new Rng(seed * 97 + variant * 13 + 5);
  const n = variant === LUCKY_VARIANT ? 4 : 3;
  const base = rng.range(0, Math.PI * 2);
  const leaves: LeafSpec[] = [];
  for (let i = 0; i < n; i++) {
    leaves.push({
      azimuth: base + (i * Math.PI * 2) / n + rng.range(-0.13, 0.13),
      elevation: rng.range(0.1, 0.34) + (i % 2) * 0.03,
      length: (n === 4 ? 0.94 : 1) * rng.range(0.92, 1.08),
    });
  }
  return {
    leaves,
    headX: rng.range(-0.014, 0.014),
    headZ: rng.range(-0.014, 0.014),
    bendX: rng.range(-0.018, 0.018),
    bendZ: rng.range(-0.018, 0.018),
  };
}

/** The same four leaflets opened out evenly, for holding up and pressing flat. */
export function presentationSpec(): PlantSpec {
  const spec = plantSpec(LUCKY_VARIANT);
  const base = spec.leaves[0].azimuth;
  return {
    ...spec,
    headX: spec.headX * 0.5,
    headZ: spec.headZ * 0.5,
    leaves: spec.leaves.map((leaf, i) => ({
      azimuth: base + (i * Math.PI) / 2,
      elevation: 0.09 + (i % 2) * 0.075,
      length: 0.9 + (leaf.length - 0.9) * 0.3,
    })),
  };
}

type P2 = [number, number];
const bez = (a: P2, b: P2, c: P2, d: P2, t: number): P2 => {
  const u = 1 - t;
  return [
    u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
    u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
  ];
};

/** Right half of the leaflet outline, from the attachment point to the tip notch. */
function outline(nA: number, nB: number, nC: number): P2[] {
  const pts: P2[] = [];
  for (let i = 0; i < nA; i++) pts.push(bez([0, 0], [0.14, 0.09], [0.6, 0.36], [0.6, 0.68], i / (nA - 1)));
  for (let i = 1; i < nB; i++) pts.push(bez([0.6, 0.68], [0.6, 0.97], [0.36, 1.09], [0.17, 1.03], i / (nB - 1)));
  for (let i = 1; i < nC; i++) pts.push(bez([0.17, 1.03], [0.09, 1.0], [0.035, 0.95], [0, 0.88], i / (nC - 1)));
  return pts;
}

/** Height of the leaf blade above its flat plane (leaf units). */
function bladeZ(x: number, y: number): number {
  const ax = Math.abs(x);
  const fold = 0.34 * (Math.sqrt(x * x + 0.005) - 0.0707);
  const cup = 0.12 * x * x;
  const droop = -0.36 * Math.max(0, y - 0.48) ** 2;
  const wave = 0.022 * Math.sin(y * 8 + ax * 7) * Math.max(0, ax - 0.25);
  return fold + cup + droop + wave;
}

function bladeNormal(x: number, y: number, out = new THREE.Vector3()) {
  const e = 0.012;
  const dx = (bladeZ(x + e, y) - bladeZ(x - e, y)) / (2 * e);
  const dy = (bladeZ(x, y + e) - bladeZ(x, y - e)) / (2 * e);
  return out.set(-dx, -dy, 1).normalize();
}

export interface CloverLod { outline: [number, number, number]; cols: number[]; underside: boolean; stemSides: number; stemRings: number }

export const CLOVER_LODS: (CloverLod | null)[] = [
  { outline: [7, 6, 4], cols: [0, 0.46, 0.85, 1], underside: true, stemSides: 5, stemRings: 6 },
  { outline: [3, 3, 2], cols: [0, 1], underside: false, stemSides: 3, stemRings: 3 },
  null, // far: hand-built hexagonal leaflets
];

export function cloverGeometry(variant: number, lod: number, spec = plantSpec(variant)): THREE.BufferGeometry {
  const b = new GeoBuilder({ aLeaf: 4, aMotion: 4, aHead: 3 });
  const H = CLOVER_HEAD;
  const head = new THREE.Vector3(spec.headX, H, spec.headZ);
  const headArr = [head.x, head.y, head.z];
  const L = LEAF_LENGTH;
  const cfg = CLOVER_LODS[lod];

  spec.leaves.forEach((leaf, li) => {
    const ca = Math.cos(leaf.azimuth), sa = Math.sin(leaf.azimuth);
    const ce = Math.cos(leaf.elevation), se = Math.sin(leaf.elevation);
    const X = new THREE.Vector3(-sa, 0, ca);
    const Y = new THREE.Vector3(ca * ce, se, sa * ce);
    const Z = new THREE.Vector3(-ca * se, ce, -sa * se);
    const attach = head.clone().add(new THREE.Vector3(ca * 0.0035, 0.001 + li * 0.0004, sa * 0.0035));
    const len = L * leaf.length;
    const place = (x: number, y: number, z: number) =>
      attach.clone().addScaledVector(X, x * len).addScaledVector(Y, y * len).addScaledVector(Z, z * len);
    const dirOf = (n: THREE.Vector3) =>
      new THREE.Vector3().addScaledVector(X, n.x).addScaledVector(Y, n.y).addScaledVector(Z, n.z).normalize();
    const add = (x: number, y: number, offset: number, normal: THREE.Vector3, edge: number, kind: number) => {
      const nb = bladeNormal(x, y);
      const p = place(x + nb.x * offset, y + nb.y * offset, bladeZ(x, y) + nb.z * offset);
      return b.vertex(p, dirOf(normal), {
        aLeaf: [x, y, edge, kind],
        aMotion: [li, Math.min(1, y), 1, 1],
        aHead: headArr,
      });
    };

    if (!cfg) {
      // Rounded, with only a hint of a notch: sharp lobe tips would read from
      // afar as extra leaves.
      const pts: P2[] = [[0, 0], [0.46, 0.36], [0.6, 0.68], [0.42, 0.96], [0, 0.97], [-0.42, 0.96], [-0.6, 0.68], [-0.46, 0.36]];
      const centre = add(0, 0.52, 0, bladeNormal(0, 0.52), 0, 1);
      // Slightly generous at a distance, to keep the carpet closed.
      for (const p of pts) { p[0] *= 1.08; p[1] = 0.52 + (p[1] - 0.52) * 1.06; }
      const ring = pts.map(([x, y]) => add(x, y, 0, bladeNormal(x, y), 1, 1));
      for (let i = 0; i < ring.length; i++) b.tri(centre, ring[i], ring[(i + 1) % ring.length]);
      return;
    }

    const rim = outline(...cfg.outline);
    // Arc length along the outline places the matching points on the midrib.
    const arc = [0];
    for (let i = 1; i < rim.length; i++) arc.push(arc[i - 1] + Math.hypot(rim[i][0] - rim[i - 1][0], rim[i][1] - rim[i - 1][1]));
    const total = arc[arc.length - 1];
    const mid = arc.map((a) => 0.88 * Math.pow(a / total, 1.05));
    const TH = 0.05;

    const surface = (cols: number[], side: 1 | -1, kind: number) => {
      for (const mirror of [1, -1]) {
        const grid = rim.map((p, i) =>
          cols.map((v) => {
            const x = mirror * p[0] * v;
            const y = mid[i] + (p[1] - mid[i]) * v;
            const n = bladeNormal(x, y).multiplyScalar(side);
            const thick = cfg.underside ? (TH / 2) * (1 - 0.45 * v) * side : 0;
            return add(x, y, thick, n, v, kind);
          }),
        );
        for (let i = 0; i < rim.length - 1; i++)
          for (let j = 0; j < cols.length - 1; j++) b.quad(grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]);
      }
    };
    surface(cfg.cols, 1, 1);
    if (cfg.underside) {
      surface(cfg.cols, -1, 2); // same tessellation, or it pokes through the top
      for (const mirror of [1, -1]) {
        let prev: [number, number] | null = null;
        for (let i = 0; i < rim.length; i++) {
          const x = mirror * rim[i][0], y = rim[i][1];
          const outX = x - 0, outY = y - mid[i] || 0.001;
          const l = Math.hypot(outX, outY) || 1;
          const out = new THREE.Vector3(outX / l, outY / l, 0.45).normalize();
          const thick = (TH / 2) * 0.55;
          const top = add(x, y, thick, out, 1, 3);
          const bot = add(x, y, -thick, out, 1, 3);
          if (prev) b.quad(prev[0], top, bot, prev[1]);
          prev = [top, bot];
        }
      }
    }
  });

  // Stem: a gentle quadratic curve from the soil to the head.
  const sides = cfg ? cfg.stemSides : 3;
  const rings = cfg ? cfg.stemRings : 2;
  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(spec.bendX, H * 0.6, spec.bendZ);
  const curve = new THREE.QuadraticBezierCurve3(p0, p1, head);
  const frameA = new THREE.Vector3(), frameB = new THREE.Vector3();
  let prevRing: number[] | null = null;
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    const c = curve.getPoint(t);
    const tan = curve.getTangent(t);
    frameA.set(1, 0, 0).cross(tan).normalize();
    frameB.crossVectors(tan, frameA).normalize();
    const radius = (lod === 2 ? 0.0042 : 0.0036) * (1.25 - 0.4 * t);
    const ring: number[] = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const n = frameA.clone().multiplyScalar(Math.cos(a)).addScaledVector(frameB, Math.sin(a));
      ring.push(
        b.vertex(c.clone().addScaledVector(n, radius), n, { aLeaf: [0, 0, 0, 0], aMotion: [0, 0, 0, t], aHead: headArr }),
      );
    }
    if (prevRing) for (let s = 0; s < sides; s++) b.quad(prevRing[s], prevRing[(s + 1) % sides], ring[(s + 1) % sides], ring[s]);
    prevRing = ring;
  }
  // A small knot where the leaflets meet.
  if (lod === 0) {
    const top = b.vertex(head.clone().add(new THREE.Vector3(0, 0.0065, 0)), [0, 1, 0], {
      aLeaf: [0, 0, 0, 4], aMotion: [0, 0, 1, 1], aHead: headArr,
    });
    const ring: number[] = [];
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      ring.push(
        b.vertex(head.clone().add(new THREE.Vector3(Math.cos(a) * 0.0062, 0.002, Math.sin(a) * 0.0062)), [Math.cos(a) * 0.7, 0.7, Math.sin(a) * 0.7], {
          aLeaf: [0, 0, 0, 4], aMotion: [0, 0, 1, 1], aHead: headArr,
        }),
      );
    }
    for (let s = 0; s < 6; s++) b.tri(top, ring[s], ring[(s + 1) % 6]);
  }
  return b.build();
}
