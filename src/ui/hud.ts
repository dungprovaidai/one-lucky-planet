// What little sits on top of the world while exploring.
import { button, h } from './dom';
import { icon } from './icons';
import { controlsList } from './panels';

export class Hud {
  readonly root: HTMLElement;
  private name = h('strong');
  private count = h('span', { class: 'count', 'data-testid': 'count' });
  private dot = h('i', { class: 'dot' });
  private prompt = h('div', { class: 'prompt', 'aria-live': 'polite' });
  private promptText = '';
  private reticle = h('div', { class: 'reticle' }, h('i'), h('i'), h('i'), h('i'));
  private words = h('div', { class: 'say', 'aria-live': 'polite', 'data-testid': 'say' });
  private sayTimer = 0;
  private inspectBar: HTMLElement;
  private help = h('div', { class: 'help-card gone' });
  private helpTimer = 0;
  private corner: HTMLElement;
  private youArrow = h('span', { class: 'you-arrow', 'aria-hidden': 'true' }, '➜');
  private youText = h('span', {}, 'You are here');
  private you = h('div', { class: 'you hidden', 'data-testid': 'you' }, this.youArrow, this.youText);
  private aboveBar: HTMLElement;
  private pad: HTMLElement | null = null;
  private side: HTMLElement | null = null;
  private place: HTMLElement;
  private inspecting = false;
  private above = false;

  constructor(
    private touch: boolean,
    handlers: { hint(): void; pause(): void; standUp(): void; landing(): void; stick(x: number, y: number): void; crouch(): boolean },
  ) {
    this.place = h('div', { class: 'place' }, this.name, this.count);
    const hint = button('Hint', handlers.hint, { icon: 'hint', testid: 'hint' });
    // While the mouse is captured the buttons are reached by their keys.
    if (!touch) hint.append(h('kbd', null, 'H'));
    this.corner = h(
      'div',
      { class: 'corner' },
      hint,
      button('', handlers.pause, { icon: 'pause', class: 'round', title: touch ? 'Pause and settings' : 'Pause and settings (Esc)', testid: 'pause' }),
    );
    this.inspectBar = h(
      'div',
      { class: 'inspect-bar hidden' },
      h('p', null, touch ? 'Tap a clover · drag to part the leaves · two fingers to circle and zoom' : 'Click a clover · drag to part the leaves · right-drag to circle · wheel to lean in'),
      button('Stand up', handlers.standUp, { icon: 'up', testid: 'stand' }),
    );
    this.aboveBar = h('div', { class: 'inspect-bar hidden' }, button('Back down', handlers.landing, { class: 'primary', testid: 'land' }));
    this.help.append(controlsList(touch));
    this.root = h('div', { class: 'hud gone' }, this.place, this.corner, this.dot, this.reticle, this.words, this.prompt, this.inspectBar, this.aboveBar, this.you, this.help);

    if (touch) {
      const knob = h('i');
      const pad = h('div', { class: 'touch-pad', 'aria-label': 'Walk' }, knob);
      let id: number | null = null;
      const move = (e: PointerEvent) => {
        if (e.pointerId !== id) return;
        const r = pad.getBoundingClientRect();
        let x = (e.clientX - r.left - r.width / 2) / (r.width * 0.38);
        let y = (e.clientY - r.top - r.height / 2) / (r.height * 0.38);
        const len = Math.hypot(x, y);
        if (len > 1) { x /= len; y /= len; }
        knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
        handlers.stick(x, -y);
      };
      const end = (e: PointerEvent) => {
        if (e.pointerId !== id) return;
        id = null;
        knob.style.transform = '';
        handlers.stick(0, 0);
      };
      pad.addEventListener('pointerdown', (e) => {
        id = e.pointerId;
        pad.setPointerCapture(e.pointerId);
        move(e);
      });
      pad.addEventListener('pointermove', move);
      pad.addEventListener('pointerup', end);
      pad.addEventListener('pointercancel', end);
      const crouch = button('', () => crouch.classList.toggle('on', handlers.crouch()), { icon: 'crouch', class: 'round', title: 'Crouch', testid: 'crouch' });
      this.pad = pad;
      this.side = h('div', { class: 'touch-side' }, crouch);
      this.root.append(pad, this.side);
    }
  }

  setPlanet(name: string) {
    this.name.textContent = name;
  }

  setFound(found: boolean) {
    this.count.replaceChildren(icon('clover'), document.createTextNode(found ? '1 / 1 · pressed in your journal' : '0 / 1'));
    this.count.classList.toggle('found', found);
  }

  visible(on: boolean) {
    this.root.classList.toggle('gone', !on);
  }

  /** "Hide interface": only the world remains (plus faint touch controls). */
  setBare(on: boolean) {
    this.root.classList.toggle('bare', on);
  }

  mode(mode: 'walk' | 'inspect' | 'above') {
    this.inspecting = mode === 'inspect';
    this.above = mode === 'above';
    this.inspectBar.classList.toggle('hidden', !this.inspecting);
    this.aboveBar.classList.toggle('hidden', !this.above);
    this.corner.classList.toggle('hidden', this.above);
    this.pad?.classList.toggle('hidden', mode !== 'walk');
    this.side?.classList.toggle('hidden', mode !== 'walk');
    if (!this.above) this.you.classList.add('hidden');
    if (mode !== 'inspect') this.setReticle(null);
    if (mode !== 'walk') {
      this.setDot(false);
      this.setPrompt(null);
      this.showHelp(0);
    }
  }

  setDot(on: boolean) {
    this.dot.classList.toggle('on', on);
  }

  setPrompt(text: string | null) {
    this.prompt.classList.toggle('on', !!text);
    if (text && text !== this.promptText) {
      this.promptText = text;
      this.prompt.replaceChildren(icon(this.touch ? 'touch' : 'mouse'), document.createTextNode(text));
    }
  }

  setReticle(at: { x: number; y: number; size: number } | null) {
    this.reticle.classList.toggle('on', !!at);
    if (!at) return;
    const s = this.reticle.style;
    s.transform = `translate(${at.x}px, ${at.y}px)`;
    s.width = s.height = `${at.size}px`;
    s.margin = `${-at.size / 2}px`;
  }

  say(text: string, seconds = 2.6) {
    this.words.textContent = text;
    this.words.classList.add('on');
    window.clearTimeout(this.sayTimer);
    this.sayTimer = window.setTimeout(() => this.words.classList.remove('on'), seconds * 1000);
  }

  hush() {
    this.words.classList.remove('on');
  }

  showHelp(seconds: number) {
    window.clearTimeout(this.helpTimer);
    this.help.classList.toggle('gone', seconds <= 0);
    if (seconds > 0) this.helpTimer = window.setTimeout(() => this.help.classList.add('gone'), seconds * 1000);
  }

  /** Marks the player in the view from above. With an angle, they are off screen that way. */
  setYou(at: { x: number; y: number; angle?: number } | null) {
    this.you.classList.toggle('hidden', !at);
    if (!at) return;
    const away = at.angle !== undefined;
    this.you.classList.toggle('away', away);
    this.youText.textContent = away ? 'You are this way' : 'You are here';
    if (away) this.youArrow.style.transform = `rotate(${at.angle}rad)`;
    this.you.style.left = `${at.x}px`;
    this.you.style.top = `${away ? at.y : at.y - 8}px`;
  }
}
