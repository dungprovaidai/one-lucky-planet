// The game itself: what the player is doing, where the camera is, and how one
// quiet moment leads to the next.
import * as THREE from 'three';
import { Audio } from '../audio/audio';
import { EYE_STAND, Player } from '../player/controller';
import { Input, PointerInfo } from '../player/input';
import { Inspector } from '../player/inspect';
import { Engine } from '../render/engine';
import { Picker } from '../render/picking';
import { renderSpecimen, uprightQuat } from '../render/specimen';
import { U } from '../render/uniforms';
import { JournalEntry, PlantLook, Save, Settings } from '../save/save';
import { foundCard, postcardView } from '../ui/found';
import { h } from '../ui/dom';
import { Hud } from '../ui/hud';
import { openJournal } from '../ui/journal';
import { Modals } from '../ui/modal';
import { openArchive, openHints, openPause, openSeed, openSettings } from '../ui/panels';
import { TitleScreen } from '../ui/title';
import { keyChunk, keyIndex, STRIDE } from '../world/clovers';
import { dailyWorld, randomWorld, todayKey, WorldId } from '../world/seed';
import { PLANET_R } from '../world/terrain';
import { World } from '../world/world';
import { Discovery } from './discovery';
import { HintView } from './hintView';
import { Quality } from './quality';
import { Stage, ViewMode } from './stage';

export type State = 'title' | 'travel' | 'walk' | 'inspect' | 'discover' | 'above';

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const approach = (from: number, to: number, dt: number, rate: number) => from + (to - from) * (1 - Math.exp(-dt * rate));

const PLAIN_LINES = [
  'Three leaves. Lovely, all the same.',
  'Three leaves.',
  'A fine little three-leaf clover.',
  'Three leaves, and quite content.',
  'Not this one. It is in no hurry.',
];

interface Pose { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number }
const pose = (): Pose => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 68 });

export interface GameOptions { debug: boolean; theme?: number; seed?: string; noLock?: boolean }

export class Game {
  readonly engine: Engine;
  readonly stage: Stage;
  readonly save = new Save();
  readonly audio = new Audio();
  readonly player = new Player();
  readonly inspector = new Inspector();
  readonly input: Input;
  private picker = new Picker();
  private discovery = new Discovery();
  private hintView = new HintView();
  private quality: Quality;
  private modals = new Modals();
  private hud: Hud;
  private title: TitleScreen;
  private overlay = h('div', { class: 'overlays' });
  readonly touch = matchMedia('(pointer: coarse)').matches;

  world!: World;
  state: State = 'title';
  private found = false;
  private clock = 0;
  private stateTime = 0;
  private titleTime = 0;
  private current = pose();
  private from = pose();
  private blend = 1;
  private blendTime = 0.8;
  private transition: { t: number; misted: boolean; midway: (() => void) | null } | null = null;
  private fadeIn = 0;
  private travel: { phase: 'approach' | 'descend'; t: number } | null = null;
  private pointer = { x: -1, y: -1, dirty: false, since: 0 };
  private hoverKey = 0;
  private selectTime = 0;
  private dragButton = -1;
  private wantsCapture = false;
  private pendingLook: PlantLook | null = null;
  private card: HTMLElement | null = null;
  private postcard: HTMLElement | null = null;
  private entry: JournalEntry | null = null;
  private lockReleased = 0;
  private lockPauseAt = 0;
  private last = 0;
  private lastEscape = 0;
  private walked = 0;
  private width = 1;
  private height = 1;
  private maxDt = 0.1;

