// The whole visit, from the box to the thank-you. Each part of the screen has its own file;
// this one decides what happens next.
import { progress, remember, forget, settings, unconfirmed, version, variant, changes, plain, copy, line, over } from './state.js';
import { message, question, colors, houses, WHITE, yours } from './message.js';
import { step, recount } from './events.js';
import { createShow } from './show.js';
import { createLock } from './keys.js';
import { createLabels } from './labels.js';
import { createDock } from './dock.js';
import { createQuestion } from './question.js';
import { createHands } from './hands.js';
import { createRick } from './rick.js';
import { createPeople } from './people.js';
import { proof } from './proof.js';
import { createPrice } from './price.js';
import { createUnlock } from './unlock.js';
import { createForm } from './form.js';
import { createGiftCode } from './giftcode.js';
import { createNeighbor } from './neighbor.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const wait = ms => new Promise(r => setTimeout(r, ms));
const still = matchMedia('(prefers-reduced-motion: reduce)'), reduced = () => still.matches;
const announce = text => { $('live').textContent = ''; setTimeout(() => { $('live').textContent = text; }, 40); };
const buzz = ms => { try { if (!reduced() && navigator.vibrate) navigator.vibrate(ms); } catch { /* not every phone */ } };
const OFFER = settings.price ? settings.price.said : 'Half price per window.';
const test = new URLSearchParams(location.search).get('view') === 'test';

/* ---- sound ---- */
let sounds = null, touched = false, rick = null;
const audio = {
  play(cue, options) { try { if (sounds) sounds.play(cue, options); } catch { /* silent */ } },
  hush() { try { if (sounds && sounds.stop) sounds.stop(.2); } catch { /* silent */ } }
};
const wakeSound = () => { touched = true; try { if (sounds) sounds.unlock(); } catch { /* silent */ } };
for (const kind of ['click', 'touchend', 'keydown']) document.addEventListener(kind, wakeSound, { capture: true, passive: true });
const soundReady = import('./audio.js').then(m => { sounds = m.audio || m.default || null; }).catch(() => {});

/* ---- the words that depend on the settings ---- */
root.classList.toggle('ended', settings.ended);
if (version.line) $('line').textContent = version.line; if (version.button) $('open').textContent = version.button;
if (!settings.live) {
  const bar = $('banner');
  if (unconfirmed) bar.textContent = `Preview: the form is not connected. ${unconfirmed} ${unconfirmed === 1 ? 'line' : 'lines'} to confirm.`;
  if (changes > 1) bar.textContent += ` Version ${variant} changes ${changes} things. Test one at a time.`;
  bar.hidden = false;
  // on a narrow phone it takes two lines, and everything below makes room for both
  new ResizeObserver(() => root.style.setProperty('--banner', bar.offsetHeight - parseFloat(getComputedStyle(bar).paddingTop) + 6 + 'px')).observe(bar);
}
$('fine').textContent = settings.licence;
{
  const put = (id, text) => { $(id).textContent = text; $(id).hidden = !text; }, card = copy.card || {}, note = line(card.onceNote);
  // "50 years" is on the card only together with the line that says for which window
  if (note) put('r-once', line(card.once));
  put('r-note', $('r-once').textContent && note);
  if (settings.price && !settings.ended) { put('r-for', settings.price.note); put('r-month', settings.price.month && settings.price.month.note); $('later').after($('r-once'), $('r-note')); }      // the price has the card to itself: what lasts 50 years comes after the two ways on
  $('r-terms').textContent = settings.terms; $('r-ends').textContent = settings.endsLine;
  smallPrint();
  const facts = [proof(), proof()]; if (facts[0]) { $('later').parentNode.append(facts[0]); $('claim2').before(facts[1]); }
  // counted as seen once it is well on the screen, on the card, beside the window or on the form
  const seen = new IntersectionObserver(all => { if (all.some(e => e.isIntersecting)) step('proof_seen'); }, { rootMargin: '0px 0px -60px 0px' });
  for (const el of [...facts, $('f-proof')]) if (el) seen.observe(el);
}

