// The panel under the window: what it says, which feature is suggested next, and the slider that moves
// the chosen feature, the same as the round handle on the window does.
import { message } from './message.js';

const NAMES = { open: 'Open', tilt: 'Tilt', lock: 'Lock', glass: 'Glass', seal: 'Seal', grid: 'Grid' };
const HOW = {
  open: 'Slide the sash up', tilt: 'Pull the sash toward you', glass: 'Pull the layers apart',
  lock: 'Slide across both locks', seal: 'Close the sash onto its seal', grid: 'Swipe across to add the grid'
};
const START = 'Try 3 things on the window to unlock your gift.';

export function createDock(dock, { onFeature, onControl }) {
  const say = dock.querySelector('#say'), tiles = dock.querySelector('#tiles'), control = dock.querySelector('#control'), shortcut = dock.querySelector('#shortcut'), cards = dock.querySelector('#cards');
  const tile = f => tiles.querySelector(`[data-f="${f}"]`), all = [...tiles.children];
  let chosen = null, timers = [];

  tiles.addEventListener('click', e => { const b = e.target.closest('.tile'); if (b) onFeature(b.dataset.f); });

  function write(...parts) {   // [text, class] pairs
    const p = document.createElement('p');
    p.append(...parts.filter(p => p && p[0]).map(([text, kind]) => {
      const el = document.createElement(kind === 'strong' ? 'strong' : 'span');
      if (kind && kind !== 'strong') el.className = kind;
      el.textContent = text; return el;
    }));
    if (say.firstChild && say.firstChild.isEqualNode(p)) return;   // already there: no second entrance
    say.replaceChildren(p);
    say.classList.remove('in'); void say.offsetWidth; say.classList.add('in');
  }

  const api = {
    say,
    phase(name) {
      if (!name) return dock.dataset.phase;
      dock.dataset.phase = name; api.quiet();
      // Rick, the film and the warranty come after the window during the game, and before it once the gift is theirs
      const next = name === 'game' ? control.nextElementSibling : tiles; if (next !== cards && cards.nextElementSibling !== next) next.before(cards);
      return name;
    },
    lead(text) { write([text, 'lead']); },
    message(text, more) { write([text, 'big'], more ? [' '] : null, more ? [more, 'more'] : null); },
    ask(f, first) { write([HOW[f], 'strong'], [' '], [first ? message.headStart || START : 'Drag it on the window, or use the slider.']); },
    // a key and the promise that came with it
    key(n, promise) { const { name, line } = message.said(promise); write([`Key ${n} of 3${name ? ': ' + name : ''}`, 'strong'], [' '], [line]); return line; },

    tried(list) { all.forEach(b => { const yes = list.includes(b.dataset.f); b.classList.toggle('tried', yes); b.setAttribute('aria-label', NAMES[b.dataset.f] + (yes ? ', key earned' : '')); }); },
    // the one green button; it calls a little louder the longer nobody taps
    next(tried) {
      api.quiet();
      const f = message.next(tried);
      if (!f) return;
      tile(f).classList.add('next');
      timers = [setTimeout(() => tiles.classList.add('nudge'), 5000), setTimeout(() => shortcut.classList.add('show-me'), 12000)];
    },
    plain() { all.forEach(b => b.setAttribute('aria-label', NAMES[b.dataset.f])); },
    quiet() { timers.forEach(clearTimeout); timers = []; tiles.classList.remove('nudge'); shortcut.classList.remove('show-me'); all.forEach(b => b.classList.remove('next')); },

    /* the feature in hand */
    choose(f, value = 0) {
      const label = document.createElement('label'), bar = document.createElement('input');
      chosen = f; dock.classList.add('using');
      all.forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f));
      label.textContent = NAMES[f]; label.htmlFor = bar.id = 'amount';
      Object.assign(bar, { type: 'range', min: 0, max: 100, step: 1 }); bar.setAttribute('aria-description', HOW[f]);
      const go = v => { bar.value = v; onControl(f, bar.value / 100); };
      bar.addEventListener('input', () => go(bar.value));
      // ten presses of an arrow key for the whole way, not a hundred
      bar.addEventListener('keydown', e => { const d = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key]; if (d) { e.preventDefault(); go(+bar.value + d); } });
      control.replaceChildren(label, bar);
      api.set(f, value);
    },
    set(f, value) {
      const bar = control.querySelector('input'); if (chosen !== f || !bar) return;
      const v = Math.round(value * 100); if (+bar.value !== v) bar.value = v; bar.style.setProperty('--at', v + '%');
    },
    leave() { chosen = null; dock.classList.remove('using'); control.replaceChildren(); all.forEach(b => b.removeAttribute('aria-pressed')); }
  };
  return api;
}
