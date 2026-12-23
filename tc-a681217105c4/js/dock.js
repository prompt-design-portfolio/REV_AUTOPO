// The panel under the window: what it says, which feature is suggested next, and the handle for the
// chosen feature once the gift is unlocked.
import { ORDER, featureLine } from './state.js';

const NAMES = { open: 'Open', tilt: 'Tilt', lock: 'Lock', glass: 'Glass', seal: 'Seal', grid: 'Grid' };
const SLIDES = new Set(['open', 'tilt', 'glass']);

export function createDock(dock, { onFeature, onControl }) {
  const say = dock.querySelector('#say'), tiles = dock.querySelector('#tiles'), control = dock.querySelector('#control'), shortcut = dock.querySelector('#shortcut');
  const tile = f => tiles.querySelector(`[data-f="${f}"]`), all = [...tiles.children];
  let chosen = null, moved = false, timers = [];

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
    phase(name) { if (name) { dock.dataset.phase = name; api.quiet(); } return dock.dataset.phase; },
    lead(text) { write([text, 'lead']); },
    message(text) { write([text, 'big']); },
    key(n, feature) {
      if (n < 3) { write([`Key ${n} of 3`, 'strong'], [' '], [featureLine(feature)]); return; }
      write(['Key 3 of 3', 'strong']); say.classList.remove('in');   // the lights go down at once: only this can be read, and it cannot wait to fade in
    },

    down(f, yes) { tile(f).classList.toggle('down', yes); },
    tried(list) { all.forEach(b => { const yes = list.includes(b.dataset.f); b.classList.toggle('tried', yes); b.setAttribute('aria-label', NAMES[b.dataset.f] + (yes ? ', key earned' : '')); }); },
    // the one green button; it calls a little louder the longer nobody taps
    next(tried) {
      api.quiet();
      const f = ORDER.find(name => !tried.includes(name));
      if (!f) return;
      tile(f).classList.add('next');
      timers = [setTimeout(() => tiles.classList.add('nudge'), 5000), setTimeout(() => shortcut.classList.add('show-me'), 12000)];
    },
    quiet() { timers.forEach(clearTimeout); timers = []; tiles.classList.remove('nudge'); shortcut.classList.remove('show-me'); all.forEach(b => b.classList.remove('next')); },

    /* after the unlock */
    explore() { api.tried([]); all.forEach(b => b.setAttribute('aria-label', NAMES[b.dataset.f])); api.choose('open', 0); },
    choose(f, value) {
      chosen = f; moved = false;
      all.forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f));
      control.replaceChildren();
      if (SLIDES.has(f)) {
        const label = document.createElement('label'), bar = document.createElement('input');
        label.textContent = NAMES[f]; label.htmlFor = bar.id = 'amount';
        Object.assign(bar, { type: 'range', min: 0, max: 100, step: 1 });
        bar.addEventListener('input', () => { moved = true; bar.style.setProperty('--at', bar.value + '%'); onControl(f, bar.value / 100); });
        control.append(label, bar);
      } else {
        const name = document.createElement('span'), sw = document.createElement('button');
        name.className = 'name'; name.id = 'sw-name'; name.textContent = NAMES[f];
        sw.type = 'button'; sw.className = 'switch'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-labelledby', 'sw-name');
        sw.addEventListener('click', () => { moved = true; const yes = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', yes); onControl(f, yes ? 1 : 0); });
        control.append(name, sw);
      }
      api.set(f, value);
    },
    set(f, value) {
      if (chosen !== f || moved) return;
      const bar = control.querySelector('input'), sw = control.querySelector('.switch');
      if (bar) { bar.value = Math.round(value * 100); bar.style.setProperty('--at', bar.value + '%'); }
      if (sw) sw.setAttribute('aria-checked', value > .5);
    },
    leaveExplore() { chosen = null; control.replaceChildren(); all.forEach(b => b.removeAttribute('aria-pressed')); }
  };
  return api;
}
