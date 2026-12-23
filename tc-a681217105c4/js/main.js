// The whole visit, from the box to the thank-you. Each part of the screen has its own file;
// this one decides what happens next.
import { progress, remember, forget, sound, settings, versionB, ORDER } from './state.js';
import { step, recount } from './events.js';
import { createShow } from './show.js';
import { createLock } from './keys.js';
import { createLabels } from './labels.js';
import { createDock } from './dock.js';
import { createUnlock } from './unlock.js';
import { createForm } from './form.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const wait = ms => new Promise(r => setTimeout(r, ms));
const still = matchMedia('(prefers-reduced-motion: reduce)'), reduced = () => still.matches;
const announce = text => { $('live').textContent = ''; setTimeout(() => { $('live').textContent = text; }, 40); };
const buzz = ms => { try { if (!reduced() && navigator.vibrate) navigator.vibrate(ms); } catch { /* not every phone */ } };
const OFFER = 'Buy one, get one 40% off';
const test = new URLSearchParams(location.search).get('view') === 'test';

/* ---- sound ---- */
let sounds = null, touched = false;
const audio = {
  play(cue, options) { try { if (sounds) sounds.play(cue, options); } catch { /* silent */ } },
  hush() { try { if (sounds && sounds.stop) sounds.stop(.2); } catch { /* silent */ } }
};
const wakeSound = () => { touched = true; try { if (sounds) sounds.unlock(); } catch { /* silent */ } };
for (const kind of ['click', 'touchend', 'keydown']) document.addEventListener(kind, wakeSound, { capture: true, passive: true });
function paintSound() { const on = sound.on; $('sound').dataset.on = on; $('sound').lastElementChild.textContent = on ? 'Sound on' : 'Sound off'; }
$('sound').addEventListener('click', () => { sound.on = !sound.on; paintSound(); try { if (sounds) sounds.setMuted(!sound.on); } catch { /* silent */ } audio.play('tap'); });
paintSound();
const soundReady = import('./audio.js').then(m => { sounds = m.audio || m.default || null; if (sounds && sounds.muted === sound.on) sounds.setMuted(!sound.on); }).catch(() => {});

/* ---- the words that depend on the settings ---- */
root.classList.toggle('ended', settings.ended);
if (versionB) { if (versionB.line) $('line').textContent = versionB.line; if (versionB.button) $('open').textContent = versionB.button; }
if (!settings.live) { $('banner').hidden = false; root.style.setProperty('--banner', '32px'); }
if (settings.licence) { $('fine').textContent = settings.licence; $('fine').hidden = false; }
{ const t = settings.ended ? '' : [settings.terms, settings.endsLine].filter(Boolean).join(' '); $('r-terms').textContent = t; $('r-terms').hidden = !t; }

/* ---- the parts ---- */
const dockEl = $('dock'), reward = $('reward'), app = $('app'), scene = $('scene');
const show = createShow({ canvas: $('view'), scene, root, reduced, debug: test });
const lock = createLock($('rail'), $('fx'), reduced);
const dock = createDock(dockEl, { onFeature, onControl: (f, v) => show.setControl(f, v) });
const labels = createLabels($('labels'), () => { const i = windowSpace(); return { top: i.top, left: i.left, right: innerWidth - i.right, bottom: innerHeight - i.bottom }; });
const unlock = createUnlock({ dock: dockEl, lock, fx: $('fx'), reward, card: $('card'), shine: $('shine'), show, audio, buzz, reduced });
const form = createForm({ sheet: $('sheet'), onOpen: formOpened, onClose: formClosed, onEnd: formEnded, announce, buzz });

show.on('cue', ({ name, ...how }) => { audio.play(name, how); if (name === 'lock_snap' || name === 'seat') buzz(12); });
show.on('buzz', ({ ms }) => buzz(ms));
show.on('tap', ({ mode, feature }) => { if (mode === 'window' && feature) onFeature(feature); });   // touching the part itself works too
show.on('label', d => labels.take(d));
show.on('no3d', () => step('no_3d'));

