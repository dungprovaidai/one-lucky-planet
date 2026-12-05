// One planet, fully described by its seed.
import { CloverWorld } from './clovers';
import { Hints, makeHints } from './hints';
import { Layout, makeLayout } from './layout';
import { planetName, themeIndexFor, worldHash, WorldId } from './seed';
import { Terrain } from './terrain';
import { Theme, THEMES } from './themes';

export class World {
  readonly hash: number;
  readonly name: string;
  readonly theme: Theme;
  readonly terrain: Terrain;
  readonly layout: Layout;
  readonly clovers: CloverWorld;
  readonly hints: Hints;

  constructor(readonly id: WorldId, themeOverride?: number) {
    this.hash = worldHash(id.seed);
    this.name = planetName(id.seed);
    this.theme = THEMES[themeOverride ?? themeIndexFor(id.seed)];
    this.terrain = new Terrain(this.hash);
    this.layout = makeLayout(this.hash, this.terrain);
    this.clovers = new CloverWorld(this.hash, this.terrain, this.layout);
    this.hints = makeHints(this.hash, this.clovers.lucky.dir, this.layout, this.terrain);
  }
}
