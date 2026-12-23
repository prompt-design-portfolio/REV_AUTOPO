// The two pages that come up over the window: the installation film and the warranty. Made when they are first asked for.
import { settings } from './state.js';
import { step } from './events.js';
import warranty from './warranty.js';

const el = (tag, name, text, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; if (text) e.textContent = text; e.append(...kids); return e; };

function film() {
  const video = el('video'), box = el('div', 'film', '', video, el('p', '', '29 seconds, no sound.', el('span', 'turn', ' Turn your phone for a larger picture.')));
  Object.assign(video, { controls: true, playsInline: true, muted: true, preload: 'none', poster: 'img/installation.webp', src: settings.installVideo });
  video.setAttribute('playsinline', ''); video.setAttribute('aria-label', 'A Thompson Creek crew at work on a house, speeded up. No sound.');
  video.addEventListener('error', () => { video.replaceWith(el('p', 'sorry', "The video didn't load. Please try again.")); });
  return { title: 'Watch an installation', box, dark: true, open() { if (!matchMedia('(prefers-reduced-motion:reduce)').matches) video.play().catch(() => {}); }, close() { video.pause(); } };
}

function terms() {
  const w = warranty, g = w.guarantee, star = () => { const s = el('i', 'star', '★'); s.setAttribute('aria-label', 'transferable once'); s.setAttribute('role', 'img'); return s; };
  const rows = w.covered.map(([what, long, moves]) => { const td = el('td', '', long); if (moves) td.append(' ', star()); const th = el('th', '', what); th.scope = 'row'; return el('tr', '', '', th, td); });
  const list = el('ol', '', '', ...g.points.map(([text, small]) => el('li', '', '', el('p', '', text), el('details', '', '', el('summary', '', g.smallPrint), el('p', '', small)))));
  return {
    title: 'Our warranty', open() {}, close() {},
    box: el('div', 'terms-page', '',
      el('p', 'product', w.product), el('h3', 'big', w.title), el('table', '', '', el('tbody', '', '', ...rows)), el('p', 'note', w.star), el('p', 'note', w.governs),
      el('h3', '', 'What is not covered'), el('p', '', w.notCovered), el('p', '', w.voids),
      el('h3', '', 'How to claim or transfer'), el('p', '', w.claim), el('p', '', w.transfer),
      el('h3', '', g.title), el('p', '', g.intro), list)
  };
}

export function createMore({ after, onOpen, onClose, onClaim }) {
  const pages = {}, title = el('h2'), close = el('button', 'shut'), body = el('div', 'inside'), go = el('button', 'go', 'Claim my gift'), foot = el('div', 'foot', '', go);
  title.id = 'm-title'; title.tabIndex = -1; close.type = go.type = 'button'; close.setAttribute('aria-label', 'Close');
  close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const sheet = el('div', 'sheet', '', el('div', 'strip', '', title, close), body, foot);
  sheet.id = 'more'; sheet.hidden = true; for (const [k, v] of [['role', 'dialog'], ['aria-modal', 'true'], ['aria-labelledby', 'm-title']]) sheet.setAttribute(k, v);
  after.after(sheet);
  let now = null, mark = 0;
  const held = () => !!(history.state && history.state.more);

  function open(name, claim) {
    if (now) return;
    now = pages[name] = pages[name] || (name === 'install' ? film() : terms()); mark++;
    title.textContent = now.title; body.replaceChildren(now.box); body.scrollTop = 0; sheet.classList.toggle('dark', !!now.dark);
    foot.hidden = !claim; go.textContent = claim || '';
    sheet.classList.remove('leaving'); sheet.hidden = false; title.focus({ preventScroll: true });
    if (!held()) history.pushState({ more: 1 }, '');       // the phone's Back button closes the page over the window, not the site
    now.open(); step(name + '_opened'); onOpen();
  }
  function leave() {
    now.close(); now = null; const mine = ++mark; sheet.classList.add('leaving');
    setTimeout(() => { if (mine === mark) { sheet.hidden = true; sheet.classList.remove('leaving'); } }, 280);
  }
  function shut() { if (!now) return; leave(); if (held()) history.back(); onClose(); }
  addEventListener('popstate', () => { if (now && !held()) { leave(); onClose(); } });
  close.addEventListener('click', shut);
  // straight on to the form: it takes over this page's step in the history
  go.addEventListener('click', () => { if (!now) return; if (held()) history.replaceState({ form: 1 }, ''); leave(); onClaim(); });
  return { open, close: shut, sheet, get isOpen() { return !!now; } };
}