/* ---- how much of the screen the interface covers ---- */
const wide = () => matchMedia('(min-width:640px) and (orientation:landscape),(min-width:1000px)').matches;
// Large text: the heading gives way until the button is on the screen, the box can be seen and nothing touches the logo.
function fitWords() {
  const words = $('words'), title = words.querySelector('h1'), roof = $('top').getBoundingClientRect().bottom;
  for (let fit = 1; fit > .45; fit -= .05) {
    words.style.setProperty('--fit', fit);
    if (title.scrollWidth <= title.clientWidth && title.getBoundingClientRect().top >= roof && $('zone').clientHeight >= innerHeight * .1 && $('open').getBoundingClientRect().bottom < innerHeight - 8) break;
  }
}
// and "40% off" stays whole on its card. The holder has a size only while the card is showing.
new ResizeObserver(() => {
  const big = $('card').querySelector('.r-big b');
  big.style.setProperty('--fit', 1);
  if (big.scrollWidth > big.clientWidth) big.style.setProperty('--fit', .99 * big.clientWidth / big.scrollWidth);
}).observe($('holder'));
function giftSpace() {
  fitWords();
  const r = $('zone').getBoundingClientRect();   // the live box stands exactly where its picture was
  return { top: r.top, right: innerWidth - r.right, bottom: innerHeight - r.bottom, left: r.left };
}
function windowSpace() {
  const box = dockEl.getBoundingClientRect(), top = $('top').getBoundingClientRect().bottom + 4;
  if (!box.width) return { top, right: 0, bottom: 240, left: 0 };
  return wide() ? { top, right: innerWidth - box.left + 8, bottom: 12, left: 12 } : { top, right: 0, bottom: innerHeight - box.top + 6, left: 0 };
}
function fitScene() {
  if (phase === 'gift') { show.setInsets(giftSpace()); return; }
  const space = windowSpace();
  if (phase === 'unlocking' || phase === 'reward') space.left = space.right = 0;   // no panel now: the window, the lock and the card share the middle
  show.setInsets(space);
}
let fitting = 0;
addEventListener('resize', () => { cancelAnimationFrame(fitting); fitting = requestAnimationFrame(() => { if (!form.isOpen && phase !== 'opening') fitScene(); }); });

/* ---- the visit ---- */
// gift -> opening -> game -> unlocking -> reward -> explore -> done.   ended: the offer is over
let phase = 'gift', tapped = 0, inView = 0, raised = false, skipOK = false, night = false;
const cssReady = new Promise(r => { const l = document.querySelector('link[href="css/app.css"][rel=stylesheet]'); if (l.sheet && l.media !== 'print') r(); else l.addEventListener('load', r); }).then(() => { dockEl.hidden = false; });
const WINDOW_WORDS = 'A white double-hung window. Drag to turn it, or use the buttons to try each feature.';

function restPhase() { return progress.sent ? 'done' : settings.ended ? 'ended' : progress.unlocked ? 'explore' : 'game'; }

function toWindow() {
  root.dataset.screen = 'window'; root.classList.add('on-window');
  scene.setAttribute('aria-label', WINDOW_WORDS);
}

// put the panel in the state that fits what has been earned
function settle({ quiet = false } = {}) {
  phase = restPhase(); raised = true; $('tiles').classList.remove('wait');
  dock.phase(phase);
  lock.show(progress.unlocked ? 3 : progress.keys.length);
  $('again').hidden = phase === 'game' || settings.ended;   // no way back to a gift that is over
  $('claim2').textContent = phase === 'ended' ? 'Get my free estimate' : 'Claim my gift';
  if (phase === 'game') {
    dock.leaveExplore(); dock.tried(progress.keys);
    const n = progress.keys.length;
    if (n) dock.key(n, progress.keys[n - 1]); else dock.lead('Try 3 things on the window to unlock your gift.');
    dock.next(progress.keys);
  } else {
    dock.explore();
    if (phase === 'done' && !quiet) dock.message("We have your request. We'll call you to set up your free estimate.");
    if (phase === 'ended') dock.lead('This offer has ended. You can still request a free estimate.');
  }
}

/* arrive */
async function arrive() {
  step('arrived');
  if (progress.opened || settings.ended) {
    phase = 'window'; root.classList.remove('tapped'); toWindow(); show.start('window');
    await cssReady; settle(); fitScene();
  } else {
    root.dataset.screen = 'gift';
    fitScene(); show.start('gift');
  }
}
const loaded = new Promise(r => show.on('loaded', r));
Promise.race([loaded, wait(6000)]).then(() => soundReady).then(() => { try { if (sounds) { sounds.load(); if (touched) sounds.unlock(); } } catch { /* silent */ } });

