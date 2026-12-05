// Four gentle levels of help. Every search region contains the clover and sits
// wholly inside the one before it.
import { hashInts, Rng } from '../core/rng';
import { chord, norm, offsetDir, randomDisc, V3 } from '../core/vec';
import { distM, Layout } from './layout';
import { PLANET_R, Terrain } from './terrain';

export interface Region { center: V3; radius: number } // radius in metres along the surface

export interface Hints { text: string; regions: [Region, Region, Region] } // levels 2, 3, 4

export const REGION_RADII = [10.5, 4.4, 1.35] as const;

export function makeHints(seed: number, target: V3, layout: Layout, terrain: Terrain): Hints {
  const rng = new Rng(hashInts(seed, 51));
  const next = () => rng.next();
  const regions: Region[] = [];
  for (const radius of REGION_RADII) {
    const prev = regions[regions.length - 1];
    let center: V3 | null = null;
    for (let i = 0; i < 400 && !center; i++) {
      const [u, v] = randomDisc(next);
      const c = offsetDir(target, u * radius * 0.7, v * radius * 0.7, PLANET_R);
      // Never centred on the plant itself, so a ring cannot give away the spot.
      const off = distM(c, target);
      if (off > radius * 0.75 || off < radius * 0.12) continue;
      if (prev && distM(c, prev.center) * 1.02 + radius > prev.radius * 0.98) continue;
      center = c;
    }
    if (!center) {
      // Fall back to a point between the clover and the previous centre.
      const k = prev ? Math.min(1, (radius * 0.5) / Math.max(1e-6, distM(target, prev.center))) : 0;
      center = prev
        ? norm([target[0] + (prev.center[0] - target[0]) * k, target[1] + (prev.center[1] - target[1]) * k, target[2] + (prev.center[2] - target[2]) * k])
        : target;
    }
    regions.push({ center, radius });
  }
  return { text: describe(target, layout, terrain), regions: regions as [Region, Region, Region] };
}

function describe(target: V3, layout: Layout, terrain: Terrain): string {
  const nearest = <T extends { dir: V3 }>(list: T[]) => {
    let best: T | null = null;
    let d = Infinity;
    for (const item of list) {
      const m = distM(item.dir, target);
      if (m < d) { d = m; best = item; }
    }
    return { item: best, d };
  };
  const clauses: string[] = [];

  const tree = nearest(layout.trees.filter((t) => t.kind !== 'bush'));
  if (tree.item && tree.d < 8) {
    const name = tree.item.kind === 'blossom' ? 'a tree in blossom' : 'a broad old tree';
    clauses.push(tree.d < tree.item.canopy + 0.6 ? `it rests beneath the branches of ${name}` : `${name} keeps watch not far from it`);
  }
  const rock = nearest(layout.rocks.filter((r) => r.size > 0.35));
  if (rock.item && rock.d < 3.2) clauses.push('a mossy stone sits close by');

  let ring = 0;
  for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7]]) {
    ring += terrain.height(offsetDir(target, u * 3.5, v * 3.5, PLANET_R));
  }
  const rise = terrain.height(target) - ring / 8;
  if (rise > 0.16) clauses.push('it grows on a gentle rise');
  else if (rise < -0.12) clauses.push('it hides down in a soft hollow');

  const flower = nearest(layout.flowers);
  if (flower.item && flower.d < 2.4) {
    const names = { puff: 'white clover blossoms', daisy: 'daisies', buttercup: 'buttercups', violet: 'little violets' };
    clauses.push(`${names[flower.item.kind]} nod nearby`);
  }
  if (chord(target, layout.stony) * PLANET_R < 12) clauses.push('the ground around it is stony');

  const far = distM(target, layout.spawn);
  if (clauses.length < 2) clauses.push(far > 30 ? 'it waits on the far side of the world from where you began' : 'it is closer to your first footsteps than you might think');
  if (clauses.length < 2) clauses.push('it keeps to open meadow');

  const [a, b] = clauses;
  return `${a[0].toUpperCase()}${a.slice(1)}, and ${b}.`;
}