/* ---- the parts ---- */
const dockEl = $('dock'), reward = $('reward'), app = $('app'), scene = $('scene');
const show = createShow({ canvas: $('view'), scene, root, reduced, debug: test, plain });
const lock = createLock($('rail'), $('fx'), reduced, settings.headStart, message.boxOpened);
const dock = createDock(dockEl, { onFeature, onControl: (f, v) => (f === 'color' ? paint(v) : hands.set(v)) });
const hands = createHands({ scene, show, onMove: (f, v) => { people.close(); dock.set(f, v); }, onDone, onTap: onFeature });
const tag = question && createQuestion({ box: $('ask'), question, reduced, onAnswer: answered });
// where something hangs once it is still, whatever it does at the moment
const where = e => { const at = e.offsetParent ? e.offsetParent.getBoundingClientRect() : { left: 0, top: 0 }, left = at.left + e.offsetLeft, top = at.top + e.offsetTop; return { left, top, right: left + e.offsetWidth, bottom: top + e.offsetHeight, width: e.offsetWidth }; };
// the price tag, also while it still swings to its place, with the smaller size and the other place it has in css/app.css (.outside #price)
const hangs = () => { const e = $('price'); if (e.hidden) return null; const r = where(e), s = getComputedStyle(e), n = v => parseFloat(s.getPropertyValue(v)) || 0, k = n('--k') || 1, width = r.width * k, left = (r.left + r.right - width) / 2 + n('--dx'), top = r.top - 90 * (1 - k) + n('--dy'); return { left, top, right: left + width, bottom: top + (r.bottom - r.top) * k, width }; };
const labels = createLabels($('labels'), () => { const i = windowSpace(); return { top: i.top, left: i.left, right: innerWidth - i.right, bottom: innerHeight - i.bottom, tag: hangs() }; });
const unlock = createUnlock({ dock: dockEl, lock, fx: $('fx'), reward, card: $('card'), shine: $('shine'), show, audio, buzz, reduced });
const price = settings.price && !settings.ended ? createPrice({ price: settings.price, tag: $('price'), card: $('card'), small: document.querySelectorAll('.tag strong'), reduced, audio, buzz, onSize: () => labels.again() }) : null;
const form = createForm({
  sheet: $('sheet'), onOpen: formOpened, onClose: formClosed, onEnd: formEnded, announce, buzz,
  offer: ended => (ended ? 'None. The offer had ended.' : [OFFER, settings.endsLine].filter(Boolean).join(' ')),
  tried: () => [...new Set([...progress.keys, ...moved])],
  // Rick, the film and the warranty, offered on the thank-you screen as well
  extras: { get back() { return line((copy.people || {}).back) || 'Keep exploring the window'; }, list: () => [...$('cards').children].filter(b => !b.hidden && !(b.dataset.rick !== undefined ? !rick : b.dataset.more === 'install' ? !settings.installVideo : !settings.warranty)) },
  onExtra(card) { form.close(card.dataset.more ? { more: 1 } : null); card.click(); }
});
createGiftCode({ have: $('have'), box: $('gift-code'), announce(text) { announce(text); step('code_added'); } });
const neighbor = createNeighbor({ card: $('th-pass'), again: $('pass'), announce });
const moved = new Set();      // every part that was moved all the way on this visit, also after the third key

show.on('cue', ({ name, ...how }) => { audio.play(name, how); if (name === 'lock_snap' || name === 'seat') buzz(12); });
show.on('buzz', ({ ms }) => buzz(ms));
show.on('tap', ({ mode, feature }) => { if (mode === 'window' && feature) (feature === 'house' ? nextHouse : onFeature)(feature); });   // touching the part itself works too
show.on('label', d => labels.take(d));
show.on('no3d', () => step('no_3d'));
// See it on a home. The key for the color is theirs without it. The button comes once the window is there, and until then this does nothing
let home = { lay: space => space, show() {}, light() {}, out: false, room: () => [0, 0] }, homely = null;
const makeHome = () => homely ||= import('./onhome.js').then(m => { home = m.createHome({ after: scene, back: line((copy.people || {}).back) || 'Keep exploring the window', onChange() { same(); nextHouse(); },
  onSee() { same(); audio.play('whoosh', { gain: .35 }); buzz(12); asked = performance.now(); if (longer) longer(LOOK); show.see(true); }, onBack() { same(); audio.play('tap'); asked = -LOOK; if (longer) longer(); show.see(false); } }) || home; refit(); }).catch(() => {});
const refit = () => { if (hands.part === 'color' && !form.isOpen && ['game', 'last', 'explore', 'ended', 'done'].includes(phase)) fitScene(); };
show.on('whole', ({ on }) => { if (street === on) return; street = home.out = on; root.classList.toggle('at-home', on); dock.look(on); outside(); if (on) { if (longer) longer(LOOK); step('house_seen'); announce(houses[wall].name); } refit(); });      // the house forms around the window, or goes again

