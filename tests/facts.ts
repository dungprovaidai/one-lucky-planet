import { World } from '../src/world/world';

export const PINNED_SEEDS = ['784392', '111111', 'honey bee', '424242', 'lucky day', '900001'];

export function facts(seed: string) {
  const w = new World({ seed, kind: 'custom' });
  return { seed, name: w.name, theme: w.theme.id, lucky: w.clovers.lucky.key, at: w.clovers.lucky.dir, spawn: w.layout.spawn, hints: w.hints };
}
