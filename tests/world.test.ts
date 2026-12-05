// World generation checks across many seeds. Run: npm run test:world
//   SEEDS=500 npm run test:world   for a longer sweep
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chord } from '../src/core/vec';
import { CHUNK_COUNT, CloverWorld, keyChunk, keyIndex, LUCKY_VARIANT, STRIDE } from '../src/world/clovers';
import { REGION_RADII } from '../src/world/hints';
import { distM } from '../src/world/layout';
import { ARCHIVE_EPOCH, dailySeed, dailyWorld, normaliseSeed, themeIndexFor, todayKey, worldHash } from '../src/world/seed';
import { PLANET_R } from '../src/world/terrain';
import { THEMES } from '../src/world/themes';
import { World } from '../src/world/world';
import { Save, Store } from '../src/save/save';
import { facts, PINNED_SEEDS } from './facts';

const SEEDS = Number(process.env.SEEDS ?? 120);
const FULL = Number(process.env.FULL ?? 24); // seeds whose every plant is examined

function fingerprint(world: World, everyChunk: boolean): string {
  const h = createHash('sha256');
  const L = world.layout;
  h.update(JSON.stringify([world.name, world.theme.id, L.spawn, L.trees, L.rocks, L.flowers.length, world.clovers.lucky, world.hints]));
  for (let c = 0; c < CHUNK_COUNT; c += everyChunk ? 1 : 17) {
    const { data, count } = world.clovers.chunk(c);
    h.update(new Uint8Array(data.buffer, 0, count * STRIDE * 4));
  }
  return h.digest('hex');
}

let worst = { spawnToLucky: Infinity, clear: Infinity, cover: 0 };
const themeCount = new Array(THEMES.length).fill(0);
let totalPlants = 0;