// A house that did not come: from another one it goes on to the next, and without any the button goes, so that nobody taps on nothing
show.on('nohouse', ({ id }) => { lost.add(id); if (street && lost.size < houses.length) { nextHouse(true); return; } lost.clear(); show.see(false); asked = -LOOK; if (longer) longer(); if (home.gone()) $('say').focus({ preventScroll: true }); refit(); });
show.on('ready', refit);      // the pictures or the live window came after the panel: only now the button has a size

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
// and the offer stays whole on its card. The holder has a size only while the card is showing.
function fitCard() {
  const holder = $('holder'), card = $('card'), big = card.querySelector('.r-big b'), button = $('claim');
  if (!holder.clientHeight) return;
  big.style.setProperty('--fit', 1);
  if (big.scrollWidth > big.clientWidth) big.style.setProperty('--fit', .99 * big.clientWidth / big.scrollWidth);
  // Large text: if the button would be off the screen, the lines that can wait stand below it. Its place without the movement of the card
  const off = (last = button) => { let low = last.offsetHeight; for (let e = last; e && e !== holder && holder.contains(e); e = e.offsetParent) low += e.offsetTop; return low > holder.clientHeight - 6; };
  if (off($('later'))) card.classList.add('snug');      // a low screen: a smaller logo, so that the way back to the window shows without scrolling
  if (off() && !card.classList.contains('crowded')) { card.classList.add('crowded'); $('later').after($('r-back'), $('r-once'), $('r-note')); smallPrint(); }
  // still off the screen: the terms of the monthly price go below it as well, in one piece
  const month = settings.price && settings.price.month;
  if (month && off() && !card.classList.contains('tight')) { card.classList.add('tight'); $('r-month').textContent = `${month.plan} ${month.note}`; button.after($('r-month')); }
}
function smallPrint() { $('r-small').hidden = ![...$('r-small').querySelectorAll('p')].some(p => p.textContent.trim()); }
new ResizeObserver(fitCard).observe($('holder'));
function giftSpace() {
  fitWords();
  const r = $('zone').getBoundingClientRect();   // the live box stands exactly where its picture was
  return { top: r.top, right: innerWidth - r.right, bottom: innerHeight - r.bottom, left: r.left };
}
function windowSpace() {
  const box = dockEl.getBoundingClientRect(), top = $('top').getBoundingClientRect().bottom + 4;
  if (!box.width) return { top, right: 0, bottom: 240, left: 0 };
  const tag = street ? null : hangs();      // on the house it is out of the way
  return wide() ? { top, right: innerWidth - box.left + 8, bottom: 12, left: 12, tag } : { top, right: 0, bottom: innerHeight - box.top + 6, left: 0, tag, covered: box.width >= innerWidth };      // covered: nothing can be seen beside the panel
}
// Large text: the panel gives up one thing after the other until the window can be seen above it, or until it fits beside it.
// First the names under the small buttons keep their usual size and the rows move closer together, then the second lines and the ways to other pages go, then the proof.
// If it is still too tall beside the window, it scrolls
const GIVES = ['less-names', 'less-air', 'less-ways', 'less-proof', 'less-price'], ROOM = 100;
function fitPanel() {
  dockEl.classList.remove(...GIVES, 'rolls'); if (!['game', 'explore', 'done', 'ended'].includes(phase) || !dockEl.offsetHeight) return;
  const beside = wide(), roof = $('top').getBoundingClientRect().bottom, sky = $('banner').hidden ? 0 : $('banner').offsetHeight, price = $('offer');
  const [need, keys] = home.room(street ? 0 : (hangs() || { bottom: roof }).bottom - roof);      // See it on a home fits below the price tag
  const fits = () => { if (beside) return dockEl.offsetHeight <= innerHeight - sky; const first = price.offsetParent && getComputedStyle(price).visibility !== 'hidden' ? price : dockEl.querySelector('.surface'); const high = dockEl.getBoundingClientRect().top - roof; return high >= keys && high + first.offsetTop >= Math.max(ROOM, need); };
  // names that would run into each other go back to their usual size, also when there is room enough
  const across = [...dockEl.querySelectorAll('.dabs span,.tile span')].filter(e => e.offsetParent && e.offsetHeight).map(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); });
  if (across.some((r, i) => i && Math.abs(r.top - across[i - 1].top) < 4 && r.left < across[i - 1].right + 2)) dockEl.classList.add('less-names');
  for (const name of GIVES) { if (fits()) return; dockEl.classList.add(name); }
  if (beside && !fits()) dockEl.classList.add('rolls');
}
function fitScene() {
  if (phase === 'gift') { show.setInsets(giftSpace()); return; }
  home.show(hands.part === 'color' && ['game', 'last', 'explore', 'ended', 'done'].includes(phase));
  fitPanel(); let space = windowSpace(); space = home.lay(space); root.classList.toggle('no-tag', !!space.over);      // very large text on a low screen: the button goes first
  if (phase === 'unlocking' || phase === 'reward') space.left = space.right = 0;   // no panel now: the window, the lock and the card share the middle
  show.setInsets(space);
  const box = dockEl.getBoundingClientRect(), edge = dockEl.querySelector('.surface').getBoundingClientRect().top;
  root.style.setProperty('--edge', Math.round(innerHeight - edge) + 'px'); root.style.setProperty('--dock-left', Math.round(box.left) + 'px'); root.style.setProperty('--dock-wide', Math.round(box.width) + 'px');
  // very large text on a small phone: his button would come down over the keys, so it shows only his face
  const pill = $('pill'); pill.classList.remove('tight');
  const at = pill.getBoundingClientRect(), lock = $('rail').getBoundingClientRect();
  if (at.width && at.right > box.left && at.bottom + 6 > (lock.height ? Math.min(lock.top, edge) : edge)) pill.classList.add('tight');
  root.style.setProperty('--free', Math.round(edge - $('top').getBoundingClientRect().bottom) + 'px');
}
let fitting = 0;
addEventListener('resize', () => { cancelAnimationFrame(fitting); fitting = requestAnimationFrame(() => { if (!form.isOpen && !(more && more.isOpen) && phase !== 'opening') fitScene(); if (asking) hang(); }); });

