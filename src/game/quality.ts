// How finely the world is drawn. Nothing here can change where anything grows.
import type { CloverQuality } from '../entities/cloverField';
import type { Engine } from '../render/engine';
import type { QualityChoice } from '../save/save';
import type { Stage } from './stage';

export type Level = 'low' | 'medium' | 'high';

interface Preset {
  pixelRatio: number;
  samples: number;
  shadow: number;
  clovers: CloverQuality;
  detail: number;
  particles: number;
  clouds: number;
  bloom: boolean;
}

export const PRESETS: Record<Level, Preset> = {
  low: { pixelRatio: 1, samples: 0, shadow: 1024, clovers: { near: 1.05, mid: 2.7, far: 7.5, farKeep: 0.65, castShadows: false }, detail: 4.5, particles: 0.45, clouds: 0.7, bloom: false },
  medium: { pixelRatio: 1.25, samples: 2, shadow: 1536, clovers: { near: 1.45, mid: 3.8, far: 9.5, farKeep: 0.88, castShadows: true }, detail: 6, particles: 0.8, clouds: 1, bloom: true },
  high: { pixelRatio: 1.6, samples: 4, shadow: 2048, clovers: { near: 1.9, mid: 5, far: 12.5, farKeep: 1, castShadows: true }, detail: 8, particles: 1, clouds: 1, bloom: true },
};

const ORDER: Level[] = ['low', 'medium', 'high'];

export class Quality {
  level: Level = 'medium';
  private choice: QualityChoice = 'auto';
  private adaptive = true;
  private ceiling: Level = 'high';
  private average = 16;
  private slow = 0;
  private fast = 0;
  private settle = 3;
  fps = 60;

  constructor(private engine: Engine, private stage: Stage, private onResize: () => void) {}

  /** A first guess for 'auto', refined by measured frame times. */
  private firstGuess(): Level {
    const gl = this.engine.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|software/i.test(name)) {
      this.ceiling = 'low';
      return 'low';
    }
    if (matchMedia('(pointer: coarse)').matches) {
      this.ceiling = 'medium';
      return 'low';
    }
    this.ceiling = 'high';
    return 'medium';
  }

  set(choice: QualityChoice, adaptive: boolean) {
    const changed = choice !== this.choice || adaptive !== this.adaptive;
    this.choice = choice;
    this.adaptive = adaptive;
    if (changed || !this.applied) {
      this.engine.renderScale = 1;
      this.apply(choice === 'auto' ? this.firstGuess() : choice);
    }
  }

  private applied = false;

  private apply(level: Level) {
    this.applied = true;
    this.level = level;
    const p = PRESETS[level];
    const e = this.engine;
    e.maxPixelRatio = p.pixelRatio;
    e.samples = p.samples;
    e.bloomEnabled = p.bloom;
    e.setShadowQuality(p.shadow);
    this.stage.clovers.setQuality(p.clovers);
    this.stage.scenery.detailDistance = p.detail;
    this.stage.particles.density = p.particles;
    this.stage.cloudDensity = p.clouds;
    this.onResize();
    this.settle = 3;
    this.slow = this.fast = 0;
  }

  /** Watch the frame rate and give way gracefully. */
  frame(seconds: number) {
    if (seconds > 0.5) return; // a hidden tab or a long load, not a slow frame
    this.average += (seconds * 1000 - this.average) * 0.05;
    this.fps = 1000 / this.average;
    if (this.settle > 0) {
      this.settle -= seconds;
      return;
    }
    if (!this.adaptive) return;
    this.slow = this.average > 25 ? this.slow + seconds : 0;
    this.fast = this.average < 17.5 ? this.fast + seconds : 0;
    const scale = this.engine.renderScale;
    if (this.slow > 2.5) {
      const i = ORDER.indexOf(this.level);
      if (scale > 0.78) this.rescale(scale - 0.12);
      else if (this.choice === 'auto' && i > 0) {
        this.ceiling = ORDER[i - 1];
        this.apply(ORDER[i - 1]);
      } else if (scale > 0.56) this.rescale(scale - 0.12);
    } else if (this.fast > 8) {
      const i = ORDER.indexOf(this.level);
      if (scale < 0.99) this.rescale(Math.min(1, scale + 0.12));
      else if (this.choice === 'auto' && i < ORDER.indexOf(this.ceiling)) this.apply(ORDER[i + 1]);
      this.fast = 0;
    }
  }

  private rescale(s: number) {
    this.engine.renderScale = s;
    this.onResize();
    this.settle = 2;
    this.slow = this.fast = 0;
  }
}
