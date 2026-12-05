// The clover journal: a small botanical book of the planets that gave one up.
import type { JournalEntry, Save } from '../save/save';
import type { WorldId } from '../world/seed';
import { THEMES } from '../world/themes';
import { button, formatDate, h } from './dom';
import { icon } from './icons';
import type { Modals } from './modal';

const themeOf = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];

export function openJournal(
  modals: Modals,
  save: Save,
  actions: { visit(id: WorldId): void; postcard(entry: JournalEntry): void; playToday(): void },
  selectId?: string,
) {
  const book = h('div', { class: 'book' });
  let selected = selectId;

  const render = () => {
    const entries = save.journal();
    if (!entries.length) {
      book.replaceChildren(
        h('div', { class: 'page left empty' }, icon('trefoil', 'ghost'), h('p', null, 'No clovers pressed here yet.')),
        h(
          'div',
          { class: 'page right empty' },
          h('p', { class: 'hand' }, 'Somewhere on a little planet, one leaf more than usual is waiting.'),
          button('Play today’s planet', () => { modals.closeAll(); actions.playToday(); }, { class: 'primary', icon: 'play', testid: 'journal-play' }),
        ),
      );
      return;
    }
    const entry = entries.find((e) => e.id === selected) ?? entries[0];
    selected = entry.id;

    const grid = h('div', { class: 'specimens' });
    for (const e of entries) {
      grid.append(
        h(
          'button',
          { type: 'button', class: `specimen${e.id === entry.id ? ' selected' : ''}`, 'aria-pressed': e.id === entry.id, 'aria-label': `${e.planet}, ${formatDate(e.foundAt)}`, onclick: () => { selected = e.id; render(); } },
          h('img', { src: e.image, alt: '' }),
          h('span', null, formatDate(e.foundAt, 'short')),
        ),
      );
    }

    const theme = themeOf(entry.theme);
    const note = h('textarea', { class: 'note', maxlength: 600, rows: 4, placeholder: 'Write a few words about this one…', 'aria-label': 'Your note', 'data-testid': 'note' });
    note.value = entry.note;
    note.addEventListener('input', () => save.setNote(entry.id, note.value));

    const picture = entry.photo
      ? h('img', { src: entry.photo, alt: `The four-leaf clover where it grew on ${entry.planet}` })
      : h('img', { src: entry.image, alt: 'Your four-leaf clover', class: 'cutout', style: `background:linear-gradient(170deg, ${theme.sky.mid}, ${theme.sky.horizon})` });

    book.replaceChildren(
      h('div', { class: 'page left' }, h('h3', null, entries.length === 1 ? 'One clover' : `${entries.length} clovers`), grid),
      h(
        'div',
        { class: 'page right' },
        h('figure', { class: 'taped' }, h('i', { class: 'tape' }), picture),
        h('h3', null, entry.planet),
        h('p', { class: 'meta' }, `${theme.name} · found ${formatDate(entry.foundAt)}`),
        h('p', { class: 'meta' }, `Seed ${entry.seed}${entry.date ? ` · daily planet of ${formatDate(entry.date)}` : ''}`),
        note,
        h(
          'div',
          { class: 'row end wrap' },
          button('Postcard', () => actions.postcard(entry), { class: 'quiet', testid: 'journal-postcard' }),
          button('Visit again', () => { modals.closeAll(); actions.visit({ seed: entry.seed, kind: entry.kind, date: entry.date }); }, { testid: 'journal-visit' }),
        ),
      ),
    );
  };
  render();
  modals.show(modals.panel('Clover journal', 'journal', book));
}