new ResizeObserver(refit).observe($('price').querySelector('.p-tag'));      // the price tag made itself small: more room for the house and its button

/* ---- the visit ---- */
// gift -> opening -> ask -> game -> last -> unlocking -> reward -> explore -> done.   ended: the offer is over
let phase = 'gift', tapped = 0, inView = 0, raised = false, skipOK = false, night = false;
const cssReady = new Promise(r => { const l = document.querySelector('link[href="css/app.css"][rel=stylesheet]'); if (l.sheet && l.media !== 'print') r(); else l.addEventListener('load', r); }).then(() => { dockEl.hidden = $('pill').hidden = false; });
const WINDOW_WORDS = 'A white double-hung window. Choose a feature, then drag that part, or use its slider.';

/* Make it yours: a grid for the window, offered beside the price once it is unlocked. It comes after the first view, and nothing waits for it */
let mine = null, making = null;
const makeYours = () => making ||= !yours ? Promise.resolve() : import('./yours.js').then(m => m.createYours({
  dock: dockEl,
  onOpen() { same(); audio.play('tap'); if (rick) rick.stop('rick_skipped'); people.close(); begin('color'); fitScene(); if (show.live && show.live.kind === '3d') import('./stage/grids.js').catch(() => {}); },
  onClose(picked) { same(); audio.play('tap'); if (!picked) step('yours_skipped'); fitScene(); },
  onGrid(g) { buzz(12); show.grid(g.pattern.id, g.style ? g.style.id : ''); outside(); home.light(); },
  onSkip() { same(); audio.play('tap'); step('yours_skipped'); fitScene(); }, onFirst() { step('yours_chosen'); }
})).then(m => { mine = m; }).catch(() => {});
const offerYours = () => { if (mine) mine.at(phase === 'explore'); };

let thanked = '';     // what the panel said when the form was done, for as long as this visit lasts
function restPhase() { return progress.sent || thanked ? 'done' : settings.ended ? 'ended' : progress.unlocked ? 'explore' : 'game'; }

function toWindow() {
  root.dataset.screen = 'window'; root.classList.add('on-window'); makeHome();
  outside();
}

// put the panel in the state that fits what has been earned
function settle() {
  phase = restPhase(); raised = true; ill(); if (price && phase !== 'game') price.takeDown(); $('tiles').classList.remove('wait'); people.close();
  if (mine || !yours) offerYours(); else if (phase === 'explore') makeYours().then(() => { offerYours(); if (phase === 'explore') fitScene(); });
  if (phase === 'game' && message.due) { phase = 'ask'; lock.show(progress.keys.length); $('again').hidden = true; ask(); return; }
  dock.phase(phase);
  lock.show(progress.unlocked ? 3 : progress.keys.length);
  $('again').hidden = phase === 'game' || settings.ended;   // no way back to a gift that is over
  $('claim2').textContent = phase === 'ended' ? 'Get my free estimate' : 'Claim my gift';
  if (phase === 'game') {
    if (price) price.hang(true);
    dock.leave(); dock.tried(progress.keys); hands.stop();
    const n = progress.keys.length;
    if (n) { dock.key(n, progress.keys[n - 1], progress.promises[n - 1]); dock.next(progress.keys); } else begin(message.next([]), true);      // the first one is ready to be moved
  } else {
    dock.tried([]); dock.plain();
    if (phase === 'done') { dock.leave(); hands.stop(); root.classList.remove('outside'); dock.message(thanked || "We have your request. We'll call you to set up your free estimate.", inviting()); }
    if (phase === 'ended') dock.lead('This offer has ended. You can still request a free estimate.');
    if (phase !== 'done') begin('open');
  }
}
const inviting = () => rick ? "While you're here, hear from Rick." : '';

