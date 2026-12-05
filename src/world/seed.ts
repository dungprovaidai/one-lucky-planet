// Seeds, daily planets and planet names.
import { hashString, Rng } from '../core/rng';
import { THEMES } from './themes';

/** Bump when world generation changes; it is part of every world hash. */
export const GEN_VERSION = 1;

export type SeedKind = 'daily' | 'random' | 'custom';

export interface WorldId {
  seed: string; // what the player sees and types
  kind: SeedKind;
  date?: string; // YYYY-MM-DD for daily planets
}

/** First day that has a daily planet in the archive. */
export const ARCHIVE_EPOCH = '2026-01-01';

export function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dailySeed(date: string): string {
  return String(100000 + (hashString(`daily|${date}`) % 900000));
}

export function dailyWorld(date: string): WorldId {
  return { seed: dailySeed(date), kind: 'daily', date };
}

export function randomWorld(): WorldId {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return { seed: String(100000 + (buf[0] % 900000)), kind: 'random' };
}

export function normaliseSeed(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 32);
}

/** The world itself depends only on the seed text and the generator version. */
export function worldHash(seed: string): number {
  return hashString(`olp|v${GEN_VERSION}|${normaliseSeed(seed)}`);
}

export function themeIndexFor(seed: string): number {
  return hashString(`theme|v${GEN_VERSION}|${normaliseSeed(seed)}`) % THEMES.length;
}

const ADJ = [
  'Little', 'Quiet', 'Drowsy', 'Honey', 'Pebble', 'Willow', 'Marigold', 'Gentle', 'Sleepy', 'Dapple',
  'Butter', 'Velvet', 'Hazel', 'Peach', 'Misty', 'Clement', 'Thistle', 'Plum', 'Lantern', 'Mellow',
];
const NOUN = [
  'Hollow', 'Meadow', 'Mere', 'Orchard', 'Dell', 'Haven', 'Knoll', 'Garden', 'Glade', 'Wisp',
  'Drift', 'Nook', 'Rise', 'Bloom', 'Hush', 'Acre', 'Pocket', 'Lea', 'Burrow', 'Reverie',
];

export function planetName(seed: string): string {
  const rng = new Rng(hashString(`name|v${GEN_VERSION}|${normaliseSeed(seed)}`));
  return `${rng.pick(ADJ)} ${rng.pick(NOUN)}`;
}
