// Seed entry, the planet archive, hints, pause and settings.
import { DEFAULT_SETTINGS, Save, Settings } from '../save/save';
import { ARCHIVE_EPOCH, dailySeed, dailyWorld, normaliseSeed, planetName, themeIndexFor, todayKey, WorldId } from '../world/seed';
import { THEMES } from '../world/themes';
import { button, formatDate, h } from './dom';
import { icon } from './icons';
import type { Modals } from './modal';

export function openSeed(modals: Modals, visit: (id: WorldId) => void) {
  const preview = h('p', { class: 'seed-preview', 'aria-live': 'polite' }, 'Any word or number grows its own planet.');
  const input = h('input', { type: 'text', class: 'seed-input', maxlength: 32, placeholder: 'e.g. 784392 or honeybee', 'aria-label': 'Planet seed', autofocus: true, autocomplete: 'off', spellcheck: 'false', 'data-testid': 'seed-input' });
  const go = button('Visit this planet', () => submit(), { class: 'primary', testid: 'seed-go' });
  go.disabled = true;
  const submit = () => {
    const seed = normaliseSeed(input.value);
    if (!seed) return;
    modals.closeAll();
    visit({ seed, kind: 'custom' });
  };
  input.addEventListener('input', () => {
    const seed = normaliseSeed(input.value);
    go.disabled = !seed;
    preview.textContent = seed ? `${planetName(seed)} · ${THEMES[themeIndexFor(seed)].name}` : 'Any word or number grows its own planet.';
  });
  input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
  modals.show(modals.panel('Enter a seed', 'narrow', input, preview, h('div', { class: 'row end' }, go)));
}

const monthName = (y: number, m: number) => new Date(y, m, 1, 12).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const key = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export function openArchive(modals: Modals, save: Save, visit: (id: WorldId) => void) {
  const today = todayKey();
  let [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1];
  let selected = today;
  const body = h('div', { class: 'archive' });

  const render = () => {
    const first = new Date(year, month, 1, 12);
    const days = new Date(year, month + 1, 0, 12).getDate();
    const lead = (first.getDay() + 6) % 7; // weeks begin on Monday
    const prevOk = key(year, month, 1) > ARCHIVE_EPOCH;
    const nextOk = key(year, month, days) < today;
    const step = (n: number) => {
      const d = new Date(year, month + n, 1, 12);
      [year, month] = [d.getFullYear(), d.getMonth()];
      const last = new Date(year, month + 1, 0, 12).getDate();
      selected = n < 0 ? key(year, month, last) : key(year, month, 1);
      if (selected > today) selected = today;
      render();
    };
    const prev = button('', () => step(-1), { icon: 'left', class: 'round', title: 'Previous month', testid: 'month-prev' });
    const next = button('', () => step(1), { icon: 'right', class: 'round', title: 'Next month', testid: 'month-next' });
    prev.disabled = !prevOk;
    next.disabled = !nextOk;

    const grid = h('div', { class: 'calendar' });
    for (const d of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) grid.append(h('span', { class: 'weekday' }, d));
    for (let i = 0; i < lead; i++) grid.append(h('span'));
    for (let d = 1; d <= days; d++) {
      const date = key(year, month, d);
      const open = date >= ARCHIVE_EPOCH && date <= today;
      const seed = dailySeed(date);
      const theme = THEMES[themeIndexFor(seed)];
      const found = open && save.progress(seed).found;
      const cell = h(
        'button',
        {
          type: 'button',
          class: `day${date === selected ? ' selected' : ''}${date === today ? ' today' : ''}${found ? ' found' : ''}`,
          disabled: !open,
          'data-date': date,
          'aria-label': `${formatDate(date)}${open ? `, ${planetName(seed)}${found ? ', clover found' : ''}` : ''}`,
          'aria-pressed': date === selected,
          onclick: () => { selected = date; render(); },
        },
        h('span', { class: 'num' }, String(d)),
        open ? (found ? icon('clover', 'mark') : h('i', { class: 'orb', style: `background:linear-gradient(160deg, ${theme.sky.mid} 30%, ${theme.sky.horizon})` })) : null,
      );
      grid.append(cell);
    }

    const seed = dailySeed(selected);
    const theme = THEMES[themeIndexFor(seed)];
    const found = save.progress(seed).found;
    body.replaceChildren(
      h('div', { class: 'row between month' }, prev, h('h3', null, monthName(year, month)), next),
      grid,
      h(
        'div',
        { class: 'day-detail' },
        h('i', { class: 'orb big', style: `background:linear-gradient(160deg, ${theme.sky.top}, ${theme.sky.mid} 45%, ${theme.sky.horizon})` }),
        h(
          'div',
          { class: 'grow' },
          h('strong', null, planetName(seed)),
          h('span', null, `${theme.name} · ${formatDate(selected)}`),
          h('span', { class: found ? 'gold' : 'soft' }, found ? 'Its clover is in your journal.' : 'Its clover is still waiting.'),
        ),
        button('Visit', () => { modals.closeAll(); visit(dailyWorld(selected)); }, { class: 'primary', testid: 'archive-visit' }),
      ),
    );
  };
  render();
  modals.show(modals.panel('Planet archive', 'wide', body));
}

