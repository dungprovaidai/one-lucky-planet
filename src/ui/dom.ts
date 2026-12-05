// A very small helper for building the interface.
import { icon, IconName } from './icons';

export type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') el.className = String(value);
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
      else if (key === 'value' || key === 'checked' || key === 'disabled') (el as unknown as Record<string, unknown>)[key] = value;
      else el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) el.append(child);
  return el;
}

export function button(label: string, onClick: () => void, opts: { icon?: IconName; class?: string; title?: string; testid?: string } = {}) {
  const el = h('button', {
    type: 'button',
    class: `btn ${opts.class ?? ''}`.trim(),
    title: opts.title,
    'aria-label': opts.title ?? (label || undefined),
    'data-testid': opts.testid,
    onclick: onClick,
  });
  if (opts.icon) el.append(icon(opts.icon));
  if (label) el.append(h('span', null, label));
  return el;
}

export function formatDate(iso: string, style: 'long' | 'short' = 'long'): string {
  // Plain dates are read as local days, not as midnight UTC.
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return d.toLocaleDateString('en-GB', style === 'long' ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });
}
