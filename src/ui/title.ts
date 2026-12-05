// The title: words on one side, the little planet turning on the other.
import { button, h } from './dom';
import { icon } from './icons';

export interface TitleActions {
  play(): void;
  random(): void;
  seed(): void;
  archive(): void;
  journal(): void;
  settings(): void;
}

export class TitleScreen {
  readonly root: HTMLElement;
  private today = h('div', { class: 'today', 'data-testid': 'today' });

  constructor(a: TitleActions) {
    this.root = h(
      'main',
      { class: 'title-screen gone' },
      h('header', { class: 'brand' }, h('h1', null, 'One Lucky Planet', icon('clover')), h('p', null, 'One little world. One little piece of luck.')),
      h(
        'nav',
        { class: 'menu', 'aria-label': 'Main menu' },
        button('Play Today’s Planet', a.play, { icon: 'play', class: 'primary', testid: 'play' }),
        button('Random Planet', a.random, { icon: 'dice', testid: 'random' }),
        button('Enter Seed', a.seed, { icon: 'seed', testid: 'seed' }),
        button('Planet Archive', a.archive, { icon: 'calendar', testid: 'archive' }),
        button('Clover Journal', a.journal, { icon: 'book', testid: 'journal' }),
        button('Settings', a.settings, { icon: 'gear', testid: 'settings' }),
      ),
      this.today,
    );
  }

  setToday(text: string, found: boolean) {
    this.today.replaceChildren(document.createTextNode(text));
    if (found) this.today.append(icon('clover'), document.createTextNode('found'));
  }

  visible(on: boolean) {
    this.root.classList.toggle('gone', !on);
    if (on) this.root.removeAttribute('inert');
    else this.root.setAttribute('inert', '');
  }
}
