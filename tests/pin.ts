// Records what a handful of seeds grow into. The tests compare against this, so a
// change here means old seeds now give different planets: bump GEN_VERSION, then
//   npx tsx tests/pin.ts
import { writeFileSync } from 'node:fs';
import { facts, PINNED_SEEDS } from './facts';

writeFileSync(new URL('./pinned.json', import.meta.url), JSON.stringify(PINNED_SEEDS.map(facts), null, 1) + '\n');
console.log(`pinned ${PINNED_SEEDS.length} planets`);
