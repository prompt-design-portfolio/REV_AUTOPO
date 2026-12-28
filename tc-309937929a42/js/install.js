// The installation film, seen through one of our windows: the sash slides up, the film plays behind it, and the
// tiles and the slider from the game lead through the work. The camera never moved, so at the end the first and the
// last moment can be laid over each other and compared.
import { step } from './events.js';

// [second in the film where it begins, name on the tile, heading, words, picture on the tile]
// The words say only what can be seen in the film.
const HOUSE = 'M3 12.6 14 4l11 8.6M5.2 11v13.5h17.6V11';
const STEPS = [
  [0, 'Upper', 'Starting upstairs', 'Old windows come out and new ones go in.', `<path class="t" d="M8.6 12.4h3.8v4H8.6zM15.6 12.4h3.8v4h-3.8z"/><path d="${HOUSE}M8.6 12.4h3.8v4H8.6zM15.6 12.4h3.8v4h-3.8z"/>`],
  [3, 'Lower', 'Then downstairs', 'The ground floor windows are next.', `<path class="t" d="M8.6 16h3.8v5H8.6zM15.6 16h3.8v5h-3.8z"/><path d="${HOUSE}M8.6 16h3.8v5H8.6zM15.6 16h3.8v5h-3.8z"/>`],
  [8.2, 'Center', 'The big one', 'The large window over the door comes out, and a new one goes up the ladder.', '<path class="t" d="M4.5 6h19v14h-19z"/><path d="M4.5 6h19v14h-19zM10.8 6v14M17.2 6v14M4.5 13h19M3 23.5h22"/>'],
  [13, 'Outside', 'Around the outside', 'The crew works around the outside of the windows.', '<path class="t" d="M10 7h8v4h-8zM9.2 14.6h9.6v4H9.2z"/><path d="M10.6 3.5 7.5 24.5M17.4 3.5l3.1 21M10 7.4h8M9.5 11h9M9 14.6h10M8.5 18.2h11M8 21.8h12"/>'],
  [24.4, 'Done', 'All cleaned up', 'Ladders down, tools packed, and the truck pulls away.', '<path class="t" d="M5.2 11 14 4l8.8 7v13.5H5.2z"/><path d="M3 12.6 14 4l11 8.6M5.2 11v13.5h17.6V11M9.8 16.8l3 3 5.6-6"/>'],
];

const PAGE = `
<div class="bay"><div class="frame"><div class="view">
 <video playsinline muted preload="auto" poster="img/installation.webp" aria-label="A Thompson Creek crew at work on a house, sped up. No sound."></video>
 <div class="first" aria-hidden="true"><img src="img/installation.webp" alt=""></div>
 <b class="mark">Start</b><b class="mark last">Finish</b>
 <input class="wipe" type="range" min="0" max="100" value="50" aria-label="Compare the start and the finish">
 <div class="knob" aria-hidden="true"><i><svg viewBox="0 0 24 24"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/></svg></i></div>
 <div class="sash" aria-hidden="true"></div>
 <div class="shine"></div>
 <button class="full" type="button" aria-label="Full screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
</div></div></div>
<div class="steps">
 <div class="say" aria-live="polite"><p></p></div>
 <div class="tiles" role="group" aria-label="Steps of the installation">${STEPS.map(s => `<button class="tile" type="button"><svg viewBox="0 0 28 28" aria-hidden="true">${s[4]}</svg><span>${s[1]}</span></button>`).join('')}</div>
 <div class="row"><button class="hold" type="button" aria-label="Play"></button><input type="range" min="0" max="29" step="0.1" value="0" aria-label="Place in the film"></div>
 <button class="link" type="button"><span>See the 50-year warranty</span></button>
</div>`;

