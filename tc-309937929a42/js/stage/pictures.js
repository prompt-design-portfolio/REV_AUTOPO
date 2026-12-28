// The same stage without 3D: pictures made ahead of time from the same models. Same calls, same messages.
// img/still/set.json says which pictures exist: { w, h, open: how many gift-00 pictures, features: { open: n, ... },
// paths: { open: [[x, y], ...], ... }, sees: { drafts: { seal: n, ... }, ... }, tags: { drafts: [x, y], ... } }
// A path is the round handle's way over the picture, from waiting to all the way. sees are the parts with a visitor's own
// trouble or weather on them (drafts-seal-00 ...), and tags say where the words about it point. tools/pictures.mjs makes them.
import { clamp } from './motion.js';
import { LABELS, listen, words } from './parts.js';

const here = path => new URL('../../img/still/' + path, import.meta.url).href;
const CURES = { drafts: 'seal', noise: 'seal', clean: 'tilt', fogged: 'glass', old: 'open', looks: 'color' };      // the part that puts it right
const wait = ms => new Promise(r => setTimeout(r, ms));
const OPEN = [[.02, 'crouch'], [.25, 'breath'], [.25, 'knock'], [.43, 'knock'], [.58, 'knock'], [.7, 'knock'], [.795, 'knock'], [.875, 'knock'], [.95, 'freeze'], [1.1, 'pop'], [1.14, 'whoosh'], [1.15, 'swell'], [1.56, 'pat'], [1.6, 'pat'], [1.64, 'pat'], [1.68, 'pat'], [2.2, 'land']];

