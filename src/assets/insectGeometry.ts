// Small creatures, modelled with soft forms and painted vertex colours.
import * as THREE from 'three';
import { GeoBuilder } from './geo';

const make = () => new GeoBuilder({ aColor: 3, aInfo: 2 }); // info: glow, pattern coordinate
const col = (hex: string) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

function blob(
  b: GeoBuilder, centre: [number, number, number], radii: [number, number, number], colour: (n: THREE.Vector3) => string, detail = 12,
) {
  const g = new THREE.SphereGeometry(1, detail, Math.max(6, Math.round(detail * 0.7)));
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...centre), new THREE.Quaternion(), new THREE.Vector3(...radii));
  b.merge(g, m, (_, n) => ({ aColor: col(colour(n)), aInfo: [0, 0] }));
  g.dispose();
}

function rod(b: GeoBuilder, from: [number, number, number], to: [number, number, number], r: number, colour: string) {
  const a = new THREE.Vector3(...from), c = new THREE.Vector3(...to);
  const d = c.clone().sub(a);
  const g = new THREE.CylinderGeometry(r * 0.7, r, d.length(), 4, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  const m = new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), q, new THREE.Vector3(1, 1, 1));
  b.merge(g, m, () => ({ aColor: col(colour), aInfo: [0, 0] }));
  g.dispose();
}

/** Insects face +Z. Sizes are metres. */
export function ladybugGeometry(): THREE.BufferGeometry {
  const b = make();
  const dome = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const spots: [number, number, number, number][] = [
    [0.55, 0.65, 0.15, 0.3], [-0.55, 0.65, 0.15, 0.3], [0.62, 0.5, -0.55, 0.25], [-0.62, 0.5, -0.55, 0.25], [0, 0.88, -0.45, 0.2],
  ];
  const m = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.004, -0.001), new THREE.Quaternion(), new THREE.Vector3(0.0115, 0.0092, 0.0138));
  b.merge(dome, m, (p) => {
    let c = '#e8463a';
    for (const [x, y, z, r] of spots) if (p.distanceTo(new THREE.Vector3(x, y, z).normalize()) < r) c = '#2b2036';
    if (Math.abs(p.x) < 0.045) c = '#3a2440';
    return { aColor: col(c), aInfo: [0, 0] };
  });
  dome.dispose();
  blob(b, [0, 0.005, 0.0132], [0.0072, 0.0058, 0.0052], () => '#2b2036', 12);
  for (const s of [-1, 1]) {
    blob(b, [s * 0.0043, 0.0088, 0.0152], [0.0017, 0.0017, 0.0014], () => '#fff6e8', 6);
    rod(b, [s * 0.003, 0.008, 0.017], [s * 0.008, 0.012, 0.023], 0.0005, '#2b2036');
    for (const z of [-0.007, 0.001, 0.009]) {
      rod(b, [s * 0.007, 0.004, z], [s * 0.0145, -0.0005, z + z * 0.25], 0.0008, '#2b2036');
    }
  }
  return b.build();
}

export function beeBodyGeometry(): THREE.BufferGeometry {
  const b = make();
  blob(b, [0, 0, -0.006], [0.0135, 0.013, 0.0175], (n) => (Math.floor((n.z + 1) * 3.1) % 2 === 0 ? '#ffc93c' : '#4a3240'), 20);
  blob(b, [0, 0.001, 0.0095], [0.0105, 0.0105, 0.0095], () => '#f5b53a', 14);
  blob(b, [0, 0.0005, 0.02], [0.0082, 0.0078, 0.007], () => '#4a3240', 12);
  for (const s of [-1, 1]) {
    blob(b, [s * 0.0058, 0.002, 0.0238], [0.0028, 0.0036, 0.0028], () => '#241a2c', 8);
    rod(b, [s * 0.003, 0.006, 0.023], [s * 0.008, 0.015, 0.031], 0.0006, '#2b2036');
    for (const z of [-0.004, 0.004, 0.011]) rod(b, [s * 0.006, -0.008, z], [s * 0.01, -0.017, z], 0.0008, '#3a2838');
  }
  return b.build();
}