/* arrive */
async function arrive() {
  step('arrived');
  if (message.color) show.paint(message.color.shade, message.color.id);      // the page was loaded again: their color is still on
  if (message.grid) show.grid(message.grid.pattern.id, message.grid.style ? message.grid.style.id : '');
  if (progress.opened || settings.ended) {
    phase = 'window'; root.classList.remove('tapped'); toWindow(); show.start('window');
    await cssReady; if (restPhase() === 'explore') await Promise.race([makeYours(), wait(1500)]);      // so that the panel comes up whole
    settle(); fitScene();
  } else {
    root.dataset.screen = 'gift';
    fitScene(); show.start('gift');
  }
}
const loaded = new Promise(r => show.on('loaded', r));
loaded.then(() => { $('r-logo').loading = 'eager'; });      // the logo on the offer card: after the box and the window, long before the card
Promise.race([loaded, wait(6000)]).then(() => soundReady).then(() => { try { if (sounds) { sounds.load(); if (touched) sounds.unlock(); } } catch { /* silent */ } setTimeout(() => { morePages().catch(() => {}); makeYours(); }, 3000); });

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
  raised = true; settle(); fitScene();
  // the button that had the focus is gone: go on from the panel's first line, so it is read aloud
  if (!form.isOpen && [document.body, $('open')].includes(document.activeElement)) $('say').focus({ preventScroll: true });
}
function showWayOut() { if (phase === 'opening' && dock.phase() === 'off') { toWindow(); dock.phase('link'); } }
function raise() { if (!raised && phase === 'opening') { raised = true; toWindow(); lock.show(0); if (message.due) ask(); else panelUp(); } }
function panelUp() { dock.ask(message.next([]), true); dockEl.dataset.phase = 'game'; $('tiles').classList.add('wait'); }
show.on('windowInView', () => { if (phase !== 'opening') return; inView = performance.now(); showWayOut(); setTimeout(raise, reduced() ? 0 : 950); });

/* the question on the gift tag. It comes down once the window stands there, and never before */
let asking = false, spot = null;
// the second half of a double tap on an answer: the same place, a moment later, when something else is there
// It goes by when the finger came down, not by when a busy phone gets round to it. A tap anywhere else ends the watch
const stray = () => !!(spot && press && press.at < spot.until && Math.hypot(press.x - spot.x, press.y - spot.y) < 40);
addEventListener('click', e => { if (!e.detail) { spot = null; return; } if (stray()) { e.preventDefault(); e.stopPropagation(); } else spot = null; }, true);
const same = () => { spot = press && { ...press, until: performance.now() + 550 }; };
const hang = () => {      // just above the way to the form
  $('ask').style.setProperty('--floor', Math.round(innerHeight - $('shortcut').getBoundingClientRect().top + 10) + 'px'); $('ask').style.setProperty('--tall', innerHeight + 'px');
};
function ask() {
  if (asking) return;
  asking = true; dock.phase('ask'); $('ask').hidden = false; hang(); tag.drop(); audio.play('whoosh', { gain: .5 }); step('question_shown');
  if ([document.body, $('open')].includes(document.activeElement)) tag.title.focus({ preventScroll: true });   // read aloud, and the answers come next
}
function answered(id) {
  const here = $('ask').contains(document.activeElement);
  audio.play('tap'); buzz(12); message.answer = id; step('question_answered'); untie(); same(); ill(); if (message.trouble.id) audio.play('whoosh', { gain: .35 });
  if (phase === 'ask') { settle(); fitScene(); } else if (phase === 'opening') panelUp();   // the window is still settling: the panel waits for it
  if (here) $('say').focus({ preventScroll: true });
}
function untie(now) {
  if (!asking) return;
  asking = false;
  if (now) $('ask').hidden = true; else tag.leave().then(() => { if (!asking) $('ask').hidden = true; });
}

function skipOpen() {
  if (phase !== 'opening' || !skipOK || (inView && performance.now() - inView > 750)) return;
  if (show.canSkip) {
    skipOK = false; audio.hush(); showWayOut(); setTimeout(raise, 60);
    if (show.live) setTimeout(() => { if (!form.isOpen) audio.play('land', { gain: .6 }); }, 150);   // the window still lands
  }
  show.skipOpen();
}

/* playing with a feature: choosing it brings that part up close, and moving it all the way earns its key */
function onFeature(f) {
  if (!['game', 'explore', 'done', 'ended'].includes(phase) || (hands.part === f && !hands.done) || stray()) return;
  audio.play('tap'); if (rick) rick.stop('rick_skipped'); people.close();
  begin(f); fitScene();
}
function begin(f, first) {
  labels.clear(); root.classList.toggle('outside', f === 'color'); dock.quiet(); dock.choose(f);
  if (phase === 'game') { dock.ask(f, first); if (!first) announce($('say').textContent.trim()); }
  hands.start(f, { keep: phase !== 'game' });
}
// the trouble they named shows on the window until the first move has put it right
function ill() { const t = message.trouble; show.trouble(t.id, phase === 'opening' || phase === 'ask' || phase === 'game' ? message.cured : true, t.see); }
async function paint(id) {
  const c = colors.find(o => o.id === id); if (!c) return;
  if (rick) rick.stop('rick_skipped'); message.color = id; step('color_picked'); outside(); if (mine && mine.open) mine.chose(); if (longer) longer();
  home.light(); await show.paint(c.shade, c.id);
  if (message.color === c && root.dataset.screen === 'window') onDone('color', show.middle);      // also when they are already at the next part
}
function outside() { if (root.dataset.screen === 'window') scene.setAttribute('aria-label', message.color && message.color.id !== 'white' ? WINDOW_WORDS.replace('A white double-hung window.', `A double-hung window, white inside and ${message.color.name.toLowerCase()} outside.`) : WINDOW_WORDS);
  const g = message.grid; if (g && root.dataset.screen === 'window') scene.setAttribute('aria-label', scene.getAttribute('aria-label').replace('. ', `, ${g.style ? `with a ${g.pattern.name} grid` : 'without a grid'}. `));
  if (street && root.dataset.screen === 'window') scene.setAttribute('aria-label', scene.getAttribute('aria-label').replace('. ', `. It is seen from the street, in every opening of a two-story house${houses[wall] ? ` with ${houses[wall].name.toLowerCase()}` : ''}. `)); }