export interface HintState { level: number; text: string; showing: boolean }

export function openHints(
  modals: Modals,
  state: () => HintState,
  actions: { reveal(): void; setShowing(on: boolean): void; lookFromAbove(): void },
) {
  const body = h('div', { class: 'hints' });
  const names = ['A whisper', 'A wide circle', 'A smaller circle', 'A little patch'];
  const blurbs = [
    'A few words about where it grows.',
    'A broad, softly lit region of the planet.',
    'A closer region within that one.',
    'A small patch of clover. The plant itself is yours to find.',
  ];
  const labels = ['Whisper a clue', 'Show me a wide circle', 'Narrow it a little', 'Show the little patch'];
  const render = () => {
    const s = state();
    const list = h('ol', { class: 'hint-list' });
    for (let i = 0; i < 4; i++) {
      const open = s.level > i;
      list.append(
        h('li', { class: open ? 'open' : '' }, h('b', null, String(i + 1)), h('div', null, h('strong', null, names[i]), h('span', null, open && i === 0 ? s.text : blurbs[i]))),
      );
    }
    const row = h('div', { class: 'row end wrap' });
    if (s.level >= 2) {
      row.append(
        button(s.showing ? 'Hide the glow' : 'Show the glow', () => { actions.setShowing(!state().showing); render(); }, { class: 'quiet' }),
        button('See from above', () => { modals.closeAll(); actions.lookFromAbove(); }, { icon: 'eye', testid: 'hint-above' }),
      );
    }
    if (s.level < 4) row.append(button(labels[s.level], () => { actions.reveal(); render(); }, { class: 'primary', testid: 'hint-more' }));
    body.replaceChildren(list, h('p', { class: 'soft small' }, 'Hints are free. Take as many or as few as you like.'), row);
  };
  render();
  modals.show(modals.panel('A little help', 'medium', body));
}