export function createFilm({ src, play, onTerms }) {
  const box = document.createElement('div'); box.className = 'film-page'; box.innerHTML = PAGE;
  const q = s => box.querySelector(s), view = q('.view'), video = q('video'), say = q('.say p'), hold = q('.hold'), bar = q('.row input'), wipe = q('.wipe'), knob = q('.knob'), tiles = [...box.querySelectorAll('.tile')], link = q('.link');
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let here = -1, open = false, wanted = null, tick = 0, ended = false, rising = 0;
  video.src = src; if (!onTerms) link.remove(); else link.addEventListener('click', onTerms);

  const tell = (head, words) => { const b = document.createElement('strong'); b.textContent = head; say.replaceChildren(b, ' ' + words); };
  const long = () => video.duration || 29.3;
  function show(sound) {
    const t = wanted === null ? video.currentTime : wanted, at = ended ? STEPS.length - 1 : Math.max(0, STEPS.filter(s => t >= s[0] - .05).length - 1);
    bar.style.setProperty('--at', t / long() * 100 + '%'); box.style.setProperty('--sun', t / long());
    if (wanted === null) bar.value = t;
    bar.setAttribute('aria-valuetext', `${Math.round(t)} of ${Math.round(long())} seconds`);
    if (at === here) return;
    if (sound && at > here) play('seat', { gain: .55 });
    here = at; tiles.forEach((b, i) => { b.classList.toggle('tried', i < at || (ended && i === at)); b.setAttribute('aria-pressed', i === at && !ended); });
    if (!ended) tell(STEPS[at][2], STEPS[at][3]);
  }
  function run() { cancelAnimationFrame(tick); show(true); if (!video.paused && !video.ended) tick = requestAnimationFrame(run); }
  // one jump at a time: the next one waits until the picture is there, so the film keeps up with a finger
  function go(t) { wanted = Math.min(t, long() - .05); if (ended) again(); show(); if (!video.seeking) video.currentTime = wanted; }
  video.addEventListener('seeked', () => { if (wanted !== null && Math.abs(video.currentTime - wanted) > .06) video.currentTime = wanted; else { wanted = null; show(); } });
  function again() { ended = false; here = -1; view.classList.remove('compare', 'lit'); }
  function start() { if (ended) { again(); video.currentTime = 0; } video.play().catch(() => {}); }

  function split(x) { wipe.value = x; view.style.setProperty('--x', x + '%'); }
  function finish() {
    if (ended || !open) return;
    ended = true; wanted = null; here = -1; show(); step('install_finished');
    tell('Start to finish', 'Drag across the picture to compare.');
    split(50); view.classList.add('compare', 'lit'); play('shine', { gain: .8 });
  }
  const drag = e => { const r = view.getBoundingClientRect(); view.classList.add('known'); split(Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100))); };
  view.addEventListener('pointerdown', e => { if (!ended || !e.isPrimary || e.target.closest('button')) return; e.preventDefault(); view.setPointerCapture(e.pointerId); view.classList.add('held'); drag(e); });
  view.addEventListener('pointermove', e => { if (view.classList.contains('held')) drag(e); });
  for (const e of ['pointerup', 'pointercancel']) view.addEventListener(e, () => view.classList.remove('held'));
  wipe.addEventListener('input', () => { view.classList.add('known'); split(+wipe.value); });

  tiles.forEach((b, i) => b.addEventListener('click', () => { play('tap'); go(STEPS[i][0] + .02); if (video.paused) start(); }));
  bar.addEventListener('input', () => go(+bar.value));
  hold.addEventListener('click', () => { if (video.paused || ended) start(); else video.pause(); });
  const label = () => { const on = !video.paused && !video.ended; hold.dataset.on = on; hold.setAttribute('aria-label', on ? 'Pause' : ended ? 'Play again' : 'Play'); };
  video.addEventListener('play', () => { label(); run(); }); video.addEventListener('pause', label); video.addEventListener('ended', () => { finish(); label(); });
  video.addEventListener('loadedmetadata', () => { bar.max = Math.floor(video.duration * 10) / 10; });
  video.addEventListener('error', () => { if (!open) return; box.classList.add('broken'); tell("The video didn't load.", 'Please close this page and try again.'); });
  // the phone's own full screen, with its own buttons
  q('.full').addEventListener('click', () => { if (video.requestFullscreen) video.requestFullscreen().catch(() => {}); else if (video.webkitEnterFullscreen) try { video.webkitEnterFullscreen(); } catch { /* not ready yet */ } });
  video.addEventListener('fullscreenchange', () => { video.controls = document.fullscreenElement === video; });
  if (!video.requestFullscreen && !video.webkitEnterFullscreen) q('.full').remove();

  return {
    title: 'Watch an installation', box, look: 'film',
    open() {
      open = true; if (box.classList.contains('broken')) { box.classList.remove('broken'); video.load(); }
      again(); view.classList.remove('known', 'up'); video.currentTime = 0; show();
      if (calm) { view.classList.add('up'); return; }        // still until the play button is tapped
      rising = setTimeout(() => { view.classList.add('up'); play('slide'); start(); }, 420);
    },
    close() { open = false; clearTimeout(rising); cancelAnimationFrame(tick); video.pause(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
  };
}