// the wall around it, one kind after the other
const LOOK = 6500, lost = new Set();      // how long the unlock waits for somebody who looks at the house, and the houses that did not come
let wall = 0, street = false, asked = -LOOK;
function nextHouse(again) { if (!houses.length || !street || hands.part !== 'color') return; if (longer) longer(LOOK); do wall = (wall + 1) % houses.length; while (lost.has(houses[wall].id) && lost.size < houses.length); if (again !== true) audio.play('tap'); show.build(houses[wall].id); announce(houses[wall].name); outside(); }
function onDone(f, at) {
  buzz(12); moved.add(f);
  if (phase !== 'game') return;
  if (!progress.keys.includes(f)) pay(f, at); else dock.next(progress.keys);
}
let goOn = null, longer = null;      // end the pause after the third key, or start it again
const pause = ms => new Promise(done => { let timer = setTimeout(done, ms); goOn = done; longer = (more = 3500) => { clearTimeout(timer); timer = setTimeout(done, Math.max(ms, more)); }; });
const reading = line => 900 + 190 * line.split(' ').length;      // milliseconds to read a line once
const lastLook = line => Math.max(1800, 240 * line.split(' ').length);      // the last one: they can go on at once with the button, and it goes on by itself
async function pay(f, at) {
  const keys = [...progress.keys, f], n = keys.length, promise = message.promise(f, progress.promises);
  remember({ keys, promises: [...progress.promises, promise], unlocked: n > 2 }); ill();      // told to a picture that comes later, too
  if (n > 2) { phase = 'last'; dock.quiet(); people.close(); }
  audio.play('keyfly');
  const visit = tapped;
  await lock.fly(n - 1, at);
  if (visit !== tapped) return;
  step('key' + n); audio.play('key' + n); buzz(18); if (price) price.nudge();
  dock.tried(keys);
  let line = '';
  const free = () => !form.isOpen && !(rick && rick.on);
  if (phase === 'last' || (phase === 'game' && free())) { line = dock.key(n, f, promise); if (message.said(f, promise).name) step('promise' + n); announce($('say').textContent.trim()); } else announce(`Key ${n} of 3`);
  if (n > 2) {
    // time to read the last promise before the lights go down. A tap goes on at once
    if (phase === 'last') { dock.unlock(() => goOn && goOn()); fitScene(); await pause(Math.max((line ? lastLook(line) : 450) + (f === 'color' ? 600 : 0), street || performance.now() - asked < LOOK ? LOOK : 0)); }      // a moment more for looking at a color
    goOn = longer = null; if (phase === 'last') startUnlock();
    return;
  }
  // they went on to another part while the key was flying: its promise first, and then how to move that part
  const now = hands.part;
  if (now && now !== f) {
    if (line) await wait(reading(line) * .7);
    if (visit === tapped && phase === 'game' && hands.part === now && !hands.done && free() && progress.keys.length === n) dock.ask(now);
    return;
  }
  await wait(150);
  if (phase === 'game' && hands.part === f && !form.isOpen && progress.keys.length === n) { dock.next(progress.keys); fitScene(); }
}

