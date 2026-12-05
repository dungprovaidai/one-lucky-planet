import './ui/styles.css';
import { Game } from './game/game';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const veil = document.getElementById('veil') as HTMLElement;
const query = new URLSearchParams(location.search);
const debug = query.has('debug');

function apologise(message: string) {
  veil.classList.remove('gone');
  veil.textContent = message;
}

// Let the veil paint before the planet is grown.
requestAnimationFrame(() =>
  setTimeout(() => {
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return apologise('This little planet needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.');
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      const game = new Game(canvas, ui, {
        debug,
        noLock: debug && query.has('nolock'),
        seed: debug ? (query.get('seed') ?? undefined) : undefined,
        theme: debug && query.has('theme') ? Number(query.get('theme')) : undefined,
      });
      game.boot();
      veil.classList.add('gone');
      if (debug) (window as unknown as { __olp: unknown }).__olp = game.debugHooks();
    } catch (error) {
      console.error(error);
      apologise('Something went wrong while growing the planet. Reloading the page may help.');
    }
  }, 30),
);
