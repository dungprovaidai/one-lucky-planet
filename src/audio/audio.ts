// All sound is synthesised here as it plays: no recordings, nothing to license.
// Wind and leaves follow the same breeze that moves the vegetation.
import type { Theme } from '../world/themes';

export interface Listener { x: number; y: number; z: number; fx: number; fy: number; fz: number; ux: number; uy: number; uz: number }
export interface Buzzer { pos: { x: number; y: number; z: number }; kind: 'bee' | 'dragonfly'; speed: number }
export interface Volumes { music: number; ambience: number; effects: number }

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

interface Voice { gain: GainNode; panner: PannerNode; osc: OscillatorNode; lfo: OscillatorNode; filter: BiquadFilterNode }

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private ambience!: GainNode;
  private effects!: GainNode;
  private hush!: GainNode; // ducks ambience and music during quiet moments
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private leafGain!: GainNode;
  private noise!: AudioBuffer;
  private voices: Voice[] = [];
  private volumes: Volumes = { music: 0.55, ambience: 0.75, effects: 0.8 };
  private theme: Theme | null = null;
  private nextCall = 2;
  private nextMusic = 5;
  private phraseLeft = 0;
  private lastDegree = 2;
  private quiet = 0;

  /** Browsers only allow sound after a gesture; call this from one. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    this.build();
    this.setVolumes(this.volumes);
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get running() {
    return this.ctx?.state === 'running';
  }

  private build() {
    const ctx = this.ctx!;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(limiter);

    this.hush = ctx.createGain();
    this.hush.connect(this.master);
    this.music = ctx.createGain();
    this.music.connect(this.hush);
    this.ambience = ctx.createGain();
    this.ambience.connect(this.hush);
    this.effects = ctx.createGain();
    this.effects.connect(this.master);

    // A soft, airy room made from decaying noise.
    const len = Math.floor(ctx.sampleRate * 2.8);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      let low = 0;
      for (let i = 0; i < len; i++) {
        low += (Math.random() * 2 - 1 - low) * 0.5;
        d[i] = low * Math.pow(1 - i / len, 3.2);
      }
    }
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.7;
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.master);

    const n = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = n;

    // Wind: soft brown noise through a moving filter.
    const brown = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const b = brown.getChannelData(0);
    let acc = 0;
    for (let i = 0; i < b.length; i++) {
      acc = (acc + (Math.random() * 2 - 1) * 0.02) / 1.02;
      b[i] = acc * 3.2;
    }
    // Blend the ends so the loop has no click.
    const blend = ctx.sampleRate / 2;
    for (let i = 0; i < blend; i++) {
      const k = i / blend;
      b[i] = b[i] * k + b[b.length - blend + i] * (1 - k);
    }
    const wind = ctx.createBufferSource();
    wind.buffer = brown;
    wind.loop = true;
    wind.loopEnd = (b.length - blend) / ctx.sampleRate;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 500;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.ambience);
    wind.start();

    const leaves = ctx.createBufferSource();
    leaves.buffer = n;
    leaves.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 4200;
    band.Q.value = 0.6;
    this.leafGain = ctx.createGain();
    this.leafGain.gain.value = 0;
    leaves.connect(band).connect(this.leafGain).connect(this.ambience);
    leaves.start();

    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      depth.gain.value = 9;
      lfo.connect(depth).connect(osc.frequency);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = ctx.createPanner();
      panner.panningModel = 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = 0.35;
      panner.rolloffFactor = 1.6;
      osc.connect(filter).connect(gain).connect(panner).connect(this.effects);
      osc.start();
      lfo.start();
      this.voices.push({ gain, panner, osc, lfo, filter });
    }
  }

  setVolumes(v: Volumes) {
    this.volumes = { ...v };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const curve = (x: number) => x * x;
    this.music.gain.setTargetAtTime(curve(v.music) * 0.9, t, 0.1);
    this.ambience.gain.setTargetAtTime(curve(v.ambience) * 1.1, t, 0.1);
    this.effects.gain.setTargetAtTime(curve(v.effects) * 1.1, t, 0.1);
    this.reverbSend.gain.setTargetAtTime(0.7 * Math.max(curve(v.effects), curve(v.music)), t, 0.1);
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.nextMusic = 4;
    this.nextCall = 2;
    this.phraseLeft = 0;
  }

  /** 0 = normal, 1 = hushed. */
  setHush(amount: number) {
    this.quiet = amount;
  }

  private tone(freq: number, opts: { type?: OscillatorType; gain?: number; attack?: number; decay?: number; delay?: number; bus?: GainNode; wet?: number; glide?: number; pan?: number }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (opts.glide) osc.frequency.exponentialRampToValueAtTime(freq * opts.glide, t + (opts.decay ?? 1));
    const g = ctx.createGain();
    const peak = opts.gain ?? 0.1;
    const attack = opts.attack ?? 0.006;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + (opts.decay ?? 1));
    const pan = ctx.createStereoPanner();
    pan.pan.value = opts.pan ?? 0;
    osc.connect(g).connect(pan).connect(opts.bus ?? this.effects);
    if (opts.wet) {
      const w = ctx.createGain();
      w.gain.value = opts.wet;
      pan.connect(w).connect(this.reverbSend);
    }
    osc.start(t);
    osc.stop(t + attack + (opts.decay ?? 1) + 0.05);
  }

  private puff(opts: { freq: number; q?: number; gain: number; attack?: number; decay: number; type?: BiquadFilterType; delay?: number; pan?: number }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.value = opts.freq;
    f.Q.value = opts.q ?? 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(opts.gain, t + (opts.attack ?? 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (opts.attack ?? 0.01) + opts.decay);
    const pan = ctx.createStereoPanner();
    pan.pan.value = opts.pan ?? 0;
    src.connect(f).connect(g).connect(pan).connect(this.effects);
    src.start(t, Math.random() * 3);
    src.stop(t + (opts.attack ?? 0.01) + opts.decay + 0.05);
  }

  step(running: boolean) {
    if (!this.running) return;
    const g = running ? 0.1 : 0.065;
    this.puff({ freq: rand(1500, 2600), q: 0.7, gain: g, decay: rand(0.09, 0.15), pan: rand(-0.12, 0.12) });
    this.puff({ freq: rand(240, 380), gain: g * 0.9, decay: 0.08, type: 'lowpass' });
  }

  rustle(strength = 1) {
    if (!this.running) return;
    for (let i = 0; i < 3; i++)
      this.puff({ freq: rand(2800, 5200), q: 1.1, gain: 0.045 * strength, attack: 0.03, decay: rand(0.1, 0.25), delay: i * rand(0.03, 0.08), pan: rand(-0.3, 0.3) });
  }

  click() {
    if (!this.running) return;
    this.tone(midi(84), { gain: 0.05, decay: 0.18, wet: 0.3 });
    this.tone(midi(91), { gain: 0.025, decay: 0.12, delay: 0.02 });
  }

  page() {
    if (!this.running) return;
    this.puff({ freq: 3000, q: 0.5, gain: 0.07, attack: 0.08, decay: 0.2 });
  }

  /** A gentle, uncritical little note for an ordinary three-leaf clover. */
  plain() {
    if (!this.running) return;
    const root = this.theme?.music.root ?? 62;
    this.tone(midi(root + 7), { gain: 0.07, decay: 0.5, wet: 0.4 });
    this.tone(midi(root + 4), { gain: 0.05, decay: 0.6, delay: 0.09, wet: 0.4 });
  }

  hint() {
    if (!this.running) return;
    const root = (this.theme?.music.root ?? 62) + 12;
    [0, 7, 14].forEach((n, i) => this.tone(midi(root + n), { gain: 0.05, attack: 0.05, decay: 1.4, delay: i * 0.17, wet: 0.8 }));
  }

  discovery() {
    if (!this.running) return;
    const root = (this.theme?.music.root ?? 62) + 12;
    const notes = [0, 4, 7, 11, 14, 19];
    notes.forEach((n, i) => {
      const delay = i * 0.19 + (i === notes.length - 1 ? 0.12 : 0);
      this.tone(midi(root + n), { gain: 0.085, decay: 2.6, delay, wet: 0.9, pan: (i % 2 ? 1 : -1) * 0.25 });
      this.tone(midi(root + n) * 2.76, { gain: 0.012, decay: 0.5, delay, wet: 0.6 });
    });
    [-12, -5, 4].forEach((n) => this.tone(midi(root + n), { type: 'triangle', gain: 0.03, attack: 0.9, decay: 3.8, delay: 0.3, wet: 0.7 }));
  }

  private creatureCall() {
    const theme = this.theme!;
    const pan = rand(-0.8, 0.8);
    const bus = this.ambience;
    if (theme.moon || theme.id === 'twilight-meadow') {
      // Crickets: short trains of high ticks.
      const f = rand(4100, 4700);
      const reps = 2 + Math.floor(rand(0, 4));
      for (let r = 0; r < reps; r++)
        for (let i = 0; i < 3; i++) this.tone(f, { gain: 0.012, decay: 0.028, delay: r * 0.24 + i * 0.038, bus, pan });
      return;
    }
    if (theme.id === 'after-the-rain' && Math.random() < 0.65) {
      for (let i = 0; i < 4; i++) this.tone(rand(900, 2100), { gain: 0.022, decay: 0.09, delay: i * rand(0.12, 0.5), glide: 1.5, bus, wet: 0.35, pan: rand(-0.8, 0.8) });
      return;
    }
    // A small bird, a few sliding notes, never the same twice.
    const base = rand(2200, 3600);
    const count = 2 + Math.floor(rand(0, 4));
    for (let i = 0; i < count; i++)
      this.tone(base * rand(0.85, 1.2), { gain: 0.018, attack: 0.015, decay: rand(0.06, 0.14), delay: i * rand(0.11, 0.19), glide: rand(0.75, 1.35), bus, wet: 0.5, pan });
  }

  private musicStep() {
    const theme = this.theme!;
    const { root, scale } = theme.music;
    if (this.phraseLeft <= 0) {
      this.phraseLeft = 3 + Math.floor(rand(0, 5));
      // A soft chord opens each phrase.
      const chordRoot = [0, 0, -5, -3][Math.floor(rand(0, 4))];
      for (const n of [0, 7, scale[2]])
        this.tone(midi(root - 12 + chordRoot + n), { type: 'sine', gain: 0.032, attack: 1.6, decay: 5.5, bus: this.music, wet: 0.5 });
      return rand(1.2, 2.2);
    }
    this.lastDegree = Math.max(0, Math.min(scale.length * 2 - 1, this.lastDegree + [-2, -1, 1, 1, 2, -1][Math.floor(rand(0, 6))]));
    const note = root + scale[this.lastDegree % scale.length] + 12 * Math.floor(this.lastDegree / scale.length);
    const f = midi(note);
    const pan = rand(-0.35, 0.35);
    this.tone(f, { gain: 0.06, decay: 2.4, bus: this.music, wet: 0.85, pan });
    this.tone(f * 2, { type: 'triangle', gain: 0.009, decay: 0.9, bus: this.music, wet: 0.5, pan });
    this.phraseLeft--;
    // Long rests between phrases: silence is part of the music.
    return this.phraseLeft <= 0 ? rand(9, 22) : [0.55, 0.85, 1.1, 1.7][Math.floor(rand(0, 4))];
  }

  update(dt: number, state: { wind: number; moving: number; onPlanet: boolean; listener: Listener; buzzers: Buzzer[] }) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.theme) return;
    const t = ctx.currentTime;
    const hush = 1 - this.quiet * 0.78;
    this.hush.gain.setTargetAtTime(hush, t, 0.35);
    const w = state.wind;
    const near = state.onPlanet ? 1 : 0.4;
    this.windGain.gain.setTargetAtTime((0.1 + 0.14 * Math.max(0, w - 0.4)) * (state.onPlanet ? 1 : 0.7), t, 0.5);
    this.windFilter.frequency.setTargetAtTime(280 + 420 * w, t, 0.7);
    this.leafGain.gain.setTargetAtTime((0.004 + 0.012 * Math.max(0, w - 0.65) + 0.018 * Math.min(1, state.moving)) * near, t, 0.25);

    this.nextCall -= dt;
    if (this.nextCall <= 0) {
      this.nextCall = this.theme.moon || this.theme.id === 'twilight-meadow' ? rand(0.8, 3.5) : rand(4, 13);
      if (state.onPlanet && this.volumes.ambience > 0.01) this.creatureCall();
    }
    this.nextMusic -= dt;
    if (this.nextMusic <= 0) this.nextMusic = this.volumes.music > 0.01 && this.quiet < 0.5 ? this.musicStep() : 3;

    const l = ctx.listener;
    const p = state.listener;
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = p.fx; l.forwardY.value = p.fy; l.forwardZ.value = p.fz;
      l.upX.value = p.ux; l.upY.value = p.uy; l.upZ.value = p.uz;
    } else {
      (l as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(p.x, p.y, p.z);
      (l as unknown as { setOrientation(...n: number[]): void }).setOrientation(p.fx, p.fy, p.fz, p.ux, p.uy, p.uz);
    }

    const dist = (b: Buzzer) => (b.pos.x - p.x) ** 2 + (b.pos.y - p.y) ** 2 + (b.pos.z - p.z) ** 2;
    const nearest = state.onPlanet ? [...state.buzzers].sort((a, b) => dist(a) - dist(b)).slice(0, this.voices.length) : [];
    this.voices.forEach((v, i) => {
      const b = nearest[i];
      if (!b || dist(b) > 12) {
        v.gain.gain.setTargetAtTime(0, t, 0.12);
        return;
      }
      const bee = b.kind === 'bee';
      v.osc.frequency.setTargetAtTime((bee ? 215 : 95) + i * 7, t, 0.1);
      v.lfo.frequency.setTargetAtTime(bee ? 11 + i : 38, t, 0.1);
      v.filter.frequency.setTargetAtTime(bee ? 850 : 1500, t, 0.1);
      v.gain.gain.setTargetAtTime((bee ? 0.028 : 0.018) * (0.35 + 0.65 * b.speed), t, 0.12);
      if (v.panner.positionX) {
        v.panner.positionX.setTargetAtTime(b.pos.x, t, 0.04);
        v.panner.positionY.setTargetAtTime(b.pos.y, t, 0.04);
        v.panner.positionZ.setTargetAtTime(b.pos.z, t, 0.04);
      } else (v.panner as unknown as { setPosition(x: number, y: number, z: number): void }).setPosition(b.pos.x, b.pos.y, b.pos.z);
    });
  }
}
