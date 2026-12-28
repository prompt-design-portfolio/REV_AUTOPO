// The panel under the window: what it says, which feature is suggested next, and the slider that moves
// the chosen feature, the same as the round handle on the window does.
import { message, colors, colorNote, houses, houseWords, houseTag } from './message.js';

const NAMES = { open: 'Open', tilt: 'Tilt', lock: 'Lock', glass: 'Glass', seal: 'Seal', grid: 'Grid', color: 'Color' };
const HOW = {
  open: 'Slide the sash up', tilt: 'Pull the sash toward you', glass: 'Pull the layers apart',
  lock: 'Slide across both locks', seal: 'Close the sash onto its seal', grid: 'Swipe across to add the grid',
  color: 'Pick a color for the outside'
};
const START = 'Try 3 things on the window to unlock your gift.';

export function createDock(dock, { onFeature, onControl }) {
  const say = dock.querySelector('#say'), tiles = dock.querySelector('#tiles'), control = dock.querySelector('#control'), shortcut = dock.querySelector('#shortcut'), cards = dock.querySelector('#cards');
  const tile = f => tiles.querySelector(`[data-f="${f}"]`), all = [...tiles.children].filter(b => b.dataset.f !== 'color' || colors.length);
  let chosen = null, timers = [];
  if (!colors.length) tile('color').remove();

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

  // the colors of the outside, one tap each. The window comes in white
  function paints() {
    const box = document.createElement('fieldset'), title = document.createElement('legend'), row = document.createElement('div'), note = document.createElement('p');
    title.textContent = HOW.color; row.className = 'dabs'; note.className = 'shades'; note.textContent = colorNote;
    row.append(...colors.map(c => {
      const dab = document.createElement('label'), pick = document.createElement('input'), spot = document.createElement('i'), name = document.createElement('span');
      Object.assign(pick, { type: 'radio', name: 'outside', value: c.id, checked: message.color === c || (!message.color && c.id === 'white') }); spot.style.setProperty('--shade', c.shade); name.textContent = c.name;
      pick.addEventListener('change', () => onControl('color', c.id)); dab.append(pick, spot, name); return dab;
    }));
    // the one that is already on counts as a choice too
    row.addEventListener('click', e => { if (e.target.type === 'radio' && (message.color ? message.color.id : 'white') === e.target.value) onControl('color', e.target.value); });
    // the browser says nothing when a key is pressed on the one that is on already
    row.addEventListener('keydown', e => { if (e.target.type === 'radio' && e.target.checked && [' ', 'Enter'].includes(e.key)) { e.preventDefault(); onControl('color', e.target.value); } });
    // the live window can show them on another kind of wall: the last one in the row, and square, because it is no color
    if (houseWords && houseTag && houses.length > 1) {
      const next = document.createElement('button'); next.type = 'button'; next.className = 'house'; next.setAttribute('aria-label', houseWords);
      next.innerHTML = '<i><svg viewBox="0 0 28 28" aria-hidden="true"><use href="#i-house"/></svg></i><span></span>'; next.lastChild.textContent = houseTag; next.addEventListener('click', () => onControl('house')); row.append(next);
    }
    box.append(title, row); if (colorNote) box.append(note); return box;
  }

  // in place of the slider once a part has been moved all the way: one wide button for what comes next. Beside the colors it is one more line
  function onward(f, go) {
    const words = message.onward(f); control.querySelector('.onward')?.remove(); if (!words) return;
    const b = document.createElement('button'), here = control.contains(document.activeElement); b.type = 'button'; b.className = 'go onward'; b.textContent = words; b.addEventListener('click', go);
    if (control.classList.contains('paints')) control.append(b); else { control.classList.add('on'); control.replaceChildren(b); if (here) b.focus({ preventScroll: true }); }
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
    // how to move it and why it matters to them. With the first one also what the three moves are for
    ask(f, first) { const why = message.ask(f); write([HOW[f], 'strong'], [' '], [[why || (first ? '' : f === 'color' ? 'Tap one to see it on the window.' : 'Drag it on the window, or use the slider.'), first && (message.headStart || START)].filter(Boolean).join(' ')]); },
    // a key, the promise that came with it and what the move did for them
    key(n, move, promise) { const { name, line } = message.said(move, promise); write([`Key ${n} of 3${name ? ': ' + name : ''}`, 'strong'], [' '], [line]); return line; },

    tried(list) { all.forEach(b => { const yes = list.includes(b.dataset.f); b.classList.toggle('tried', yes); b.setAttribute('aria-label', NAMES[b.dataset.f] + (yes ? ', key earned' : '')); }); },
    // the one green button; it calls a little louder the longer nobody taps
    next(tried) {
      api.quiet();
      const f = message.next(tried);
      if (!f) return;
      tile(f).classList.add('next'); onward(f, () => onFeature(f));
      timers = [setTimeout(() => tiles.classList.add('nudge'), 5000), setTimeout(() => shortcut.classList.add('show-me'), 12000)];
    },
    unlock(go) { onward('unlock', go); },
    plain() { all.forEach(b => b.setAttribute('aria-label', NAMES[b.dataset.f])); },
    quiet() { timers.forEach(clearTimeout); timers = []; tiles.classList.remove('nudge'); shortcut.classList.remove('show-me'); all.forEach(b => b.classList.remove('next')); },

    /* the feature in hand */
    choose(f, value = 0) {
      const label = document.createElement('label'), bar = document.createElement('input');
      chosen = f; dock.classList.add('using'); control.classList.remove('on'); control.classList.toggle('paints', f === 'color');
      all.forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f));
      if (f === 'color') { control.replaceChildren(paints()); return; }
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
    leave() { chosen = null; dock.classList.remove('using'); control.classList.remove('paints', 'on'); control.replaceChildren(); all.forEach(b => b.removeAttribute('aria-pressed')); }
  };
  return api;
}
