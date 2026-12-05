// The quiet celebration, and the postcard that follows.
import type { JournalEntry } from '../save/save';
import { button, h } from './dom';
import { drawPostcard, foundMessage } from './postcard';

export function foundCard(entry: JournalEntry, actions: { postcard(): void; wander(): void }): HTMLElement {
  return h(
    'div',
    { class: 'found-card', role: 'dialog', 'aria-label': 'Clover found' },
    h('h2', null, foundMessage(entry.kind)),
    h('p', null, `Pressed into your journal · ${entry.planet}`),
    h(
      'div',
      { class: 'row' },
      button('See your postcard', actions.postcard, { class: 'primary', testid: 'to-postcard' }),
      button('Keep wandering', actions.wander, { testid: 'found-wander' }),
    ),
  );
}

interface HostSaver { save(request: { filename: string; data: Blob }): Promise<unknown> }

/** Some hosts block ordinary downloads inside their frame and offer their own way to save. */
function hostSaver(): Promise<HostSaver | null> | null {
  const host = (window as unknown as { claude?: { use?(name: string): Promise<HostSaver | null> } }).claude;
  return host?.use ? host.use('downloads').catch(() => null) : null;
}

export function postcardView(
  entry: JournalEntry,
  actions: { label: string; testid: string; run(): void; primary?: boolean }[],
  notice: (text: string) => void,
): HTMLElement {
  const holder = h('img', { alt: `Postcard from ${entry.planet}: ${foundMessage(entry.kind)}`, 'data-testid': 'postcard' });
  const note = h('p', null, 'Press and hold, or right-click, the picture to keep a copy.');
  const hosted = hostSaver();
  const save = button('Save postcard', () => {
    if (!holder.src) return;
    const filename = `one-lucky-planet-${entry.seed.replace(/[^a-z0-9]+/gi, '-')}.jpg`;
    const instead = 'Press and hold, or right-click, the postcard to keep a copy.';
    if (hosted) {
      void hosted.then(async (saver) => {
        if (!saver) return notice(instead);
        const data = Uint8Array.from(atob(holder.src.slice(holder.src.indexOf(',') + 1)), (c) => c.charCodeAt(0));
        try {
          await saver.save({ filename, data: new Blob([data], { type: 'image/jpeg' }) });
        } catch (error) {
          if ((error as { code?: string }).code !== 'declined') notice(instead);
        }
      });
      return;
    }
    try {
      const a = h('a', { href: holder.src, download: filename });
      document.body.append(a);
      a.click();
      a.remove();
      notice('If nothing was saved, press and hold the postcard instead.');
    } catch {
      notice('Saving is blocked here. Press and hold the postcard instead.');
    }
  }, { icon: 'down', testid: 'save-postcard' });
  // No way to save here: no button that would do nothing.
  void hosted?.then((saver) => saver || save.remove());
  void drawPostcard(entry).then((canvas) => (holder.src = canvas.toDataURL('image/jpeg', 0.92)));
  return h(
    'div',
    { class: 'postcard-view', role: 'dialog', 'aria-label': 'Your postcard' },
    holder,
    h('div', { class: 'row' }, save, ...actions.map((a) => button(a.label, a.run, { testid: a.testid, class: a.primary ? 'primary' : '' }))),
    note,
  );
}
