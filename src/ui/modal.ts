// One stack of quiet panels above the world.
import { button, Child, h } from './dom';

interface Open { el: HTMLElement; onClose?: () => void; returnTo: Element | null; dismissable: boolean }

export class Modals {
  private stack: Open[] = [];
  readonly layer = h('div', { class: 'modals' });
  onChange: ((open: boolean) => void) | null = null;

  get open() {
    return this.stack.length > 0;
  }

  show(content: HTMLElement, opts: { onClose?: () => void; dismissable?: boolean } = {}) {
    const wrap = h('div', { class: 'modal' }, content);
    const entry: Open = { el: wrap, onClose: opts.onClose, returnTo: document.activeElement, dismissable: opts.dismissable ?? true };
    wrap.addEventListener('pointerdown', (e) => {
      if (e.target === wrap && entry.dismissable) this.close();
    });
    for (const s of this.stack) s.el.classList.add('under');
    this.stack.push(entry);
    this.layer.append(wrap);
    this.onChange?.(true);
    const first = content.querySelector<HTMLElement>('[autofocus]') ?? content.querySelector<HTMLElement>('.primary') ?? content.querySelector<HTMLElement>('button');
    first?.focus({ preventScroll: true });
  }

  close() {
    const top = this.stack.pop();
    if (!top) return;
    top.el.remove();
    this.stack[this.stack.length - 1]?.el.classList.remove('under');
    (top.returnTo as HTMLElement | null)?.focus?.({ preventScroll: true });
    top.onClose?.();
    this.onChange?.(this.open);
  }

  closeAll() {
    while (this.stack.length) {
      const top = this.stack.pop()!;
      top.el.remove();
    }
    this.onChange?.(false);
  }

  /** Esc: returns true when there was something to close. */
  back(): boolean {
    const top = this.stack[this.stack.length - 1];
    if (!top) return false;
    if (top.dismissable) this.close();
    return true;
  }

  panel(title: string, cls: string, ...children: Child[]): HTMLElement {
    return h(
      'section',
      { class: `panel ${cls}`, role: 'dialog', 'aria-label': title },
      button('', () => this.close(), { icon: 'close', class: 'close', title: 'Close', testid: 'close' }),
      h('h2', null, title),
      ...children,
    );
  }
}