/* the open */
async function openGift(when) {
  if (phase !== 'gift') return;
  phase = 'opening'; tapped = when; inView = 0; raised = false; skipOK = false;
  root.classList.add('opening'); $('open').classList.add('down'); audio.play('tap'); step('opened');
  setTimeout(() => { skipOK = true; }, Math.max(0, 600 - (performance.now() - when)));
  setTimeout(() => showWayOut(), 2900);           // a slow connection: 1.8 s into the wait
  await cssReady; remember({ opened: true });
  await show.open(windowSpace(), when);
  if (phase !== 'opening') return;                 // they went to the form, or started over
  skipOK = false; toWindow(); labels.clear();
  root.classList.remove('opening');
  raise(); settle(); fitScene();
  // the button that had the focus is gone: go on from the panel's first line, so it is read aloud
  if (!form.isOpen && [document.body, $('open')].includes(document.activeElement)) $('say').focus({ preventScroll: true });
}
function showWayOut() { if (phase === 'opening' && dock.phase() === 'off') { toWindow(); dock.phase('link'); } }
function raise() { if (!raised && phase === 'opening') { raised = true; toWindow(); dock.lead('Try 3 things on the window to unlock your gift.'); lock.show(0); dockEl.dataset.phase = 'game'; $('tiles').classList.add('wait'); } }
show.on('windowInView', () => { if (phase !== 'opening') return; inView = performance.now(); showWayOut(); setTimeout(raise, reduced() ? 0 : 950); });

function skipOpen() {
  if (phase !== 'opening' || !skipOK || (inView && performance.now() - inView > 750)) return;
  if (show.canSkip) {
    skipOK = false; audio.hush(); showWayOut(); setTimeout(raise, 60);
    if (show.live) setTimeout(() => { if (!form.isOpen) audio.play('land', { gain: .6 }); }, 150);   // the window still lands
  }
  show.skipOpen();
}

/* playing with a feature. One tap plays it and pays its key; tapping ahead still pays. */
let playing = null;
async function onFeature(f) {
  if (!['game', 'explore', 'done', 'ended'].includes(phase) || playing === f) return;
  audio.play('tap'); labels.clear();
  if (phase === 'game') dock.quiet(); else dock.choose(f, 0);
  playing = f; dock.down(f, true);
  const visit = tapped, at = await show.play(f);     // the next tap ends this movement early, and it still pays
  dock.down(f, false); if (playing === f) playing = null;
  if (visit !== tapped) return;
  if (phase !== 'game') { if (phase !== 'last' && phase !== 'unlocking') dock.set(f, 1); }
  else if (!progress.keys.includes(f)) pay(f, at); else if (!playing) dock.next(progress.keys);
}
async function pay(f, at) {
  const keys = [...progress.keys, f], n = keys.length;
  remember({ keys, unlocked: n > 2 });
  if (n > 2) { phase = 'last'; dock.quiet(); }
  audio.play('keyfly');
  const visit = tapped;
  await lock.fly(n - 1, at);
  if (visit !== tapped) return;
  step('key' + n); audio.play('key' + n); buzz(18);
  dock.tried(keys);
  if (phase === 'game' || phase === 'last') { dock.key(n, f); announce($('say').textContent.trim()); } else announce(`Key ${n} of 3`);
  if (n > 2) { if (phase === 'last') startUnlock(); return; }
  await wait(150);
  if (phase === 'game' && !playing && !form.isOpen && progress.keys.length === n) dock.next(progress.keys);
}