  constructor(private canvas: HTMLCanvasElement, ui: HTMLElement, private opts: GameOptions) {
    this.engine = new Engine(canvas, false);
    this.stage = new Stage(this.engine);
    this.stage.scene.add(this.discovery.group, this.hintView.group);
    this.quality = new Quality(this.engine, this.stage, () => this.resize());
    if (opts.debug) this.maxDt = 0.25;

    this.input = new Input(canvas, {
      tap: (p, button, touch) => this.tap(p, button, touch),
      look: (dx, dy) => this.look(dx, dy, 0.0021),
      dragStart: (p, button) => this.dragStart(p, button),
      drag: (p, dx, dy, button, touch) => this.drag(p, dx, dy, button, touch),
      dragEnd: () => { this.dragButton = -1; this.inspector.letGo(); },
      hover: (p) => { this.pointer.x = p.x; this.pointer.y = p.y; this.pointer.dirty = true; },
      twoFinger: (dx, dy, pinch) => {
        if (this.state !== 'inspect') return;
        this.inspector.orbit(dx * 0.011, dy * 0.008);
        this.inspector.zoom(-pinch / 60);
      },
      wheel: (d) => this.state === 'inspect' && !this.modals.open && this.inspector.zoom(d),
      key: (code) => this.key(code),
      lockChanged: (locked) => this.lockChanged(locked),
    });

    if (opts.noLock) this.input.canLock = false;

    this.hud = new Hud(this.touch, {
      hint: () => this.openHint(),
      pause: () => this.pause(),
      standUp: () => this.standUp(),
      landing: () => this.land(),
      stick: (x, y) => { this.input.stickX = x; this.input.stickY = y; },
      crouch: () => (this.input.crouchToggle = !this.input.crouchToggle),
    });
    this.title = new TitleScreen({
      play: () => this.playToday(),
      random: () => this.visit(randomWorld()),
      seed: () => openSeed(this.modals, (id) => this.visit(id)),
      archive: () => openArchive(this.modals, this.save, (id) => this.visit(id)),
      journal: () => this.openBook(),
      settings: () => this.openOptions(),
    });
    ui.append(this.title.root, this.hud.root, this.overlay, this.modals.layer);
    this.modals.onChange = (open) => {
      this.input.enabled = !open;
      if (open) {
        this.input.clear();
        this.releaseLock();
      }
    };
    this.player.onStep = (speed) => this.audio.step(speed > 1.8);
    this.save.onTrouble = () => this.toast('This browser won’t keep saves, so your journal lasts for this visit only.');

    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    ui.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('button, summary, label');
      if (!target) return;
      this.audio.click();
      // A clicked button should not keep catching Space and Enter afterwards.
      if (e.detail > 0 && !target.closest('.modal, .title-screen')) (target as HTMLElement).blur();
    });
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.input.clear();
      else this.last = performance.now();
    });
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.toast('The picture was lost. Reload the page to carry on; your journal is safe.', 60);
    });
  }

  boot() {
    this.applySettings(this.save.settings);
    const id: WorldId = this.opts.seed ? { seed: this.opts.seed, kind: 'custom' } : dailyWorld(todayKey());
    this.load(id);
    this.showTitle();
    this.fadeIn = 1;
    this.engine.post.fade = 1;
    this.last = performance.now();
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      this.frame(now);
    };
    this.frame(this.last);
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- worlds

  private load(id: WorldId) {
    const world = new World(id, this.opts.theme);
    this.world = world;
    this.discovery.end();
    this.stage.setWorld(world);
    this.player.setWorld(world);
    this.inspector.setWorld(world);
    this.hintView.setWorld(world);
    this.audio.setTheme(world.theme);
    const progress = this.save.progress(id.seed);
    this.found = progress.found;
    if (this.found) this.stage.clovers.hidden.add(world.clovers.lucky.key);
    this.stage.clovers.invalidate();
    this.hintView.setLevel(progress.hintLevel);
    this.hintView.showing = true;
    this.hud.setPlanet(world.name);
    this.hud.setFound(this.found);
    this.hud.hush();
    const [top, side] = this.titleAxes();
    const lean = top.clone().addScaledVector(side, 0.28).addScaledVector(new THREE.Vector3().crossVectors(top, side), 0.2).normalize();
    this.stage.orbit.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean);
    this.titleTime = 0;
    this.walked = 0;
  }

  private showTitle() {
    this.setState('title');
    this.clearOverlay();
    const today = todayKey();
    const w = this.world;
    const isDaily = w.id.kind === 'daily' && w.id.date === today;
    this.title.setToday(`${isDaily ? 'Today' : 'In view'} · ${w.name} · ${w.theme.name}`, this.save.progress(w.id.seed).found);
    this.title.visible(true);
    this.hud.visible(false);
    this.stage.calm = 0;
  }

  /** Fade to mist, change something, and fade back. */
  private through(midway: () => void) {
    if (this.transition) return;
    this.transition = { t: 0, misted: false, midway };
    this.input.clear();
  }

  private playToday() {
    this.visit(dailyWorld(todayKey()));
  }

  /** Travel to a planet from wherever we are. */
  private visit(id: WorldId) {
    this.modals.closeAll();
    this.releaseLock();
    const sameInView = this.state === 'title' && this.world.id.seed === id.seed && this.world.id.kind === id.kind && this.world.id.date === id.date;
    const depart = () => {
      this.title.visible(false);
      this.clearOverlay();
      this.travel = { phase: 'approach', t: 0 };
      this.setState('travel');
      this.hud.visible(false);
    };
    if (sameInView) depart();
    else
      this.through(() => {
        this.load(id);
        depart();
      });
    // The click that chose a planet may also capture the mouse for looking.
    if (!this.touch) this.input.requestLock();
  }

  private arrive() {
    this.travel = null;
    this.setState('walk');
    this.player.place(new THREE.Vector3(...this.world.layout.spawn), new THREE.Vector3(...this.world.layout.spawnForward));
    this.hud.visible(true);
    this.hud.mode('walk');
    this.hud.say(`${this.world.name} · ${this.world.theme.name}`, 3.4);
    if (!this.save.seenHelp) {
      this.hud.showHelp(14);
      this.save.markHelpSeen();
    }
  }

  private toTitle() {
    this.modals.closeAll();
    this.releaseLock();
    this.through(() => {
      const today = dailyWorld(todayKey());
      if (this.world.id.seed !== today.seed || this.world.id.kind !== 'daily') this.load(today);
      this.discovery.end();
      this.showTitle();
    });
  }

  // ---------------------------------------------------------------- panels

  private openBook(select?: string) {
    this.audio.page();
    openJournal(
      this.modals,
      this.save,
      {
        visit: (id) => this.visit(id),
        playToday: () => this.playToday(),
        postcard: (entry) => {
          const view = postcardView(entry, [{ label: 'Back to the journal', testid: 'postcard-back', run: () => view.remove(), primary: true }], (t) => this.toast(t));
          view.style.zIndex = '10';
          this.modals.layer.lastElementChild?.append(view);
        },
      },
      select,
    );
  }

  private openOptions() {
    openSettings(this.modals, this.save, this.touch, () => this.applySettings(this.save.settings));
  }

  private applySettings(s: Settings) {
    this.audio.setVolumes(s);
    this.player.speedScale = s.walkSpeed;
    this.player.headBob = s.headBob && !s.reduceMotion;
    this.stage.motionScale = s.reduceMotion ? 0.3 : 1;
    this.quality.set(s.quality, s.adaptive);
    this.hud.setBare(s.hideUI);
  }

  private pause() {
    if (this.modals.open || (this.state !== 'walk' && this.state !== 'inspect')) return;
    openPause(this.modals, this.touch, {
      resume: () => { if (this.state === 'walk' && !this.touch) this.input.requestLock(); },
      hint: () => { this.modals.closeAll(); this.openHint(); },
      journal: () => this.openBook(),
      settings: () => this.openOptions(),
      hideUI: () => { this.modals.closeAll(); this.setHidden(true); if (!this.touch) this.input.requestLock(); },
      title: () => this.toTitle(),
    });
  }

  private setHidden(hidden: boolean) {
    this.save.updateSettings({ hideUI: hidden });
    this.hud.setBare(hidden);
    if (hidden) this.toast(this.touch ? 'Interface hidden. The faint pause button brings you to settings.' : 'Interface hidden. Press U to bring it back.');
  }

  private openHint() {
    if (this.modals.open || (this.state !== 'walk' && this.state !== 'inspect')) return;
    if (this.found) {
      this.hud.say('This clover is already in your journal. Wander as you like.');
      return;
    }
    const seed = this.world.id.seed;
    openHints(
      this.modals,
      () => ({ level: this.save.progress(seed).hintLevel, text: this.world.hints.text, showing: this.hintView.showing }),
      {
        reveal: () => {
          const level = Math.min(4, this.save.progress(seed).hintLevel + 1);
          this.save.setHintLevel(seed, level);
          this.hintView.showing = true;
          this.hintView.setLevel(level);
          this.audio.hint();
        },
        setShowing: (on) => (this.hintView.showing = on),
        lookFromAbove: () => this.lookFromAbove(),
      },
    );
  }

  private lookFromAbove() {
    if (!this.hintView.region) return;
    this.through(() => {
      this.setState('above');
      this.releaseLock();
      this.hintView.showing = true;
      this.hud.visible(true);
      this.hud.mode('above');
      this.hud.say('The glow marks where to look.', 4);
    });
  }

  private land() {
    if (this.state !== 'above') return;
    this.through(() => {
      this.setState('walk');
      this.hud.mode('walk');
      this.hud.hush();
    });
  }

  private toast(text: string, seconds = 4.5) {
    const el = h('div', { class: 'toast', role: 'status' }, text);
    document.getElementById('ui')!.append(el);
    window.setTimeout(() => el.remove(), seconds * 1000);
  }

  private clearOverlay() {
    this.card = null;
    this.postcard = null;
    this.overlay.replaceChildren();
  }

  // ---------------------------------------------------------------- input

  private releaseLock() {
    if (this.input.locked) {
      this.lockReleased = performance.now();
      this.input.releaseLock();
    }
  }

  private lockChanged(locked: boolean) {
    if (locked) {
      // Captured somewhere it should not be: give the pointer straight back.
      const wanted = this.transition || this.state === 'walk' || this.state === 'travel';
      if (!wanted || this.modals.open) this.releaseLock();
      return;
    }
    if (performance.now() - this.lockReleased < 500) return;
    if (this.state === 'walk' && !this.modals.open && !this.transition) {
      this.lockPauseAt = performance.now();
      this.pause();
    }
  }

  private look(dx: number, dy: number, scale: number) {
    if (this.state !== 'walk' || this.modals.open) return;
    const s = this.save.settings;
    this.player.look(dx * scale * s.sensitivity, dy * scale * s.sensitivity * (s.invertY ? -1 : 1));
    this.walked += (Math.abs(dx) + Math.abs(dy)) * 0.0006;
  }

  private tap(p: PointerInfo, button: number, touch: boolean) {
    if (this.modals.open || this.transition) return;
    if (this.state === 'travel') return this.skipTravel();
    if (this.state === 'walk') {
      if (!touch && this.input.canLock && !this.input.locked) {
        this.input.requestLock(true);
        // If the browser will not capture the mouse, the click still counts.
        if (this.input.canLock) return;
      }
      if (button === 0) this.kneel(this.input.locked ? null : p);
    } else if (this.state === 'inspect') {
      if (button === 2) this.standUp();
      else if (button === 0) this.choose(p, touch);
    }
  }

  private dragStart(p: PointerInfo, button: number) {
    this.dragButton = button;
    if (this.state === 'inspect' && button === 0) this.audio.rustle(0.7);
  }

  private drag(p: PointerInfo, dx: number, dy: number, button: number, touch: boolean) {
    if (this.modals.open) return;
    if (this.state === 'walk') this.look(dx, dy, touch ? 0.0052 : 0.0036);
    else if (this.state === 'inspect') {
      if (button === 2) this.inspector.orbit(dx * 0.008, dy * 0.006);
      else if (button === 1) this.inspector.pan(-dx * 0.0011, dy * 0.0011);
      else {
        const [x, y] = this.ndc(p);
        this.inspector.part(this.stage.camera, x, y);
        if (Math.random() < 0.035) this.audio.rustle(0.45);
      }
    }
  }

  private key(code: string) {
    if (code === 'Escape') {
      const now = performance.now();
      if (now - this.lockPauseAt < 350 || now - this.lastEscape < 120) return;
      this.lastEscape = now;
      if (this.modals.layer.querySelector('.postcard-view')) return void this.modals.layer.querySelector('.postcard-view')!.remove();
      if (this.modals.back()) return;
      if (this.state === 'inspect') this.standUp();
      else if (this.state === 'above') this.land();
      else if (this.state === 'walk') this.pause();
      else if (this.state === 'travel') this.skipTravel();
      else if (this.state === 'discover' && (this.card || this.postcard)) this.wander();
      return;
    }
    if (this.modals.open || this.transition) return;
    if (this.state === 'travel' && (code === 'Space' || code === 'Enter')) return this.skipTravel();
    if (code === 'KeyU' && (this.state === 'walk' || this.state === 'inspect')) this.setHidden(!this.save.settings.hideUI);
    else if (code === 'KeyH') this.openHint();
    else if (code === 'KeyJ' && (this.state === 'walk' || this.state === 'inspect')) this.openBook();
    else if (code === 'KeyP') this.pause();
    else if (this.state === 'walk' && (code === 'KeyE' || code === 'Enter')) this.kneel(null);
    else if (this.state === 'inspect' && code === 'Space') this.standUp();
  }

  private ndc(p: PointerInfo): [number, number] {
    return [(p.x / this.width) * 2 - 1, 1 - (p.y / this.height) * 2];
  }

  private rayAt(p: PointerInfo | null): THREE.Vector3 {
    const cam = this.stage.camera;
    const [x, y] = p ? this.ndc(p) : [0, 0];
    cam.updateMatrixWorld();
    return new THREE.Vector3(x, y, 0.5).unproject(cam).sub(cam.position).normalize();
  }

  // ---------------------------------------------------------------- looking closer

  private kneel(p: PointerInfo | null) {
    const point = this.inspector.raycast(this.stage.camera.position, this.rayAt(p), 3.2);
    if (!point) {
      this.hud.say('Look down toward the clover to kneel beside it.', 2.2);
      return;
    }
    this.inspector.enter(point, this.player.forward);
    this.startBlend(0.95);
    this.setState('inspect');
    this.releaseLock();
    this.stage.insects.visit(point, this.stage.camera.position);
    this.stage.clovers.invalidate();
    this.hud.mode('inspect');
    this.hud.hush();
    this.hoverKey = 0;
    this.audio.rustle(0.8);
  }

  private standUp() {
    if (this.state !== 'inspect') return;
    this.startBlend(0.75);
    this.setState('walk');
    this.inspector.letGo();
    this.hud.mode('walk');
    U.uHoverKey.value = -1;
    U.uSelectKey.value = -1;
    this.stage.clovers.invalidate();
    if (!this.touch) this.input.requestLock();
    this.audio.rustle(0.5);
  }

  private startBlend(seconds: number) {
    this.from.pos.copy(this.current.pos);
    this.from.quat.copy(this.current.quat);
    this.from.fov = this.current.fov;
    this.blend = 0;
    this.blendTime = this.save.settings.reduceMotion ? 0.25 : seconds;
  }

  private plantData(key: number) {
    const chunk = this.world.clovers.chunk(keyChunk(key));
    const i = keyIndex(key);
    if (i >= chunk.count) return null;
    const o = i * STRIDE;
    const d = chunk.data;
    const root = new THREE.Vector3(d[o], d[o + 1], d[o + 2]);
    const up = root.clone().normalize();
    const scale = d[o + 7], height = d[o + 8];
    return {
      root,
      up,
      head: root.clone().addScaledVector(up, 0.095 * height * scale),
      look: { scale, height, colour: d[o + 9], quat: [d[o + 3], d[o + 4], d[o + 5], d[o + 6]], key } as PlantLook,
    };
  }

  private pickAt(p: PointerInfo, slack: number): number {
    return this.picker.pick(this.engine.renderer, this.stage.scene, this.stage.camera, p.x, p.y, this.width, this.height, slack);
  }

  private choose(p: PointerInfo, touch: boolean) {
    if (this.blend < 0.9) return;
    const key = this.pickAt(p, touch ? 4 : 0);
    if (!key) {
      this.audio.rustle(0.25);
      return;
    }
    U.uSelectKey.value = key;
    this.selectTime = 1.6;
    this.hoverKey = key;
    if (key === this.world.clovers.lucky.key && !this.found) {
      this.discover();
      return;
    }
    this.audio.plain();
    this.hud.say(PLAIN_LINES[Math.floor(Math.random() * PLAIN_LINES.length)], 2);
  }

  // ---------------------------------------------------------------- the find

  private discover() {
    const plant = this.plantData(this.world.clovers.lucky.key)!;
    this.pendingLook = plant.look;
    this.wantsCapture = true;
    this.setState('discover');
    this.input.clear();
    this.releaseLock();
    this.hud.visible(false);
    this.hud.mode('walk');
    U.uHoverKey.value = -1;
    U.uSelectKey.value = -1;
    U.uHintAmt.value = 0;
    this.selectTime = 0;
    this.hintView.showing = false;
  }

  /** Keepsakes are taken at the start of the next frame, then the plant lifts. */
  private keepsake() {
    this.wantsCapture = false;
    const world = this.world;
    const plant = this.plantData(world.clovers.lucky.key)!;
    const look = this.pendingLook!;
    const cam = this.stage.camera;
    const heading = new THREE.Vector3(0, 0, -1).applyQuaternion(this.current.quat);
    heading.addScaledVector(plant.up, -heading.dot(plant.up));
    if (heading.lengthSq() < 1e-4) heading.copy(this.player.forward);
    heading.normalize();

    let photo: string | undefined;
    let stamp: string | undefined;
    const snap = (size: number, quality: number) => {
      const source = this.engine.renderer.domElement;
      const side = Math.min(source.width, source.height);
      const out = document.createElement('canvas');
      out.width = out.height = size;
      out.getContext('2d')!.drawImage(source, (source.width - side) / 2, (source.height - side) / 2, side, side, 0, 0, size, size);
      return out.toDataURL('image/jpeg', quality);
    };
    const keep = { dof: this.engine.post.dof, focus: this.engine.post.focus, range: this.engine.post.focusRange };
    try {
      // The clover where it grew.
      const aspect = this.width / this.height;
      const dist = 0.4 * look.scale * Math.max(1, 1 / aspect) ** 0.2;
      cam.position.copy(plant.head).addScaledVector(plant.up, dist * 0.9).addScaledVector(heading, -dist * 0.44);
      cam.up.copy(plant.up);
      cam.lookAt(plant.head);
      cam.clearViewOffset();
      cam.fov = 40;
      cam.updateProjectionMatrix();
      this.engine.post.dof = 0.6;
      this.engine.post.focus = dist;
      this.engine.post.focusRange = 0.16;
      this.stage.clovers.invalidate();
      this.stage.update(0, 'ground');
      this.stage.render(plant.head);
      photo = snap(440, 0.84);

      // The whole planet, for the stamp.
      const half = Math.tan((22.5 * Math.PI) / 180) * Math.min(1, aspect);
      const far = 25.5 / Math.sin(Math.atan(half));
      cam.position.copy(plant.up).addScaledVector(heading, -0.55).normalize().multiplyScalar(far);
      cam.up.copy(heading);
      cam.lookAt(0, 0, 0);
      cam.fov = 45;
      cam.updateProjectionMatrix();
      this.engine.post.dof = 0;
      this.engine.shadowRange = 26;
      this.stage.showOrbit = false;
      this.stage.update(0, 'space');
      this.stage.render(cam.position.clone().setLength(PLANET_R));
      stamp = snap(200, 0.82);
    } catch {
      /* the journal still has the specimen drawing */
    }
    this.stage.showOrbit = true;
    Object.assign(this.engine.post, { dof: keep.dof, focus: keep.focus, focusRange: keep.range });
    this.engine.shadowRange = 3;

    const specimen: PlantLook = { ...look, quat: uprightQuat(plant.root, look.quat) };
    const image = renderSpecimen(this.engine.renderer, specimen);
    const { entry } = this.save.collect({
      seed: world.id.seed,
      kind: world.id.kind,
      date: world.id.date,
      planet: world.name,
      theme: world.theme.id,
      foundAt: new Date().toISOString(),
      image,
      photo,
      stamp,
      plant: specimen,
    });
    this.entry = entry;
    this.found = true;
    this.hud.setFound(true);

    this.inspector.releaseAll();
    this.stage.clovers.hidden.add(world.clovers.lucky.key);
    this.stage.clovers.invalidate();
    this.discovery.begin(look, plant.root);
    this.audio.discovery();

    // Settle the view on the spot where it grew.
    this.startBlend(1.2);
    const view = new THREE.Object3D();
    const eye = plant.head.clone().addScaledVector(plant.up, 0.4).addScaledVector(heading, -0.34);
    const m = new THREE.Matrix4().lookAt(eye, plant.head, plant.up);
    view.quaternion.setFromRotationMatrix(m);
    this.discoveryPose.pos.copy(eye);
    this.discoveryPose.quat.copy(view.quaternion);
    this.discoveryPose.fov = 50;
  }

  private discoveryPose = pose();

  private showCard() {
    const entry = this.entry!;
    this.card = foundCard(entry, { postcard: () => this.showPostcard(entry), wander: () => this.wander() });
    this.overlay.append(this.card);
    this.card.querySelector('button')?.focus({ preventScroll: true });
  }

  private showPostcard(entry: JournalEntry) {
    this.clearOverlay();
    this.postcard = postcardView(
      entry,
      [
        { label: 'Keep wandering', testid: 'postcard-wander', run: () => this.wander(), primary: true },
        { label: 'Open journal', testid: 'postcard-journal', run: () => { this.wander(); this.openBook(entry.id); } },
        { label: 'Another planet', testid: 'postcard-another', run: () => this.visit(randomWorld()) },
        { label: 'Main menu', testid: 'postcard-menu', run: () => this.toTitle() },
      ],
      (t) => this.toast(t),
    );
    this.overlay.append(this.postcard);
    this.postcard.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
  }

  private wander() {
    if (this.state !== 'discover') return;
    this.clearOverlay();
    this.discovery.leave();
    this.startBlend(1.4);
    this.setState('walk');
    this.hud.visible(true);
    this.hud.mode('walk');
    this.stage.clovers.invalidate();
    if (!this.touch) this.input.requestLock();
  }

  // ---------------------------------------------------------------- frame

  private setState(s: State) {
    this.state = s;
    this.stateTime = 0;
    this.canvas.style.cursor = s === 'inspect' ? 'pointer' : 'default';
  }

  resize() {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.engine.setSize(this.width, this.height);
    this.stage.camera.aspect = this.width / this.height;
    this.stage.camera.updateProjectionMatrix();
    this.stage.clovers.invalidate();
  }

  private walkFov() {
    const aspect = this.width / this.height;
    return Math.min(92, this.save.settings.fov + Math.max(0, 1 - aspect) * 26);
  }

  private titleAxes(): [THREE.Vector3, THREE.Vector3] {
    const L = this.world.layout;
    const top = new THREE.Vector3(...L.trees[0].dir);
    const f = new THREE.Vector3(...L.spawnForward);
    const side = f.clone().negate().addScaledVector(top, f.dot(top)).normalize();
    return [top, side];
  }

  private titleView(out: Pose) {
    const [top, side] = this.titleAxes();
    const turn = this.save.settings.reduceMotion ? 0 : Math.sin(this.titleTime * 0.045) * 0.55;
    const dir = side.applyAxisAngle(top, turn).addScaledVector(top, 0.12).normalize();
    const aspect = this.width / this.height;
    const wide = aspect > 1;
    const half = Math.tan((22.5 * Math.PI) / 180) * Math.min(1, aspect * (wide ? 1 : 0.96));
    const dist = Math.max(80, 24.5 / Math.sin(Math.atan(half)));
    out.pos.copy(dir).multiplyScalar(dist);
    out.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(out.pos, new THREE.Vector3(), top));
    out.fov = 45;
  }

  private frame(now: number) {
    const raw = Math.max(0, (now - this.last) / 1000);
    this.last = now;
    const dt = Math.min(this.maxDt, raw);
    this.clock += dt;
    this.stateTime += dt;
    this.quality.frame(raw);
    if (this.wantsCapture) this.keepsake();

    const s = this.save.settings;
    const cam = this.stage.camera;
    const post = this.engine.post;
    const paused = this.modals.open;
    const target = this.current;
    let mode: ViewMode = 'ground';
    let offsetX = 0, offsetY = 0;
    let dof = 0, focus = 1, range = 1;
    const shadowFocus = new THREE.Vector3();
    let moving = 0;

    // Mist between places.
    let fade = 0;
    if (this.fadeIn > 0) {
      this.fadeIn = Math.max(0, this.fadeIn - dt * 1.1);
      fade = this.fadeIn;
    }
    if (this.transition) {
      const tr = this.transition;
      tr.t += dt;
      const out = s.reduceMotion ? 0.2 : 0.42;
      if (tr.midway) {
        fade = Math.max(fade, clamp01(tr.t / out));
        // One fully misted frame is shown before any heavy work begins.
        if (tr.misted) {
          const run = tr.midway;
          tr.midway = null;
          tr.t = -1;
          run();
        } else if (tr.t >= out) tr.misted = true;
      } else {
        if (tr.t < 0) tr.t = 0;
        fade = Math.max(fade, 1 - clamp01(tr.t / (out * 1.6)));
        if (tr.t > out * 1.6) this.transition = null;
      }
    }

    if (this.state === 'title') {
      this.titleTime += dt;
      this.titleView(target);
      mode = 'space';
      if (this.width > this.height) offsetX = -this.width * (this.width / this.height > 1.45 ? 0.18 : 0.22);
      else offsetY = this.height * 0.025;
      shadowFocus.copy(target.pos).setLength(PLANET_R);
    } else if (this.state === 'travel' && this.travel) {
      mode = this.updateTravel(dt, target, shadowFocus);
      if (this.travel) {
        const tv = this.travel;
        const length = tv.phase === 'approach' ? this.approachTime : this.descendTime;
        const k = clamp01(tv.t / length);
        const mist = tv.phase === 'approach' ? clamp01((k - 0.68) / 0.32) : 1 - clamp01(k / 0.3);
        fade = Math.max(fade, mist);
        if (tv.phase === 'approach' && this.width > this.height) offsetX = -this.width * 0.18 * (1 - ease(k));
      }
    } else if (this.state === 'walk' || this.state === 'inspect' || this.state === 'discover') {
      const goal = pose();
      if (this.state === 'walk') {
        const axis = paused || this.transition ? { x: 0, y: 0 } : this.input.axis();
        this.player.update(dt, { x: axis.x, y: axis.y, fast: this.input.fast, crouch: this.input.crouch && !paused });
        this.stage.carrySky(this.player.up);
        this.player.position(goal.pos);
        this.player.orientation(goal.quat);
        goal.fov = this.walkFov();
        moving = this.player.speed;
        this.walked += this.player.speed * dt * 0.2;
        if (this.walked > 1.6) this.hud.showHelp(0);
      } else if (this.state === 'inspect') {
        if (!paused) {
          const a = this.input.axis();
          this.inspector.pan(a.x * dt * 0.32, a.y * dt * 0.32);
          const turn = (this.input.down_('KeyE') ? 1 : 0) - (this.input.down_('KeyQ') ? 1 : 0);
          const tilt = (this.input.down_('KeyR') ? 1 : 0) - (this.input.down_('KeyF') ? 1 : 0);
          this.inspector.orbit(turn * dt * 1.3, tilt * dt * 0.9);
        }
        this.inspector.update(dt);
        this.inspector.pose(goal.pos, goal.quat);
        goal.fov = this.width < this.height ? 64 : 52;
      } else {
        goal.pos.copy(this.discoveryPose.pos);
        goal.quat.copy(this.discoveryPose.quat);
        goal.fov = this.discoveryPose.fov;
      }

      this.blend = Math.min(1, this.blend + dt / this.blendTime);
      const e = ease(this.blend);
      target.pos.lerpVectors(this.from.pos, goal.pos, e);
      target.quat.slerpQuaternions(this.from.quat, goal.quat, e);
      target.fov = this.from.fov + (goal.fov - this.from.fov) * e;
      if (this.blend >= 1) {
        target.pos.copy(goal.pos);
        target.quat.copy(goal.quat);
        target.fov = goal.fov;
      }

      if (this.state === 'inspect') {
        const d = target.pos.distanceTo(this.inspector.target);
        dof = 0.6 * e;
        focus = d;
        range = 0.16 + d * 0.55;
        shadowFocus.copy(this.inspector.target);
        this.engine.shadowRange = 2.6;
      } else if (this.state === 'discover') {
        dof = 0.92 * e;
        focus = this.discovery.active ? this.discovery.distance(cam) : 0.4;
        range = 0.12;
        shadowFocus.copy(this.discoveryPose.pos);
        this.engine.shadowRange = 2.6;
        if (!this.card && !this.postcard && this.discovery.t > (s.reduceMotion ? 2.2 : 3.4)) this.showCard();
      } else {
        shadowFocus.copy(target.pos).addScaledVector(this.player.forward, 5);
        this.engine.shadowRange = 13;
      }
    } else if (this.state === 'above') {
      mode = 'space';
      this.aboveView(target);
      shadowFocus.copy(target.pos).setLength(PLANET_R);
      this.engine.shadowRange = 26;
    }
    if (this.state === 'title' || this.state === 'travel') this.engine.shadowRange = mode === 'space' ? 26 : 13;

    cam.position.copy(target.pos);
    cam.quaternion.copy(target.quat);
    cam.fov = target.fov;
    cam.aspect = this.width / this.height;
    if (offsetX || offsetY) cam.setViewOffset(this.width, this.height, offsetX, offsetY, this.width, this.height);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);

    post.fade = fade;
    post.dof = approach(post.dof, dof, dt, 7);
    if (post.dof < 0.004) post.dof = 0;
    post.focus = focus;
    post.focusRange = range;

    const quiet = this.state === 'discover' ? 1 : paused ? 0.35 : 0;
    this.stage.calm = approach(this.stage.calm, quiet, dt, 2.2);
    this.audio.setHush(quiet);

    const onPlanet = mode === 'ground';
    if (onPlanet && this.state !== 'travel' && this.state !== 'discover') this.player.feet(U.uPlayer.value);
    else U.uPlayer.value.set(0, 1000, 0);
    this.inspector.updatePush(dt);
    this.stage.showOrbit = this.state === 'title' || this.state === 'travel';
    this.stage.update(dt, mode);
    this.hintView.update(dt, this.player.feet(), this.state === 'walk' || this.state === 'inspect' || this.state === 'above');
    this.discovery.update(dt, cam);

    this.updateInspectUI(dt);
    this.updateWalkUI();
    this.updateAboveUI();

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    this.audio.update(dt, {
      wind: U.uWind.value,
      moving,
      onPlanet,
      listener: { x: cam.position.x, y: cam.position.y, z: cam.position.z, fx: fwd.x, fy: fwd.y, fz: fwd.z, ux: upv.x, uy: upv.y, uz: upv.z },
      buzzers: this.stage.insects.buzzers,
    });

    this.stage.render(shadowFocus);
  }

  private get approachTime() {
    return this.save.settings.reduceMotion ? 0.25 : 2.1;
  }

  private get descendTime() {
    return this.save.settings.reduceMotion ? 0.25 : 2.4;
  }

  private skipTravel() {
    if (this.state !== 'travel' || this.transition) return;
    this.through(() => {
      this.arrive();
      this.player.position(this.current.pos);
      this.player.orientation(this.current.quat);
      this.current.fov = this.walkFov();
      this.blend = 1;
      this.from.pos.copy(this.current.pos);
      this.from.quat.copy(this.current.quat);
    });
  }

  private updateTravel(dt: number, out: Pose, shadowFocus: THREE.Vector3): ViewMode {
    const tv = this.travel!;
    const world = this.world;
    tv.t += dt;
    const spawn = new THREE.Vector3(...world.layout.spawn);
    const forward = new THREE.Vector3(...world.layout.spawnForward);
    if (tv.phase === 'approach') {
      const k = ease(clamp01(tv.t / this.approachTime));
      const start = pose();
      this.titleView(start);
      const a = start.pos.clone().normalize();
      const b = spawn.clone().addScaledVector(forward, -0.35).normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(a, b);
      const dir = a.clone().applyQuaternion(new THREE.Quaternion().slerp(turn, k));
      out.pos.copy(dir).multiplyScalar(start.pos.length() + (36 - start.pos.length()) * k);
      const end = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(b.clone().multiplyScalar(36), spawn.clone().multiplyScalar(PLANET_R), forward));
      out.quat.slerpQuaternions(start.quat, end, k);
      out.fov = 45;
      shadowFocus.copy(out.pos).setLength(PLANET_R);
      if (tv.t >= this.approachTime) {
        tv.phase = 'descend';
        tv.t = 0;
        this.player.place(spawn, forward);
        this.stage.carrySky(spawn);
        this.stage.clovers.invalidate();
        this.hud.visible(false);
      }
      return 'space';
    }
    const k = clamp01(tv.t / this.descendTime);
    const e = 1 - Math.pow(1 - k, 3);
    const eye = this.player.position();
    const o = this.player.orientation();
    out.pos.copy(eye).addScaledVector(spawn, 6.5 * (1 - e)).addScaledVector(forward, -4 * (1 - e));
    const look = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.55 * (1 - ease(k)));
    out.quat.copy(o).multiply(look);
    out.fov = this.walkFov();
    shadowFocus.copy(out.pos).addScaledVector(forward, 5);
    if (tv.t >= this.descendTime) {
      this.arrive();
      this.current.pos.copy(eye);
      this.current.quat.copy(o);
      this.from.pos.copy(eye);
      this.from.quat.copy(o);
      this.from.fov = out.fov;
      this.blend = 1;
    }
    return 'ground';
  }

  private aboveView(out: Pose) {
    const region = this.hintView.region;
    if (!region) return;
    const dir = region.center.clone().normalize();
    let up = this.player.forward.clone().addScaledVector(dir, -this.player.forward.dot(dir));
    if (up.lengthSq() < 0.05) up = new THREE.Vector3(0, 1, 0).cross(dir);
    up.normalize();
    const sway = this.save.settings.reduceMotion ? 0 : Math.sin(this.stateTime * 0.3) * 0.05;
    const view = dir.clone().addScaledVector(up, -0.18 + sway).normalize();
    out.pos.copy(view).multiplyScalar(64);
    out.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(out.pos, dir.clone().multiplyScalar(PLANET_R * 0.8), up));
    const tall = this.width < this.height ? 1.35 : 1;
    out.fov = ([44, 27, 17][region.level - 2] ?? 44) * tall;
  }

  private updateAboveUI() {
    if (this.state !== 'above') return;
    const cam = this.stage.camera;
    const feet = this.player.feet();
    const facing = feet.clone().normalize().dot(cam.position.clone().sub(feet).normalize()) > 0.1;
    const p = feet.clone().project(cam);
    if (facing && Math.abs(p.x) < 0.9 && Math.abs(p.y) < 0.86) {
      this.hud.setYou({ x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height });
      return;
    }
    // Out of sight: rest a small marker at the edge, on the side you are standing.
    const region = this.hintView.region;
    if (!region) return this.hud.setYou(null);
    const dir = region.center.clone().normalize();
    const toYou = feet.clone().normalize();
    toYou.addScaledVector(dir, -toYou.dot(dir)).applyQuaternion(cam.quaternion.clone().invert());
    const len = Math.hypot(toYou.x, toYou.y);
    if (len < 1e-4) return this.hud.setYou(null);
    const dx = toYou.x / len, dy = -toYou.y / len;
    const reach = Math.min((this.width / 2 - 78) / Math.max(1e-4, Math.abs(dx)), (this.height / 2 - 92) / Math.max(1e-4, Math.abs(dy)));
    this.hud.setYou({ x: this.width / 2 + dx * reach, y: this.height / 2 + dy * reach, angle: Math.atan2(dy, dx) });
  }

  private updateWalkUI() {
    if (this.state !== 'walk') return;
    const s = this.save.settings;
    if (this.modals.open || this.blend < 1 || s.hideUI) {
      this.hud.setDot(false);
      this.hud.setPrompt(null);
      return;
    }
    const locked = this.input.locked;
    const hit = !!this.inspector.raycast(this.stage.camera.position, this.rayAt(null), 3.2);
    this.hud.setDot(locked && hit && s.crosshair);
    let prompt: string | null = null;
    if (!locked && !this.touch && this.input.canLock) prompt = 'Click to look around';
    else if (hit && this.stateTime < 600) prompt = this.touch ? 'Tap the ground to look closer' : 'Click to look closer';
    this.hud.setPrompt(prompt);
  }

  private updateInspectUI(dt: number) {
    if (this.selectTime > 0) {
      this.selectTime -= dt;
      if (this.selectTime <= 0) U.uSelectKey.value = -1;
    }
    if (this.state !== 'inspect') return;
    const settled = this.blend >= 1 && !this.modals.open;
    this.pointer.since += dt;
    if (settled && !this.touch && this.dragButton < 0 && this.pointer.x >= 0 && (this.pointer.dirty ? this.pointer.since > 0.07 : this.pointer.since > 0.25)) {
      this.pointer.dirty = false;
      this.pointer.since = 0;
      this.hoverKey = this.pickAt(this.pointer, 0);
    }
    if (this.touch && this.selectTime <= 0) this.hoverKey = 0;
    U.uHoverKey.value = settled && this.hoverKey ? this.hoverKey : -1;
    const plant = settled && this.hoverKey && this.dragButton < 0 && !this.save.settings.hideUI ? this.plantData(this.hoverKey) : null;
    if (!plant) {
      this.hud.setReticle(null);
      return;
    }
    const cam = this.stage.camera;
    const p = plant.head.clone().project(cam);
    const dist = plant.head.distanceTo(cam.position);
    const px = ((0.17 * plant.look.scale) / (2 * dist * Math.tan((cam.fov * Math.PI) / 360))) * this.height;
    this.hud.setReticle({ x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height, size: Math.min(170, Math.max(44, px)) });
  }

  // ---------------------------------------------------------------- test hooks

  /** Only attached when the page is opened with ?debug. */
  debugHooks() {
    const screenOf = (v: THREE.Vector3) => {
      const p = v.clone().project(this.stage.camera);
      return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height, inFront: p.z < 1 };
    };
    return {
      state: () => this.state,
      info: () => ({
        seed: this.world.id.seed,
        kind: this.world.id.kind,
        name: this.world.name,
        theme: this.world.theme.id,
        found: this.found,
        blend: this.blend,
        modal: this.modals.open,
        transition: !!this.transition,
        quality: this.quality.level,
        fps: this.quality.fps,
        hintLevel: this.save.progress(this.world.id.seed).hintLevel,
        lucky: this.world.clovers.lucky,
        feet: this.player.feet().toArray(),
        clovers: this.stage.clovers.visibleCount,
      }),
      journal: () => this.save.journal().map((e) => ({ ...e, image: e.image.length, photo: e.photo?.length, stamp: e.stamp?.length })),
      /** Stand a little way from the four-leaf clover, facing it. */
      gotoLucky: (distance = 0.9, pitch = -0.75) => {
        const lucky = new THREE.Vector3(...this.world.clovers.lucky.dir);
        const side = new THREE.Vector3(0, 1, 0).cross(lucky);
        if (side.lengthSq() < 1e-3) side.set(1, 0, 0).cross(lucky);
        side.normalize();
        for (let i = 0; i < 12; i++) {
          const dir = side.clone().applyAxisAngle(lucky, (i / 12) * Math.PI * 2);
          const stand = lucky.clone().multiplyScalar(PLANET_R).addScaledVector(dir, distance).normalize();
          this.player.place(stand, lucky.clone().sub(stand), pitch);
          if (Math.abs(this.player.up.angleTo(lucky) * PLANET_R - distance) < 0.2) break;
        }
        this.blend = 1;
        this.stage.clovers.invalidate();
      },
      face: (pitch: number, yaw = 0) => { this.player.pitch = pitch; this.player.forward.applyAxisAngle(this.player.up, yaw); },
      luckyScreen: () => {
        const plant = this.plantData(this.world.clovers.lucky.key)!;
        return screenOf(plant.head);
      },
      keyAt: (x: number, y: number) => this.pickAt({ x, y }, 0),
      screenOfKey: (key: number) => screenOf(this.plantData(key)!.head),
      kneelOnLucky: () => {
        const plant = this.plantData(this.world.clovers.lucky.key)!;
        this.inspector.enter(plant.head, this.player.forward);
        this.startBlend(0.2);
        this.setState('inspect');
        this.hud.mode('inspect');
        this.stage.clovers.invalidate();
      },
      orbit: (yaw: number, elevation: number, zoom = 0) => { this.inspector.orbit(yaw, elevation); if (zoom) this.inspector.zoom(zoom); },
      skipTravel: () => this.skipTravel(),
      visit: (seed: string) => this.visit({ seed, kind: 'custom' }),
      heightAboveGround: () => {
        const p = this.stage.camera.position;
        const d = p.clone().normalize();
        return p.length() - this.world.terrain.radius([d.x, d.y, d.z]);
      },
      eyeStand: EYE_STAND,
      /** What a seed grows into, without travelling there. */
      grow: (seed: string) => {
        const w = new World({ seed, kind: 'custom' });
        return { seed, name: w.name, theme: w.theme.id, lucky: w.clovers.lucky.key, at: w.clovers.lucky.dir, spawn: w.layout.spawn, hints: w.hints };
      },
    };
  }
}