export async function createPictures({ canvas, reducedMotion = false } = {}) {
  const listeners = {}, emit = (n, d = {}) => (listeners[n] || []).forEach(f => f(d));
  const frame = document.createElement('div'); frame.className = 'still-stage'; frame.setAttribute('aria-hidden', 'true');
  frame.innerHTML = '<div class="still-room still-day"></div><canvas></canvas><div class="still-dark"></div>';
  canvas.replaceWith(frame);
  const view = frame.querySelector('canvas'), ctx = view.getContext('2d'), day = frame.querySelector('.still-day'), dark = frame.querySelector('.still-dark');
  let set = { w: 780, h: 1000, open: 0, features: {}, paths: {}, labels: {}, sees: {}, tags: {} }, inset = { top: 0, right: 0, bottom: 0, left: 0 }, now = null, before = null, blend = 1, mode = 'none', run = 0, labels = [], colour = 'white', painted = false, story = { id: '', open: false, see: '' };
  const cache = new Map();
  const get = name => { if (!cache.has(name)) cache.set(name, new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = here(name + '.webp'); })); return cache.get(name); };
  try { set = { ...set, ...(await (await fetch(here('set.json'))).json()) }; } catch { /* the words and the game still work without pictures */ }
  const many = (stem, n) => Promise.all(Array.from({ length: n }, (_, i) => get(`${stem}-${String(i).padStart(2, '0')}`)));
  function box() {
    const W = frame.clientWidth, H = frame.clientHeight, fw = Math.max(60, W - inset.left - inset.right), fh = Math.max(60, H - inset.top - inset.bottom), k = Math.min(fw / set.w, fh / set.h) * .98;
    return { x: inset.left + (fw - set.w * k) / 2, y: inset.top + (fh - set.h * k) / 2, w: set.w * k, h: set.h * k };
  }
  function draw() {
    const r = Math.min(2, devicePixelRatio || 1), W = frame.clientWidth, H = frame.clientHeight; if (view.width !== Math.round(W * r) || view.height !== Math.round(H * r)) { view.width = Math.round(W * r); view.height = Math.round(H * r); }
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H); const b = box();
    if (before && blend < 1) { ctx.globalAlpha = 1 - blend; ctx.drawImage(before, b.x, b.y, b.w, b.h); }
    if (now) { ctx.globalAlpha = blend; ctx.drawImage(now, b.x, b.y, b.w, b.h); } ctx.globalAlpha = 1;
    // the edges of the picture melt into the room, except where they reach the edge of the screen
    ctx.globalCompositeOperation = 'destination-in';
    const melt = (x0, y0, x1, y1, near, far) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, near ? 'transparent' : '#000'); g.addColorStop(.09, '#000'); g.addColorStop(.92, '#000'); g.addColorStop(1, far ? 'transparent' : '#000'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); };
    melt(0, b.y, 0, b.y + b.h, b.y > 1, b.y + b.h < H - 1); melt(b.x, 0, b.x + b.w, 0, b.x > 1, b.x + b.w < W - 1); ctx.globalCompositeOperation = 'source-over';
    labels.forEach(l => emit('label', { ...l, x: b.x + l.u * b.w, y: b.y + l.v * b.h })); emit('view');
  }
  const show = img => { if (img) { before = null; now = img; blend = 1; draw(); } };
  function fade(img, ms) {
    if (!img || img === now) return wait(ms); before = now; now = img; blend = 0; const t0 = performance.now();
    return new Promise(done => { const go = t => { blend = Math.min(1, (t - t0) / ms); draw(); if (blend < 1) requestAnimationFrame(go); else { before = null; done(); } }; requestAnimationFrame(go); });
  }
  const cues = (list, id) => list.forEach(([t, name]) => setTimeout(() => { if (run === id) emit('cue', { name }); }, t * 1000));
  const clearLabels = () => { labels.forEach(l => emit('label', { ...l, x: 0, y: 0, show: false })); labels = []; };
  const heard = listen((name, how) => emit('cue', { name, ...how }));
  let hand = null;      // the part being moved: { name, x, frames }
  const at = (h, x) => h.frames[Math.round(clamp(x) * (h.frames.length - 1))];
  function place() {
    const n = words(hand.name, hand.x); labels = (LABELS[hand.name] || []).slice(0, n).map(([id, text]) => ({ id, text, u: (set.labels[id] || [.5, .5])[0], v: (set.labels[id] || [.5, .5])[1], show: true }));
    (LABELS[hand.name] || []).slice(n).forEach(([id, text]) => emit('label', { id, text, x: 0, y: 0, show: false }));
    // what they told us, beside the place where it shows, until the part is on its way
    const tag = set.tags[story.id];
    if (hand.ill && tag && story.see) { const l = { id: 'trouble', text: story.see, u: tag[0], v: tag[1], show: true }; if (hand.x < .3) labels.push(l); else emit('label', { ...l, x: 0, y: 0, show: false }); }
  }
  // a part of the window as this visitor sees it: with their trouble until it is put right, and with their weather after that
  const seenAs = name => { const cured = CURES[story.id] === name && !story.open; return set.sees[story.id]?.[name] && !cured ? story.id + '-' + name : name; };
  const seen = new ResizeObserver(draw); seen.observe(frame);
  frame.addEventListener('click', () => emit('tap', { mode, feature: null }));

  let skipping = null;
  return {
    kind: 'pictures',
    loadBox: () => get('gift').then(() => {}), loadWindow: () => get('window').then(() => { many('gift', set.open); emit('windowReady'); }),
    setInsets(i) { inset = { top: 0, right: 0, bottom: 0, left: 0, ...i }; draw(); },
    async showGift() { mode = 'gift'; run++; hand = null; clearLabels(); day.classList.remove('on'); dark.classList.remove('on'); show(await get('gift')); },
    async showWindow() { mode = 'window'; run++; hand = null; day.classList.add('on'); show(await get('window')); },
    async open() {
      if (mode !== 'gift') return; mode = 'opening'; const id = ++run, frames = await Promise.race([many('gift', set.open), wait(2400).then(() => [])]), good = frames.length > 0 && frames.every(Boolean);
      if (reducedMotion || !good) { emit('windowInView'); day.classList.add('on'); emit('cue', { name: 'pop' }); await fade(await get('window'), reducedMotion ? 400 : 600); mode = 'window'; return; }
      cues(OPEN, id); let cut = false; const skipped = new Promise(r => (skipping = () => { cut = true; run++; r(); }));      // a skip ends the film's pictures and its sounds
      const t0 = performance.now(), dur = 2400, from = .95; let shown = false;
      await Promise.race([skipped, new Promise(done => { const go = t => { if (run !== id) return done(); const k = (t - t0) / 1000; if (k > 1.15 && !shown) { shown = true; emit('windowInView'); day.classList.add('on'); } if (k >= from) show(frames[Math.min(frames.length - 1, Math.floor((k - from) / (dur / 1000 - from) * frames.length))]); if (k * 1000 < dur) requestAnimationFrame(go); else done(); }; requestAnimationFrame(go); })]);
      if (run !== id && !cut) return; if (!shown) { emit('windowInView'); day.classList.add('on'); } skipping = null; mode = 'window'; show(await get('window'));
    },
    skipOpen() { skipping?.(); },
    async hold(name, x = 0) {
      const id = ++run, h = hand = { name, x, frames: null }; clearLabels();
      if (name === 'color') {
        const worn = story.id === 'looks' && story.open && !painted, p = await get(worn && set.sees.looks ? 'looks-color' : 'color-' + colour); if (run !== id) return;
        await fade(p || await get('window'), 300); if (run === id && worn) { h.ill = true; place(); draw(); } return;
      }
      const as = seenAs(name), frames = await many(as, set.features[name] || 0); if (run !== id) return; h.ill = as !== name && CURES[story.id] === name; if (run !== id) return;
      if (!frames.length || !frames.every(Boolean)) { await fade(await get('window'), 250); return; }      // the slider still works without its pictures
      await fade(at({ frames }, h.x), 250); if (run !== id) return;
      h.frames = frames; place(); show(at(h, h.x));
    },
    // the outside in another color: one picture for each, img/still/color-….webp
    async paint(shade, name = 'white') { colour = name; painted = true; if (hand?.name !== 'color') return; hand.ill = false; clearLabels(); const id = ++run, p = await get('color-' + name); if (run !== id || !p) return; emit('cue', { name: 'grid' }); await fade(p, reducedMotion ? 200 : 450); },
    // what is wrong with their window. Told before the first part is up, and again when it has been put right
    async trouble(id = '', mended = false, see = '') { story = { id, open: !!id && !mended, see }; if (!id) painted = false; if (id && !mended) for (const part of Object.keys(set.sees[id] || {})) if (part === CURES[id] && part !== 'color') many(id + '-' + part, set.features[part]); },
    drive(x) { if (!hand) return; const from = hand.x; hand.x = clamp(x); if (!hand.frames) return; heard(hand.name, from, hand.x); if (hand.x >= .985 && CURES[story.id] === hand.name) story.open = false; place(); show(at(hand, hand.x)); },
    path() { if (!hand || !hand.frames || !set.paths[hand.name]) return null; const b = box(); return set.paths[hand.name].map(([u, v]) => ({ x: b.x + u * b.w, y: b.y + v * b.h })); },
    async rest() { const id = ++run; hand = null; clearLabels(); const w = await get('window'); if (run === id) await fade(w, 250); },
    async dim() { run++; hand = null; clearLabels(); dark.classList.add('on'); await fade(await get('window'), 400); }, burst() { dark.classList.add('lit'); setTimeout(() => dark.classList.remove('lit'), 900); }, daylight() { dark.classList.remove('on', 'lit'); },
    nudge() {}, pause() {}, resume() { draw(); }, reset() { this.showGift(); },
    on(n, fn) { (listeners[n] ||= []).push(fn); return () => (listeners[n] = listeners[n].filter(x => x !== fn)); },
    stats: () => ({ fps: 0, level: 'pictures', drawCalls: 0, triangles: 0 }), dispose() { run++; seen.disconnect(); frame.remove(); }
  };
}
