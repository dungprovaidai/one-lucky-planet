// Hand-drawn line icons.
const leaf = 'M0-1.6C-1.5-4.8-7.4-6.2-8-9.6c-.5-3 2.4-4.7 4.7-3.6C-1.7-12.4-.5-11 0-9.6c.5-1.4 1.700-2.8 3.300-3.6 2.3-1.1 5.2.6 4.7 3.6C7.400-6.2 1.500-4.8 0-1.6Z';
const clover = (n: number) =>
  `<g transform="translate(16 16)" fill="currentColor">${Array.from({ length: n }, (_, i) => `<path d="${leaf}" transform="rotate(${(360 / n) * i + (n === 4 ? 45 : 0)})"/>`).join('')}</g>`;

const stroke = (d: string) => `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;

const ICONS = {
  clover: clover(4),
  trefoil: `${clover(3)}<path d="M16 18c0 5 1.5 9 5 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  play: '<path d="M10 7.5c0-1.6 1.7-2.5 3-1.7l12.2 8.1c1.2.8 1.2 2.4 0 3.2L13 25.2c-1.3.8-3-.1-3-1.7Z" fill="currentColor"/>',
  dice: stroke('<rect x="6" y="6" width="20" height="20" rx="5"/><path d="M11.500 11.500h.01M20.500 11.500h.01M16 16h.01M11.500 20.500h.01M20.500 20.500h.01" stroke-width="3.400"/>'),
  seed: stroke('<path d="M16 27V15"/><path d="M16 17c-6 .5-9.500-3-9.500-9 6-.5 9.500 3 9.500 9Z"/><path d="M16 14c0-5 3-8 8.500-8 .2 5.500-3 8.5-8.500 8Z"/>'),
  calendar: stroke('<rect x="5" y="7" width="22" height="20" rx="4"/><path d="M5 13h22M11 4.500V9M21 4.500V9M11 19h.01M16 19h.01M21 19h.01" />'),
  book: stroke('<path d="M16 8c-3-2.4-7-2.8-11-1.600V24c4-1.200 8-.8 11 1.600 3-2.400 7-2.800 11-1.600V6.400C23 5.200 19 5.600 16 8Zm0 0v17.600"/>'),
  gear: stroke('<circle cx="16" cy="16" r="4"/><path d="M16 4.500v4M16 23.500v4M4.500 16h4M23.500 16h4M8 8l2.800 2.800M21.200 21.200 24 24M24 8l-2.8 2.800M10.800 21.200 8 24"/>'),
  hint: stroke('<path d="M16 5c-4.600 0-8 3.400-8 7.700 0 3 1.7 4.600 3 6.2.8 1 1 1.900 1 3.100h8c0-1.200.2-2.100 1-3.100 1.3-1.600 3-3.200 3-6.200C24 8.400 20.600 5 16 5ZM13 26h6"/>'),
  pause: '<g fill="currentColor"><rect x="9" y="7" width="4.600" height="18" rx="2"/><rect x="18.400" y="7" width="4.600" height="18" rx="2"/></g>',
  close: stroke('<path d="m9 9 14 14M23 9 9 23"/>'),
  left: stroke('<path d="m19 8-8 8 8 8"/>'),
  right: stroke('<path d="m13 8 8 8-8 8"/>'),
  mouse: stroke('<rect x="9" y="4" width="14" height="24" rx="7"/><path d="M16 9v5"/>'),
  touch: stroke('<path d="M13 17V8.500a2.200 2.200 0 0 1 4.400 0V15l6 1.400c1.6.4 2.4 1.700 2.100 3.300L24.4 27H15l-6-8.200c-1.300-1.900 1-3.8 2.6-2.4Z"/>'),
  down: stroke('<path d="M16 6v14m-6-5 6 6 6-6M8 26h16"/>'),
  eye: stroke('<path d="M3.500 16S8 8 16 8s12.5 8 12.5 8S24 24 16 24 3.500 16 3.500 16Z"/><circle cx="16" cy="16" r="3.500"/>'),
  home: stroke('<circle cx="16" cy="16" r="8"/><path d="M5 21c-3 5 4 5 11 2s14-9 11-12c-1-1-3-1-4.500-.5"/>'),
  kneel: stroke('<circle cx="14" cy="14" r="8"/><path d="m20 20 7 7"/>'),
  crouch: stroke('<path d="m9 11 7 7 7-7M8 24h16"/>'),
  up: stroke('<path d="m9 19 7-7 7 7"/>'),
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, cls = ''): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 32 32');
  svg.setAttribute('class', `icon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}