const t0 = Date.now();
for (let n = 0; n < SEEDS; n++) {
  const seed = n % 4 === 3 ? `word-seed-${n}` : String(100000 + n * 7919);
  const world = new World({ seed, kind: 'custom' });
  const { lucky } = world.clovers;
  const label = `seed ${seed}`;
  themeCount[themeIndexFor(seed)]++;

  // The lucky plant exists and is a four-leaf.
  const home = world.clovers.chunk(keyChunk(lucky.key));
  assert.ok(keyIndex(lucky.key) < home.count, `${label}: lucky index out of range`);
  assert.equal(home.data[keyIndex(lucky.key) * STRIDE + 10], LUCKY_VARIANT, `${label}: lucky is not four-leaved`);

  // Exactly one four-leaf on the whole planet.
  if (n < FULL) {
    let fours = 0;
    for (let c = 0; c < CHUNK_COUNT; c++) {
      const { data, count } = world.clovers.chunk(c);
      totalPlants += count;
      assert.ok(count < 1024, `${label}: chunk ${c} overflows the key space`);
      for (let i = 0; i < count; i++) {
        const variant = data[i * STRIDE + 10];
        assert.ok(variant >= 0 && variant <= LUCKY_VARIANT, `${label}: unknown variant`);
        if (variant === LUCKY_VARIANT) fours++;
      }
    }
    assert.equal(fours, 1, `${label}: ${fours} four-leaf clovers`);
  }

  // Reachable: clear of trunks and boulders, with room to kneel beside it.
  for (const t of world.layout.trees) {
    const gap = distM(t.dir, lucky.dir) - t.trunk;
    assert.ok(gap > 0.05, `${label}: lucky is inside a trunk`);
    worst.clear = Math.min(worst.clear, gap);
  }
  for (const r of world.layout.rocks) {
    const gap = distM(r.dir, lucky.dir) - r.size * 0.86;
    assert.ok(gap > 0, `${label}: lucky is under a rock`);
    worst.clear = Math.min(worst.clear, gap);
  }
  // Not hidden underneath a taller neighbour's leaves.
  const head = 0.095 * home.data[keyIndex(lucky.key) * STRIDE + 8] * home.data[keyIndex(lucky.key) * STRIDE + 7];
  let covering = 0;
  for (let i = 0; i < home.count; i++) {
    if (i === keyIndex(lucky.key)) continue;
    const o = i * STRIDE;
    const d = Math.hypot(home.data[o] - lucky.pos[0], home.data[o + 1] - lucky.pos[1], home.data[o + 2] - lucky.pos[2]);
    const other = 0.095 * home.data[o + 8] * home.data[o + 7];
    if (d < 0.05 && other > head + 0.012) covering++;
  }
  assert.equal(covering, 0, `${label}: lucky is covered by ${covering} neighbours`);

  // Spawn is valid and not on top of the answer.
  for (const t of world.layout.trees) assert.ok(distM(t.dir, world.layout.spawn) > t.trunk + 0.5, `${label}: spawn in tree`);
  for (const r of world.layout.rocks) if (r.solid) assert.ok(distM(r.dir, world.layout.spawn) > r.size + 0.3, `${label}: spawn in rock`);
  const s = world.layout.spawn, f = world.layout.spawnForward;
  assert.ok(Math.abs(Math.hypot(...s) - 1) < 1e-6 && Math.abs(Math.hypot(...f) - 1) < 1e-6, `${label}: spawn vectors`);
  assert.ok(Math.abs(s[0] * f[0] + s[1] * f[1] + s[2] * f[2]) < 1e-6, `${label}: spawn heading not tangent`);
  const far = distM(s, lucky.dir);
  assert.ok(far > 6, `${label}: lucky is ${far.toFixed(1)} m from spawn`);
  worst.spawnToLucky = Math.min(worst.spawnToLucky, far);

  // Hints: every region holds the clover and sits within the one before.
  const regions = world.hints.regions;
  regions.forEach((region, i) => {
    assert.equal(region.radius, REGION_RADII[i]);
    assert.ok(distM(region.center, lucky.dir) <= region.radius, `${label}: hint ${i + 2} misses the clover`);
    assert.ok(distM(region.center, lucky.dir) > 0.02, `${label}: hint ${i + 2} is centred on the plant`);
    if (i > 0) {
      const prev = regions[i - 1];
      assert.ok(distM(region.center, prev.center) + region.radius <= prev.radius + 1e-6, `${label}: hint ${i + 2} is not nested`);
    }
  });
  assert.ok(world.hints.text.length > 20 && /\.$/.test(world.hints.text), `${label}: hint text`);

  // Terrain stays gentle enough to walk.
  for (let k = 0; k < 40; k++) {
    const a = k * 2.39996, z = 1 - (2 * k + 1) / 40, q = Math.sqrt(1 - z * z);
    const radius = world.terrain.radius([Math.cos(a) * q, z, Math.sin(a) * q]);
    assert.ok(Math.abs(radius - PLANET_R) < 2.5, `${label}: terrain radius ${radius}`);
  }
}
console.log(`ok  ${SEEDS} seeds: lucky clover four-leaved, accessible, uncovered; spawns valid; hints nested`);
console.log(`ok  ${FULL} planets examined plant by plant: exactly one four-leaf each (${Math.round(totalPlants / FULL).toLocaleString()} plants on average)`);
console.log(`    nearest lucky-to-spawn ${worst.spawnToLucky.toFixed(1)} m, tightest obstacle gap ${worst.clear.toFixed(2)} m`);
console.log(`    theme spread: ${THEMES.map((t, i) => `${t.id} ${themeCount[i]}`).join(', ')}`);

// Determinism: the same seed gives byte-identical worlds, whatever the order of
// chunk generation, and different seeds give different ones.
for (let n = 0; n < 6; n++) {
  const seed = String(123456 + n * 991);
  const a = new World({ seed, kind: 'daily', date: '2026-01-01' });
  const b = new World({ seed: `  ${seed} `, kind: 'custom' });
  for (let c = CHUNK_COUNT - 1; c >= 0; c -= 5) b.clovers.chunk(c);
  assert.equal(fingerprint(a, true), fingerprint(b, true), `seed ${seed} is not deterministic`);
  const other = new World({ seed: `${seed}x`, kind: 'custom' });
  assert.notEqual(fingerprint(a, false), fingerprint(other, false));
  const fresh = new CloverWorld(a.hash, a.terrain, a.layout);
  assert.deepEqual(fresh.lucky, a.clovers.lucky);
}
console.log('ok  determinism: same seed, same planet, in any generation order');