export function butterflyBodyGeometry(): THREE.BufferGeometry {
  const b = make();
  blob(b, [0, 0, -0.012], [0.0032, 0.0032, 0.018], () => '#6a4a52', 8);
  blob(b, [0, 0.001, 0.007], [0.0048, 0.0048, 0.008], () => '#7a5660', 8);
  blob(b, [0, 0.002, 0.017], [0.0045, 0.0045, 0.0045], () => '#5a3c48', 8);
  for (const s of [-1, 1]) {
    rod(b, [s * 0.002, 0.004, 0.019], [s * 0.011, 0.018, 0.037], 0.0004, '#5a3c48');
    blob(b, [s * 0.011, 0.018, 0.037], [0.0015, 0.0015, 0.0015], () => '#5a3c48', 5);
  }
  return b.build();
}

/** Flat wing from an outline; aInfo.y runs 0 at the root to 1 at the margin. */
function wing(b: GeoBuilder, outline: [number, number][], root: [number, number], rings: number[]) {
  const rows = rings.map((t) =>
    outline.map(([x, z]) =>
      b.vertex([root[0] + (x - root[0]) * t, 0, root[1] + (z - root[1]) * t], [0, 1, 0], { aColor: [1, 1, 1], aInfo: [0, t] }),
    ),
  );
  for (let r = 0; r < rows.length - 1; r++)
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      b.quad(rows[r][i], rows[r][j], rows[r + 1][j], rows[r + 1][i]);
    }
}

function smooth(points: [number, number][], n: number): [number, number][] {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.6);
  return curve.getPoints(n).slice(0, n).map((p) => [p.x, p.z]);
}

/** Right-hand wings; the left side is a mirrored copy. */
export function butterflyWingGeometry(): THREE.BufferGeometry {
  const b = make();
  wing(b, smooth([[0.002, 0.012], [0.026, 0.038], [0.056, 0.044], [0.062, 0.026], [0.046, 0.004], [0.004, 0]], 24), [0.002, 0.006], [0.02, 0.45, 0.78, 1]);
  wing(b, smooth([[0.002, 0.002], [0.034, 0], [0.047, -0.018], [0.032, -0.038], [0.012, -0.032], [0.001, -0.008]], 20), [0.002, -0.004], [0.02, 0.45, 0.78, 1]);
  return b.build();
}

export function insectWingGeometry(length: number, width: number): THREE.BufferGeometry {
  const b = make();
  const pts: [number, number][] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    pts.push([(Math.cos(a) * 0.5 + 0.5) * length, Math.sin(a) * width * 0.5 * (0.7 + 0.3 * (Math.cos(a) * 0.5 + 0.5))]);
  }
  wing(b, pts, [length * 0.4, 0], [0.02, 0.6, 1]);
  return b.build();
}

export function dragonflyBodyGeometry(): THREE.BufferGeometry {
  const b = make();
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const r = 0.0048 * (1 - t * 0.42);
    blob(b, [0, 0, -0.004 - i * 0.0062], [r, r, 0.0068], () => (i % 3 === 2 ? '#2f6c94' : '#52bcc4'), 8);
  }
  blob(b, [0, 0.001, 0.006], [0.0085, 0.0085, 0.012], () => '#4aa8b8', 12);
  blob(b, [0, 0.001, 0.021], [0.0072, 0.0065, 0.0065], () => '#36739a', 10);
  for (const s of [-1, 1]) {
    blob(b, [s * 0.0062, 0.0035, 0.023], [0.0056, 0.0056, 0.0056], () => '#8ee0cc', 10);
    for (const z of [0, 0.008, 0.015]) rod(b, [s * 0.004, -0.006, z], [s * 0.012, -0.018, z + 0.004], 0.0007, '#2f5870');
  }
  return b.build();
}
