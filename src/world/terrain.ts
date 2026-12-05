// Planet surface: radius as a function of direction. Deterministic.
import { makeNoise, Noise3 } from '../core/noise';
import { hashInts, Rng } from '../core/rng';
import { chord, cross, norm, randomDir, tangentBasis, V3 } from '../core/vec';

export const PLANET_R = 20;

export interface Landform {
  dir: V3;
  radius: number; // metres
  height: number; // metres, negative for hollows
}

export class Terrain {
  readonly landforms: Landform[] = [];
  private n1: Noise3;
  private n2: Noise3;
  private n3: Noise3;

  constructor(seed: number) {
    this.n1 = makeNoise(hashInts(seed, 11));
    this.n2 = makeNoise(hashInts(seed, 12));
    this.n3 = makeNoise(hashInts(seed, 13));
    const rng = new Rng(hashInts(seed, 14));
    for (let i = 0; i < 14; i++) {
      const hill = i < 8;
      this.landforms.push({
        dir: randomDir(() => rng.next()),
        radius: hill ? rng.range(3.5, 7) : rng.range(3, 5),
        height: hill ? rng.range(0.45, 1.15) : -rng.range(0.4, 0.8),
      });
    }
  }

  height(d: V3): number {
    let h =
      this.n1(d[0] * 1.6, d[1] * 1.6, d[2] * 1.6) * 0.55 +
      this.n2(d[0] * 3.4, d[1] * 3.4, d[2] * 3.4) * 0.22 +
      this.n3(d[0] * 9, d[1] * 9, d[2] * 9) * 0.045;
    for (const f of this.landforms) {
      const dist = chord(d, f.dir) * PLANET_R;
      if (dist < f.radius) {
        const w = 1 - (dist * dist) / (f.radius * f.radius);
        h += f.height * w * w;
      }
    }
    return h;
  }

  radius(d: V3): number {
    return PLANET_R + this.height(d);
  }

  point(d: V3, lift = 0): V3 {
    const r = this.radius(d) + lift;
    return [d[0] * r, d[1] * r, d[2] * r];
  }

  normal(d: V3, step = 0.25): V3 {
    const [t, b] = tangentBasis(d);
    const e = step / PLANET_R;
    const p = (u: number, v: number) =>
      this.point(norm([d[0] + t[0] * u + b[0] * v, d[1] + t[1] * u + b[1] * v, d[2] + t[2] * u + b[2] * v]));
    const a = p(e, 0), c = p(-e, 0), f = p(0, e), g = p(0, -e);
    const du: V3 = [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
    const dv: V3 = [f[0] - g[0], f[1] - g[1], f[2] - g[2]];
    let n = norm(cross(du, dv));
    if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0) n = [-n[0], -n[1], -n[2]];
    return n;
  }
}