// Pinned planets: these must not drift without a new GEN_VERSION.
const pinned = JSON.parse(readFileSync(new URL('./pinned.json', import.meta.url), 'utf8'));
assert.deepEqual(JSON.parse(JSON.stringify(PINNED_SEEDS.map(facts))), pinned, 'generation changed: bump GEN_VERSION and run tests/pin.ts');
console.log(`ok  ${pinned.length} pinned planets unchanged`);

// Daily seeds.
assert.equal(dailySeed('2026-12-05'), dailyWorld('2026-12-05').seed);
assert.match(dailySeed(ARCHIVE_EPOCH), /^\d{6}$/);
assert.notEqual(dailySeed('2026-12-05'), dailySeed('2026-12-06'));
assert.match(todayKey(new Date(2026, 0, 9, 23, 59)), /^2026-01-09$/);
assert.equal(normaliseSeed('  Honey   BEE '), 'honey bee');
assert.equal(worldHash('Honey Bee'), worldHash('honey bee'));
console.log('ok  daily and custom seeds');

// Saving: one reward per planet, restoration, damaged data, full storage.
const memory = new Map<string, string>();
const store: Store = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) };
const entry = {
  seed: '784392', kind: 'custom' as const, planet: 'Willow Acre', theme: 'golden-dream', foundAt: '2026-12-05T10:00:00.000Z',
  image: 'data:image/webp;base64,AAAA', photo: 'data:image/jpeg;base64,BBBB', plant: { scale: 1, height: 1, colour: 0.5, quat: [0, 0, 0, 1] as [number, number, number, number], key: 5 },
};
const one = new Save(store);
one.setHintLevel('784392', 2);
one.setHintLevel('784392', 1);
assert.equal(one.progress('784392').hintLevel, 2);
assert.equal(one.collect(entry).isNew, true);
assert.equal(one.collect({ ...entry, foundAt: '2027-01-01T00:00:00.000Z' }).isNew, false);
one.setNote(one.journal()[0].id, 'by the old tree');
one.updateSettings({ music: 0.1, quality: 'low' });
const two = new Save(store);
assert.equal(two.journal().length, 1);
assert.equal(two.journal()[0].note, 'by the old tree');
assert.equal(two.progress('784392').found, true);
assert.equal(two.progress('784392').hintLevel, 2);
assert.equal(two.progress('111111').found, false);
assert.equal(two.settings.music, 0.1);
assert.equal(two.settings.quality, 'low');
memory.set('one-lucky-planet:save:v1', '{not json');
assert.equal(new Save(store).journal().length, 0);
memory.set('one-lucky-planet:save:v1', JSON.stringify({ v: 1, settings: { music: 99, fov: 'wide', quality: 'ultra' }, journal: [null, 5] }));
const odd = new Save(store);
assert.equal(odd.settings.music, 1);
assert.equal(odd.settings.fov, 68);
assert.equal(odd.settings.quality, 'auto');
assert.equal(odd.journal().length, 0);
let room = 700;
const small = new Map<string, string>();
const tight: Store = {
  getItem: (k) => small.get(k) ?? null,
  setItem: (k, v) => { if (v.length > room) throw new Error('full'); small.set(k, v); },
};
room = 100000;
const three = new Save(tight);
three.collect({ ...entry, photo: 'x'.repeat(3000) });
room = 3000;
three.collect({ ...entry, seed: 'second', foundAt: '2026-12-06T10:00:00.000Z', photo: 'y'.repeat(200) });
const four = new Save(tight);
assert.equal(four.journal().length, 2, 'finds survive a full store');
assert.equal(four.entry('784392')!.photo, undefined, 'the oldest photo gives way first');
const none = new Save(null);
assert.equal(none.persistent, false);
assert.equal(none.collect(entry).isNew, true);
assert.equal(none.progress('784392').found, true);
console.log('ok  saves: single reward, restored after reload, tolerant of damage and full or missing storage');
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