/* the unlock */
let act = null, ready = false;
function startUnlock() {
  if (rick) rick.stop(); people.close(); hands.stop(); dock.leave();
  root.classList.remove('outside'); ill();
  $('r-back').textContent = message.back; $('r-back').hidden = !message.back;
  makeYours(); phase = 'unlocking'; ready = false; night = true; labels.clear(); root.classList.add('lights-down');
  dock.phase('unlocking'); fitScene(); step('unlocked'); if (price) price.prepare();
  act = unlock.run({
    onShown() { fitCard(); if (price) price.place(); },
    onReadable() { announce(['Gift unlocked.', message.back, OFFER, settings.price && settings.price.month && settings.price.month.plan, ...['r-for', 'r-terms', 'r-ends', 'r-month', 'r-once', 'r-note'].map(id => $(id).textContent)].filter(Boolean).join(' ')); },
    onReady() {
      if (phase !== 'unlocking') return;
      phase = 'reward'; dock.phase('reward'); ready = true; act = null;
      app.inert = true; $('claim').focus({ preventScroll: true }); if (price) price.reveal();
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
  ready = false; same(); neighbor.check(); audio.play('tap'); if (price) price.finish();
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
$('shortcut').addEventListener('click', () => { if (phase !== 'done') step('skipped_to_form'); cameFrom = $('claim2'); form.open(); });

// the card becomes the form: it goes to the tag at the top while the form comes up, and only then is it put away
let folding = false;
function cardToForm() {
  ready = false; folding = true; if (price) price.finish();
  if (reduced()) folded(); else fold($('f-offer'), 300).then(folded);
}
function folded() { if (folding) { folding = false; closeReward(); settle(); } }

function formOpened() {
  if (['opening', 'last', 'unlocking'].includes(phase)) audio.hush();
  if (rick) rick.stop('rick_skipped');
  neighbor.check(); audio.play('tap'); labels.clear();
  if (phase === 'opening') { show.skipOpen(); root.classList.remove('opening'); toWindow(); }
  untie(true);
  if (act) { act.cancel(); act = null; }
  if (!settings.ended) remember({ unlocked: true, opened: true });
  if (night) show.setInsets(windowSpace());         // beside the form again, on a wide screen
  if (phase === 'reward') cardToForm(); else if (['opening', 'ask', 'game', 'last', 'unlocking'].includes(phase)) { closeReward(); settle(); }
  app.inert = true; app.classList.add('back');
  if (!stayLit()) pauseSoon(350);
}
// beside the form there is room for the window: it stays lit, in the color they picked, and rests once it stands
let lit = false;
const pauseSoon = ms => { const mine = tapped; setTimeout(() => { if (form.isOpen && mine === tapped) show.pause(); }, ms); };
function stayLit() {
  if (innerWidth <= 1000 || !wide()) return false;
  show.resume(); daylight(); show.setInsets(windowSpace()); pauseSoon(3200);
  if (message.color && message.color !== WHITE && !street) setTimeout(() => { if (form.isOpen && !street) { lit = true; show.hold('color'); } }, 450);      // after the panel behind the form has taken its place
  return true;
}
function backToWindow() {
  if (lit) { lit = false; if (hands.part) show.hold(hands.part); else show.rest(); }
  folded(); app.inert = false; app.classList.remove('back');
  show.resume(); fitScene(); daylight();
}
function formClosed(sent) { backToWindow(); setTimeout(late, 350); if (sent) { fitScene(); $('say').focus({ preventScroll: true }); } else (cameFrom || $('claim2')).focus({ preventScroll: true }); }
// the panel behind the thank-you screen says the same, for when they go back to the window
function formEnded(how, words) {
  neighbor.check();
  if (how === 'sent') remember({ opened: true, sent: true });
  thanked = words; folded(); settle(); buzz(12); stayLit();
}

/* Rick, the installation film and the warranty: during the game, beside the window after it, and offered again once the request is in */
const words = copy.people || {}, explore = 'Keep exploring the window';
if (settings.rick) {
  rick = createRick({
    stand: $('rick'), talk: $('talk'), dock: dockEl, settings: settings.rick, chapter: () => message.answer || 'looking', whole: line(words.whole), back: line(words.back) || explore, ready: () => ['game', 'explore', 'done', 'ended'].includes(phase),
    onStart() {
      people.close(); people.talking(true); audio.hush(); labels.clear(); dock.quiet(); hands.stop(); dock.leave(); root.classList.remove('outside'); fitScene();
      requestAnimationFrame(() => { fitScene(); $('talk').querySelector('.skip').focus({ preventScroll: true }); });
    },
    // the panel goes back to what it said before; the keys earned so far are still there
    onStop() {
      people.talking(false);
      if (!['game', 'explore', 'done', 'ended'].includes(phase)) return;
      const here = $('talk').contains(document.activeElement) || [document.body, $('pill')].includes(document.activeElement);
      settle(); fitScene(); if (here && !form.isOpen && !(more && more.isOpen)) ($('pill').offsetParent ? $('pill') : document.querySelector('.cards [data-rick]')).focus({ preventScroll: true });
    },
    onFail() { rick = null; root.classList.add('no-rick'); if (['game', 'explore', 'done', 'ended'].includes(phase)) { settle(); fitScene(); } }
  });
} else root.classList.add('no-rick');
root.classList.toggle('no-film', !settings.installVideo); root.classList.toggle('no-terms', !settings.warranty);
const people = createPeople({
  dock: dockEl, pill: $('pill'), back: $('back'), words: { meet: line(words.meet), back: line(words.back), explore, rick: settings.rick ? settings.rick.buttonText : '' },
  ready: () => ['game', 'explore', 'done', 'ended'].includes(phase),
  rick: () => rick, onRick() { same(); if (rick) rick.toggle(); }, onOpen() { same(); audio.play('tap'); step('people_opened'); }
});
root.classList.toggle('meets', !!line(words.meet));

let more = null;
const morePages = () => import('./more.js').then(m => (more = more || m.createMore({
  after: $('sheet'), play: (cue, options) => audio.play(cue, options),
  onOpen() { if (rick) rick.stop('rick_skipped'); app.inert = true; app.classList.add('back'); const mine = tapped; setTimeout(() => { if (more.isOpen && mine === tapped) show.pause(); }, 350); },
  onClose() { backToWindow(); if (from) (from.offsetParent ? from : $('pill')).focus({ preventScroll: true }); },
  onClaim() { if (phase === 'game') step('skipped_to_form'); cameFrom = $('claim2'); form.open(); }
})));
let from = null;
$('cards').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || form.isOpen) return;
  from = b; audio.play('tap');
  if (b.dataset.rick !== undefined) { same(); if (rick) rick.toggle(); return; }
  morePages().then(() => {
    if (form.isOpen || !['game', 'explore', 'done', 'ended'].includes(phase)) return;
    more.open(b.dataset.more, phase === 'done' ? '' : phase === 'explore' ? 'Claim my gift' : 'Get my free estimate'); people.close();      // nothing is claimed before it is unlocked
  }).catch(() => { b.hidden = true; });
});

/* start over */
$('again').addEventListener('click', () => {
  if (rick) rick.stop(); neighbor.check(); people.close(); hands.stop(); forget(); if (mine) mine.forget(); else message.setGrid(); show.grid(); moved.clear(); message.answer = ''; message.color = ''; wall = 0; root.classList.remove('outside'); show.trouble('', true); show.build('gray'); show.paint(WHITE.shade, WHITE.id); untie(true); recount(); form.clear(); thanked = ''; night = false; tapped = -1;
  labels.clear(); dock.leave(); dock.tried([]); lock.show(0); if (price) price.takeDown();
  dock.phase('off'); phase = 'gift'; $('again').hidden = true; home.show(false);
  root.classList.remove('on-window', 'opening', 'tapped'); root.dataset.screen = 'gift'; $('open').classList.remove('down');
  scene.setAttribute('aria-label', 'A wrapped gift box. Use the Open your gift button to open it.');
  show.setInsets(giftSpace()); show.reset(); audio.play('idle_shimmer');
  $('open').focus({ preventScroll: true });
});

/* the last day of the offer passed while the page was open: it starts again and says so. What they are typing stays */
function late() { if (!settings.ended && over() && !form.isOpen) location.reload(); }
const back = () => { if (document.visibilityState !== 'visible') return; if (form.isOpen && !settings.ended && over()) form.expire(); else late(); };
document.addEventListener('visibilitychange', back); addEventListener('pageshow', e => { if (e.persisted) back(); });

/* taps and keys that are not on a button */
let press = null;
addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY, at: e.timeStamp }; }, true);
document.addEventListener('click', e => {
  const button = e.target.closest('button,a,input,label'), moved = press && e.detail && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10;
  if (phase === 'gift') { if (e.target.closest('#open') || (!button && !moved && e.target.closest('#scene'))) openGift(performance.now()); return; }
  if (phase === 'last' && goOn && !moved && !(button && button.id === 'shortcut') && !e.target.closest('.paints,#home' + (street ? ',#scene' : ''))) { goOn(); return; }      // another color, or the house, is no wish to go on
  if (button) return;
  if (phase === 'opening') skipOpen(); else if (phase === 'unlocking' && act) act.skip();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (form.isOpen) form.close(); else if (more && more.isOpen) more.close(); else if (rick && rick.on) rick.stop('rick_skipped'); else if (people.open) people.close(true); else if (mine && mine.open && phase === 'explore') mine.close(); else if (phase === 'reward') keepExploring(); else if (phase === 'opening') skipOpen(); else if (goOn) goOn(); else if (act) act.skip();
    return;
  }
  if (e.key !== 'Tab') return;
  const box = form.isOpen ? $('sheet') : more && more.isOpen ? more.sheet : phase === 'reward' ? reward : null;
  if (!box) return;
  const stops = [...box.querySelectorAll('button,input,a[href],video,summary')].filter(x => x.offsetParent !== null && !x.disabled);
  const first = stops[0], last = stops[stops.length - 1], here = document.activeElement;
  if (!box.contains(here) || (e.shiftKey ? here === first : here === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
});

/* a hidden view for testing on real phones: add ?view=test to the link */
if (test) import('./testview.js').then(m => m.start(show)).catch(() => {});

/* go. A tap that came before this file was ready counts from the moment it was made. */
const early = window.giftEarly; early.ready = true; cssReady.then(early.done);
arrive();
if (early.tap && phase === 'gift') openGift(early.tap);
