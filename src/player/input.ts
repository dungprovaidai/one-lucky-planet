// Keyboard, mouse (captured or drag-to-look) and touch, reduced to a few intents.

export interface PointerInfo { x: number; y: number }

export interface InputHandlers {
  /** A click or tap that was not a drag. */
  tap(p: PointerInfo, button: number, touch: boolean): void;
  /** Mouse or finger movement while looking. dx, dy in CSS pixels. */
  look(dx: number, dy: number, touch: boolean): void;
  dragStart(p: PointerInfo, button: number, touch: boolean): void;
  drag(p: PointerInfo, dx: number, dy: number, button: number, touch: boolean): void;
  dragEnd(): void;
  hover(p: PointerInfo): void;
  twoFinger(dx: number, dy: number, pinch: number): void;
  wheel(delta: number): void;
  key(code: string): void;
  lockChanged(locked: boolean): void;
}

export class Input {
  private keys = new Set<string>();
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; button: number; dragging: boolean; touch: boolean; t: number }>();
  locked = false;
  private tries = 0;
  /** False once the browser has refused to capture the mouse. */
  canLock = 'requestPointerLock' in HTMLElement.prototype;
  /** Virtual joystick, set by the touch overlay. */
  stickX = 0;
  stickY = 0;
  crouchToggle = false;
  enabled = true;
  private pinchDist = 0;

  constructor(private el: HTMLElement, private h: InputHandlers) {
    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement;
      const typing = !!target.closest?.('input[type=text], textarea, select');
      if (typing && e.code !== 'Escape') return;
      if ((e.code === 'Enter' || e.code === 'Space') && target.closest?.('button, input, summary')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && !target.closest('button')) e.preventDefault();
      if (!e.repeat) this.h.key(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.h.wheel(Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 100)); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
      if (this.locked) this.tries = 0;
      this.h.lockChanged(this.locked);
    });
    document.addEventListener('pointerlockerror', () => (this.canLock = false));
  }

  /** `byClick` marks a deliberate attempt: three in vain and we stop asking. */
  requestLock(byClick = false) {
    if (!this.canLock || this.locked) return;
    if (byClick && ++this.tries > 3) {
      this.canLock = false;
      return;
    }
    try {
      const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.((err: Error) => {
        // Being asked too soon after releasing is temporary; refusal is not.
        if (err?.name !== 'NotAllowedError' && err?.name !== 'InvalidStateError') this.canLock = false;
        else if (/sandbox|not allowed in this|permission/i.test(String(err?.message))) this.canLock = false;
      });
    } catch {
      this.canLock = false;
    }
  }

  releaseLock() {
    if (this.locked) document.exitPointerLock();
  }

  private down(e: PointerEvent) {
    if (!this.enabled) return;
    const touch = e.pointerType === 'touch';
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, dragging: false, touch, t: performance.now() });
    if (touch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      a.dragging = b.dragging = true;
      this.h.dragEnd();
    }
    try { this.el.setPointerCapture(e.pointerId); } catch { /* not essential */ }
  }

  private move(e: PointerEvent) {
    if (this.locked) {
      if (this.enabled) this.h.look(e.movementX, e.movementY, false);
      return;
    }
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType !== 'touch' && e.target === this.el) this.h.hover({ x: e.clientX, y: e.clientY });
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (p.touch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.h.twoFinger(dx / 2, dy / 2, d - this.pinchDist);
      this.pinchDist = d;
      return;
    }
    if (!p.dragging && Math.hypot(p.x - p.sx, p.y - p.sy) > (p.touch ? 11 : 5)) {
      p.dragging = true;
      this.h.dragStart({ x: p.x, y: p.y }, p.button, p.touch);
    }
    if (p.dragging) this.h.drag({ x: p.x, y: p.y }, dx, dy, p.button, p.touch);
  }

  private up(e: PointerEvent, cancelled = false) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!p) return;
    if (p.dragging) this.h.dragEnd();
    else if (!cancelled && this.enabled) this.h.tap({ x: p.x, y: p.y }, p.button, p.touch);
  }

  down_(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  axis(): { x: number; y: number } {
    const x = (this.down_('KeyD', 'ArrowRight') ? 1 : 0) - (this.down_('KeyA', 'ArrowLeft') ? 1 : 0);
    const y = (this.down_('KeyW', 'ArrowUp') ? 1 : 0) - (this.down_('KeyS', 'ArrowDown') ? 1 : 0);
    return { x: x + this.stickX, y: y + this.stickY };
  }

  get fast() {
    return this.down_('ShiftLeft', 'ShiftRight') || Math.hypot(this.stickX, this.stickY) > 0.96;
  }

  get crouch() {
    return this.down_('KeyC') || this.crouchToggle;
  }

  clear() {
    this.keys.clear();
    this.pointers.clear();
    this.stickX = this.stickY = 0;
  }
}