/* the unlock */
let act = null, ready = false;
function startUnlock() {
  phase = 'unlocking'; ready = false; night = true; labels.clear(); root.classList.add('lights-down');
  dock.phase('unlocking'); fitScene(); step('unlocked');
  act = unlock.run({
    onReadable() { announce(['Gift unlocked.', OFFER + '.', $('r-terms').textContent].join(' ')); },
    onReady() {
      if (phase !== 'unlocking') return;
      phase = 'reward'; dock.phase('reward'); ready = true; act = null;
      app.inert = true; $('claim').focus({ preventScroll: true });
    }
  });
}
function closeReward() {
  app.inert = form.isOpen; root.classList.remove('lights-down'); reward.hidden = true; reward.classList.remove('leaving'); ready = false;
}
// the card shrinks onto a small tag
function fold(tag, ms) {
  const from = $('card').getBoundingClientRect(), to = tag.getBoundingClientRect();
  reward.classList.add('leaving');
  return $('card').animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .6 },
    { transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px,${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width},${to.height / from.height})`, opacity: 0 }],
  { duration: ms, easing: 'cubic-bezier(.4,0,.2,1)' }).finished.catch(() => {});
}
function daylight() { if (night) { night = false; show.daylight(); } }

$('later').addEventListener('click', keepExploring);
function keepExploring() {
  if (!ready) return;
  ready = false; audio.play('tap');
  settle(); fitScene(); daylight();
  app.inert = false; $('claim2').focus({ preventScroll: true });
  if (reduced()) { closeReward(); return; }
  $('offer').animate([{ opacity: 0 }, { opacity: 0, offset: .7 }, { opacity: 1 }], 420);
  fold($('offer'), 420).then(() => { if (!ready) closeReward(); });
}

/* the form. These handlers open it in the same instant as the tap. */
let cameFrom = null;
$('claim').addEventListener('click', () => { if (ready) { cameFrom = $('claim2'); form.open(); } });
$('claim2').addEventListener('click', () => { cameFrom = $('claim2'); form.open(); });
$('shortcut').addEventListener('click', () => { step('skipped_to_form'); cameFrom = $('claim2'); form.open(); });

// the card becomes the form: it goes to the tag at the top while the form comes up, and only then is it put away
let folding = false;
function cardToForm() {
  ready = false; folding = true;
  if (reduced()) folded(); else fold($('f-offer'), 300).then(folded);
}
function folded() { if (folding) { folding = false; closeReward(); settle(); } }

function formOpened() {
  if (['opening', 'last', 'unlocking'].includes(phase)) audio.hush();
  audio.play('tap'); labels.clear();
  if (phase === 'opening') { show.skipOpen(); root.classList.remove('opening'); toWindow(); }
  if (act) { act.cancel(); act = null; }
  if (!settings.ended) remember({ unlocked: true, opened: true });
  if (night) show.setInsets(windowSpace());         // beside the form again, on a wide screen
  if (phase === 'reward') cardToForm(); else if (['opening', 'game', 'last', 'unlocking'].includes(phase)) { closeReward(); settle(); }
  app.inert = true; app.classList.add('back');
  const mine = tapped; setTimeout(() => { if (form.isOpen && mine === tapped) show.pause(); }, 350);
}
function backToWindow() {
  folded(); app.inert = false; app.classList.remove('back');
  show.resume(); fitScene(); daylight();
}
function formClosed() { backToWindow(); (cameFrom || $('claim2')).focus({ preventScroll: true }); }
function formEnded(how) {
  form.leave(); backToWindow();
  const words = how === 'sent' ? "Thank you. We'll call you to set up your free estimate." : 'This is a preview. Nothing was sent.';
  if (how === 'sent') remember({ opened: true, sent: true });
  phase = 'done'; dock.phase('done'); dock.message(words); fitScene(); announce(words);
  $('say').focus({ preventScroll: true });
}

/* start over */
$('again').addEventListener('click', () => {
  forget(); recount(); form.clear(); playing = null; night = false; tapped = -1;
  labels.clear(); dock.leaveExplore(); dock.tried([]); lock.show(0);
  dock.phase('off'); phase = 'gift'; $('again').hidden = true;
  root.classList.remove('on-window', 'opening', 'tapped'); root.dataset.screen = 'gift'; $('open').classList.remove('down');
  scene.setAttribute('aria-label', 'A wrapped gift box. Use the Open your gift button to open it.');
  show.setInsets(giftSpace()); show.reset(); audio.play('idle_shimmer');
  $('open').focus({ preventScroll: true });
});

/* taps and keys that are not on a button */
let press = null;
addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY }; }, true);
document.addEventListener('click', e => {
  const button = e.target.closest('button,a,input,label'), moved = press && e.detail && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10;
  if (phase === 'gift') { if (e.target.closest('#open') || (!button && !moved && e.target.closest('#scene'))) openGift(performance.now()); return; }
  if (button) return;
  if (phase === 'opening') skipOpen(); else if (phase === 'unlocking' && act) act.skip();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (form.isOpen) form.close(); else if (phase === 'reward') keepExploring(); else if (phase === 'opening') skipOpen(); else if (act) act.skip();
    return;
  }
  if (e.key !== 'Tab') return;
  const box = form.isOpen ? $('sheet') : phase === 'reward' ? reward : null;
  if (!box) return;
  const stops = [...box.querySelectorAll('button,input,a[href]')].filter(x => x.offsetParent !== null && !x.disabled);
  const first = stops[0], last = stops[stops.length - 1], here = document.activeElement;
  if (!box.contains(here) || (e.shiftKey ? here === first : here === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
});

/* a hidden view for testing on real phones: add ?view=test to the link */
if (test) import('./testview.js').then(m => m.start(show)).catch(() => {});

/* go. A tap that came before this file was ready counts from the moment it was made. */
const early = window.giftEarly; early.ready = true; cssReady.then(early.done);
arrive();
if (early.tap && phase === 'gift') openGift(early.tap);