export function controlsList(touch: boolean): HTMLElement {
  const rows = touch
    ? [['Left thumb', 'Walk'], ['Drag', 'Look around'], ['Tap the ground', 'Kneel for a closer look'], ['Tap a clover', 'Choose it'], ['Two fingers', 'Circle and zoom while kneeling']]
    : [['W A S D', 'Walk'], ['Mouse', 'Look'], ['Shift', 'Walk faster'], ['C', 'Crouch'], ['Click', 'Kneel, then choose a clover'], ['Drag', 'Part the leaves'], ['Right drag, Q E', 'Circle the patch'], ['Wheel', 'Lean closer'], ['H · J', 'Hint · Journal'], ['U', 'Hide the interface'], ['Esc', 'Stand up, or pause']];
  return h('dl', { class: 'controls' }, ...rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
}

export function openPause(
  modals: Modals,
  touch: boolean,
  actions: { resume(): void; hint(): void; journal(): void; settings(): void; hideUI(): void; title(): void },
) {
  const panel = modals.panel(
    'Resting a moment',
    'medium',
    h(
      'div',
      { class: 'stack' },
      button('Keep wandering', () => modals.close(), { class: 'primary', icon: 'play', testid: 'resume' }),
      button('A little help', actions.hint, { icon: 'hint', testid: 'pause-hint' }),
      button('Clover journal', actions.journal, { icon: 'book', testid: 'pause-journal' }),
      button('Settings', actions.settings, { icon: 'gear', testid: 'pause-settings' }),
      button('Hide interface', actions.hideUI, { icon: 'eye', testid: 'pause-hide' }),
      button('Back to the title', actions.title, { icon: 'home', testid: 'pause-title' }),
    ),
    h('details', null, h('summary', null, 'Controls'), controlsList(touch)),
  );
  modals.show(panel, { onClose: actions.resume });
}

export function openSettings(modals: Modals, save: Save, touch: boolean, apply: (changed: Partial<Settings>) => void) {
  const body = h('div', { class: 'settings' });
  const set = (patch: Partial<Settings>) => {
    save.updateSettings(patch);
    apply(patch);
  };
  const render = () => {
    const s = save.settings;
    const slider = (label: string, k: 'music' | 'ambience' | 'effects' | 'sensitivity' | 'walkSpeed' | 'fov', min: number, max: number, step: number, show: (v: number) => string) => {
      const out = h('output', null, show(s[k]));
      const input = h('input', { type: 'range', min, max, step, value: String(s[k]), 'aria-label': label, 'data-testid': `set-${k}` });
      input.addEventListener('input', () => {
        const v = Number(input.value);
        out.textContent = show(v);
        set({ [k]: v });
      });
      return h('label', { class: 'field' }, h('span', null, label), input, out);
    };
    const toggle = (label: string, k: 'headBob' | 'invertY' | 'reduceMotion' | 'crosshair' | 'hideUI' | 'adaptive') => {
      const input = h('input', { type: 'checkbox', checked: s[k], 'data-testid': `set-${k}` });
      input.addEventListener('change', () => set({ [k]: input.checked }));
      return h('label', { class: 'toggle' }, h('span', null, label), input, h('i'));
    };
    const quality = h(
      'div',
      { class: 'segmented', role: 'radiogroup', 'aria-label': 'Graphics quality' },
      ...(['auto', 'low', 'medium', 'high'] as const).map((q) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': s.quality === q, class: s.quality === q ? 'on' : '', 'data-testid': `quality-${q}`, onclick: () => { set({ quality: q }); render(); } }, q[0].toUpperCase() + q.slice(1)),
      ),
    );
    const percent = (v: number) => `${Math.round(v * 100)}%`;
    body.replaceChildren(
      h('h3', null, 'Picture'),
      h('div', { class: 'field' }, h('span', null, 'Quality'), quality),
      toggle('Adjust sharpness to keep things smooth', 'adaptive'),
      slider('Field of view', 'fov', 55, 90, 1, (v) => `${v}°`),
      h('h3', null, 'Movement and comfort'),
      slider(touch ? 'Look sensitivity' : 'Mouse sensitivity', 'sensitivity', 0.2, 2.5, 0.05, percent),
      slider('Walking speed', 'walkSpeed', 0.6, 1.6, 0.05, percent),
      toggle('Gentle head bob', 'headBob'),
      toggle('Invert up and down', 'invertY'),
      toggle('Reduce motion', 'reduceMotion'),
      toggle('Show the aiming dot', 'crosshair'),
      toggle('Hide the interface while exploring (U)', 'hideUI'),
      h('h3', null, 'Sound'),
      slider('Music', 'music', 0, 1, 0.01, percent),
      slider('Ambience', 'ambience', 0, 1, 0.01, percent),
      slider('Effects', 'effects', 0, 1, 0.01, percent),
      h('div', { class: 'row end' }, button('Restore defaults', () => { set({ ...DEFAULT_SETTINGS }); render(); }, { class: 'quiet', testid: 'defaults' })),
    );
  };
  render();
  modals.show(modals.panel('Settings', 'medium', body));
}
