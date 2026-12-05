// Everything the game remembers, kept in this browser only. If storage is not
// available (private windows, sandboxes) it is held in memory for the visit.
import { GEN_VERSION, normaliseSeed, SeedKind } from '../world/seed';

export type QualityChoice = 'auto' | 'low' | 'medium' | 'high';

export interface Settings {
  quality: QualityChoice;
  adaptive: boolean;
  music: number;
  ambience: number;
  effects: number;
  sensitivity: number;
  walkSpeed: number;
  fov: number;
  headBob: boolean;
  invertY: boolean;
  reduceMotion: boolean;
  crosshair: boolean;
  hideUI: boolean;
}

export interface PlantLook { scale: number; height: number; colour: number; quat: [number, number, number, number]; key: number }

export interface JournalEntry {
  id: string;
  seed: string;
  kind: SeedKind;
  date?: string;
  planet: string;
  theme: string;
  foundAt: string; // ISO timestamp
  note: string;
  image: string; // data URL of this particular plant
  photo?: string; // the plant where it grew
  stamp?: string; // the planet from afar
  plant: PlantLook;
}

export interface Progress { hintLevel: number; found: boolean }

interface SaveData {
  v: 1;
  settings: Settings;
  journal: JournalEntry[];
  progress: Record<string, Progress>;
  seenHelp: boolean;
}

const KEY = 'one-lucky-planet:save:v1';

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto',
  adaptive: true,
  music: 0.55,
  ambience: 0.75,
  effects: 0.8,
  sensitivity: 1,
  walkSpeed: 1,
  fov: 68,
  headBob: true,
  invertY: false,
  reduceMotion: false,
  crosshair: true,
  hideUI: false,
};

export const progressKey = (seed: string) => `g${GEN_VERSION}:${normaliseSeed(seed)}`;

export interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void }

export class Save {
  private data: SaveData;
  /** False when the browser refuses to keep anything. */
  persistent = true;
  onTrouble: (() => void) | null = null;

  constructor(private store: Store | null = safeStorage()) {
    this.data = this.load();
  }

  private load(): SaveData {
    const reducedByDefault = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fresh: SaveData = {
      v: 1,
      settings: { ...DEFAULT_SETTINGS, reduceMotion: reducedByDefault, headBob: !reducedByDefault },
      journal: [],
      progress: {},
      seenHelp: false,
    };
    if (!this.store) {
      this.persistent = false;
      return fresh;
    }
    try {
      const raw = this.store.getItem(KEY);
      if (!raw) return fresh;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (parsed.v !== 1) return fresh;
      return {
        v: 1,
        settings: { ...fresh.settings, ...sanitise(parsed.settings) },
        journal: Array.isArray(parsed.journal) ? parsed.journal.filter((e) => e && typeof e.id === 'string' && typeof e.seed === 'string') : [],
        progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
        seenHelp: !!parsed.seenHelp,
      };
    } catch {
      return fresh;
    }
  }

  private write() {
    if (!this.store) return;
    for (;;) {
      try {
        this.store.setItem(KEY, JSON.stringify(this.data));
        this.persistent = true;
        return;
      } catch {
        // Full: let the oldest snapshots go, but never the finds themselves.
        const old = [...this.data.journal].sort((a, b) => a.foundAt.localeCompare(b.foundAt)).find((e) => e.photo || e.stamp);
        if (old) {
          delete old.photo;
          delete old.stamp;
          continue;
        }
        if (this.persistent) {
          this.persistent = false;
          this.onTrouble?.();
        }
        return;
      }
    }
  }

  get settings(): Settings {
    return this.data.settings;
  }

  updateSettings(patch: Partial<Settings>) {
    Object.assign(this.data.settings, patch);
    this.write();
  }

  get seenHelp() {
    return this.data.seenHelp;
  }

  markHelpSeen() {
    this.data.seenHelp = true;
    this.write();
  }

  progress(seed: string): Progress {
    const p = this.data.progress[progressKey(seed)];
    const found = !!this.entry(seed) || !!p?.found;
    return { hintLevel: Math.min(4, Math.max(0, p?.hintLevel ?? 0)), found };
  }

  setHintLevel(seed: string, level: number) {
    const p = this.progress(seed);
    this.data.progress[progressKey(seed)] = { found: p.found, hintLevel: Math.max(p.hintLevel, level) };
    this.write();
  }

  entry(seed: string): JournalEntry | undefined {
    const id = progressKey(seed);
    return this.data.journal.find((e) => e.id === id);
  }

  /** Newest first. */
  journal(): JournalEntry[] {
    return [...this.data.journal].sort((a, b) => b.foundAt.localeCompare(a.foundAt));
  }

  /** Record a find. A planet only ever gives its clover once. */
  collect(entry: Omit<JournalEntry, 'id' | 'note'>): { entry: JournalEntry; isNew: boolean } {
    const existing = this.entry(entry.seed);
    if (existing) return { entry: existing, isNew: false };
    const full: JournalEntry = { ...entry, id: progressKey(entry.seed), note: '' };
    this.data.journal.push(full);
    const p = this.data.progress[full.id];
    this.data.progress[full.id] = { hintLevel: p?.hintLevel ?? 0, found: true };
    this.write();
    return { entry: full, isNew: true };
  }

  setNote(id: string, note: string) {
    const e = this.data.journal.find((x) => x.id === id);
    if (e) {
      e.note = note.slice(0, 600);
      this.write();
    }
  }
}

function safeStorage(): Store | null {
  try {
    const s = window.localStorage;
    const probe = `${KEY}:probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/** Accept only settings of the right shape, within sensible ranges. */
function sanitise(raw: unknown): Partial<Settings> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object') return out as Partial<Settings>;
  const ranges: Record<string, [number, number]> = {
    music: [0, 1], ambience: [0, 1], effects: [0, 1], sensitivity: [0.2, 2.5], walkSpeed: [0.6, 1.6], fov: [55, 90],
  };
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const def = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[k];
    if (def === undefined || typeof v !== typeof def) continue;
    if (k === 'quality' && !['auto', 'low', 'medium', 'high'].includes(v as string)) continue;
    const range = ranges[k];
    out[k] = range ? Math.min(range[1], Math.max(range[0], v as number)) : v;
  }
  return out as Partial<Settings>;
}
