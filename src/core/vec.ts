// Tiny deterministic vector helpers for world generation (sqrt and arithmetic only).

export type V3 = [number, number, number];

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3) => Math.sqrt(dot(a, a));
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Straight-line distance between two unit directions (chord). Monotonic with arc angle. */
export const chord = (a: V3, b: V3) => len(sub(a, b));

/** Two unit tangents at direction n. */
export function tangentBasis(n: V3): [V3, V3] {
  const helper: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const t = norm(cross(helper, n));
  const b = cross(n, t);
  return [t, b];
}

/** Uniform random direction by rejection sampling (no trigonometry). */
export function randomDir(next: () => number): V3 {
  for (;;) {
    const x = next() * 2 - 1;
    const y = next() * 2 - 1;
    const z = next() * 2 - 1;
    const l2 = x * x + y * y + z * z;
    if (l2 > 0.04 && l2 <= 1) {
      const l = Math.sqrt(l2);
      return [x / l, y / l, z / l];
    }
  }
}

/** Random point in the unit disc. */
export function randomDisc(next: () => number): [number, number] {
  for (;;) {
    const x = next() * 2 - 1;
    const y = next() * 2 - 1;
    if (x * x + y * y <= 1) return [x, y];
  }
}

/** Move from direction n by (u, v) metres along its tangent basis on a sphere of radius r. */
export function offsetDir(n: V3, u: number, v: number, r: number): V3 {
  const [t, b] = tangentBasis(n);
  return norm([
    n[0] + (t[0] * u + b[0] * v) / r,
    n[1] + (t[1] * u + b[1] * v) / r,
    n[2] + (t[2] * u + b[2] * v) / r,
  ]);
}
