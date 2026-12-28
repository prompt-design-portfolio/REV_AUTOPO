// Make it yours: once the gift is unlocked, a grid for the window beside its color. An offer in the panel that one tap takes
// or skips; the green button stays where it is. Loaded after the first view. The words are under "yours" in js/copy.js.
import { yours, message, colors } from './message.js';

const make = (tag, name, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...kids); return e; };
const button = (name, words) => { const b = make('button', name, make('span', '', words)); b.type = 'button'; return b; };
// the patterns as small drawings: both sashes, and where their bars run (js/stage/grids.js builds them)
const BARS = { colonial: 'M11.7 4v13M18.3 4v13M5 10.500h20M11.7 21v13M18.3 21v13M5 27.500h20', prairie: 'M8.8 4v13M21.2 4v13M5 7.800h20M5 13.200h20M8.8 21v13M21.2 21v13M5 24.800h20M5 30.200h20', french: 'M8.8 4v13M21.2 4v13M5 10.500h20M8.8 21v13M21.2 21v13M5 27.500h20', none: '' };
const drawing = id => `<svg viewBox="0 0 30 38" aria-hidden="true"><path class="t" d="M5 4h20v13H5zM5 21h20v13H5z"/><path class="f" d="M2.5 1.500h25v35h-25zM5 4h20v13H5zM5 21h20v13H5z"/><path class="b" d="${BARS[id] || ''}"/></svg>`;

// the styles of this part come with it, and it is not shown before they are there
const dressed = new Promise(done => { const l = make('link'); l.rel = 'stylesheet'; l.href = new URL('../css/yours.css', import.meta.url).href; l.onload = () => done(true); l.onerror = () => done(false); document.head.append(l); });

export async function createYours({ dock, onOpen, onClose, onGrid, onSkip, onFirst }) {
  if (!yours || !await dressed) return null;
  let open = false, shown = false, picked = false;

  const go = button('y-go'), skip = button('link y-skip', yours.skip), offer = make('div', '', go, skip); offer.id = 'yours-offer'; offer.hidden = true;
  const words = go.firstElementChild, title = make('h2', '', yours.title), done = button('y-done', yours.done), box = make('div', '', make('div', 'y-head', title, done)); box.id = 'yours'; box.hidden = true; title.tabIndex = -1;
  const says = make('p', 'y-says'); says.id = 'y-says';

  function row(name, legend, list, kind) {
    const set = make('fieldset', kind), rows = make('div', 'y-row');
    rows.append(...list.map(o => {
      const pick = make('input'), l = make('label', '', pick); Object.assign(pick, { type: 'radio', name, value: o.id });
      if (kind === 'y-patterns') l.insertAdjacentHTML('beforeend', drawing(o.id)); else if (o.says) pick.setAttribute('aria-description', o.says);
      l.append(make('span', '', o.name)); pick.addEventListener('change', () => choose(name, o.id)); return l;
    }));
    set.append(make('legend', '', legend), rows); return set;
  }
  box.append(row('pattern', yours.pattern, yours.patterns, 'y-patterns'), row('style', yours.style, yours.styles, 'y-styles'), says);
  dock.querySelector('#say').after(offer); dock.querySelector('#control').before(box);
  // on pictures, the moving parts still have the grid that the window came with. That is said beside them
  if (yours.other) { const p = make('p', '', yours.other); p.id = 'yours-other'; dock.querySelector('#control').after(p); }

  // A pattern without a style yet takes the first style, and a style without bars takes the first pattern. Both show as picked
  let last = { pattern: yours.patterns.find(p => p.id !== 'none').id, style: yours.styles[0].id };
  function choose(what, id) {
    const was = message.grid, pattern = what === 'pattern' ? id : was && was.style ? was.pattern.id : last.pattern, style = what === 'style' ? id : was && was.style ? was.style.id : last.style;
    if (pattern !== 'none') last = { pattern, style };
    message.setGrid(pattern, pattern === 'none' ? '' : style); api.chose(); mark(); onGrid(message.grid);
  }
  function mark() {
    const g = message.grid, now = { pattern: g ? g.pattern.id : '', style: g && g.style ? g.style.id : '' };
    for (const i of box.querySelectorAll('input')) i.checked = now[i.name] === i.value;
    says.textContent = g && g.style ? g.style.says : ''; document.documentElement.classList.toggle('own-grid', !!g);
    // the offer says what they picked, for whoever wants to change it
    const mine = (g || picked) && [g && g.pattern.name, g && g.style && g.style.name, message.color && message.color.name].filter(Boolean).join(', ');
    words.replaceChildren(make('b', '', yours.title), ' ', make('small', '', mine || yours.text)); offer.classList.toggle('made', !!mine);
  }
  // the open choices have a step of their own in the history: the phone's Back button closes them, not the page
  const held = () => !!(history.state && history.state.yours);
  addEventListener('popstate', () => { if (open && !held()) shut(); else if (!open && held()) history.back(); });      // and a step that is left over goes by itself
  const lay = () => { offer.hidden = !shown || open || (message.skippedGrid && !message.grid); box.hidden = !open; dock.classList.toggle('yours', open); dock.classList.toggle('yours-ask', !offer.hidden && !message.grid); };

  function shut() { open = false; mark(); lay(); onClose(picked || !!message.grid); (offer.hidden ? dock.querySelector('#claim2') : go).focus({ preventScroll: true }); }
  const api = {
    get open() { return open; },
    // is this the time for it? Only between the unlock and the request
    at(yes) { shown = yes; if (open) { open = false; } mark(); lay(); },
    show() { if (open || !shown) return; open = true; if (!held()) history.pushState({ yours: 1 }, ''); mark(); lay(); onOpen(); title.focus({ preventScroll: true }); },
    close() { if (!open) return; shut(); if (held()) history.back(); },
    // something was picked here: a grid, or a color from the row below it
    chose() { if (!picked) { picked = true; onFirst(); } },
    forget() { if (open && held()) history.back(); picked = open = shown = false; message.setGrid(); last = { pattern: yours.patterns.find(p => p.id !== 'none').id, style: yours.styles[0].id }; mark(); lay(); }
  };
  if (!colors.length) box.classList.add('plain');
  go.addEventListener('click', () => api.show()); done.addEventListener('click', () => api.close());
  skip.addEventListener('click', () => { message.setGrid('skipped'); lay(); onSkip(); dock.querySelector('#claim2').focus({ preventScroll: true }); });
  mark(); return api;
}
