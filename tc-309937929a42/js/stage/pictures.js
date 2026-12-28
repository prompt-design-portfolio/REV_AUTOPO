// The same stage without 3D: pictures made ahead of time from the same models. Same calls, same messages.
// img/still/set.json says which pictures exist: { w, h, open: how many gift-00 pictures, features: { open: n, ... },
// paths: { open: [[x, y], ...], ... }, sees: { drafts: { seal: n, ... }, ... }, tags: { drafts: [x, y], ... } }
// The opening, gift-00 ..., shows spread times as much of the room as the others. A path is the round handle's way over the picture, from waiting to all the way. sees are the parts with a visitor's own
// trouble or weather on them (drafts-seal-00 ...), and tags say where the words about it point. homes: where the house is on its picture in img/home/. tools/pictures.mjs makes them.
import { clamp } from './motion.js';
import { LABELS, listen, words } from './parts.js';
import { cures } from '../cures.js';

const here = path => new URL('../../img/still/' + path, import.meta.url).href;
const wait = ms => new Promise(r => setTimeout(r, ms));
const OPEN = [[.02, 'crouch'], [.25, 'breath'], [.25, 'knock'], [.43, 'knock'], [.58, 'knock'], [.7, 'knock'], [.795, 'knock'], [.875, 'knock'], [.95, 'freeze'], [1.1, 'pop'], [1.14, 'whoosh'], [1.15, 'swell'], [1.56, 'pat'], [1.6, 'pat'], [1.64, 'pat'], [1.68, 'pat'], [2.2, 'land']];

export async function createPictures({ canvas, reducedMotion = false } = {}) {
  const listeners = {}, emit = (n, d = {}) => (listeners[n] || []).forEach(f => f(d));
  const frame = document.createElement('div'); frame.className = 'still-stage'; frame.setAttribute('aria-hidden', 'true');
  frame.innerHTML = '<div class="still-room still-day"></div><div class="still-room still-dull"></div><div class="still-room still-warm"></div><canvas></canvas><div class="still-dark"></div>';
  canvas.replaceWith(frame);
  const view = frame.querySelector('canvas'), ctx = view.getContext('2d'), day = frame.querySelector('.still-day'), dark = frame.querySelector('.still-dark'), dull = frame.querySelector('.still-dull'), warm = frame.querySelector('.still-warm');
  let set = { w: 780, h: 1000, open: 0, features: {}, paths: {}, labels: {}, sees: {}, tags: {}, spread: 1 }, inset = { top: 0, right: 0, bottom: 0, left: 0 }, now = null, before = null, blend = 1, mode = 'none', run = 0, labels = [], colour = 'white', story = { id: '', open: false, see: '' };
  const cache = new Map();
  const get = name => { if (!cache.has(name)) cache.set(name, new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => { cache.delete(name); res(null); }; i.src = here(name + '.webp'); })); return cache.get(name); };
  const root = document.documentElement;
  try { set = { ...set, ...(await (await fetch(here('set.json'))).json()) }; } catch { /* the words and the game still work without pictures */ }
  const many = (stem, n) => Promise.all(Array.from({ length: n }, (_, i) => get(`${stem}-${String(i).padStart(2, '0')}`)));
  const room = i => [Math.max(60, frame.clientWidth - i.left - i.right), Math.max(60, frame.clientHeight - i.top - i.bottom)];
  function seat() { const [fw, fh] = room(inset), k = Math.min(fw / set.w, fh / set.h) * .98; return { x: inset.left + (fw - set.w * k) / 2, y: inset.top + (fh - set.h * k) / 2, w: set.w * k, h: set.h * k }; }
  // the closed box stands exactly on img/box.webp, the first picture of the page: 1000 x 1211, drawn at 130% of its place.
  // The rest is where the bow and the ribbon are in both pictures, so the one goes over into the other without a jump
  function wrapped() { const [fw, fh] = room(place0), k = Math.min(1.3 * fw / 1000, 1.3 * fh / 1211), s = k * 1.2017; return { x: place0.left + fw / 2 - 30 * k - 298.5 * s, y: place0.top + fh / 2 + 70.5 * k - 458 * s, w: 640 * s, h: 821 * s }; }
  let place0 = inset, away = 1, leaving = false, film = false;      // film: the opening, whose pictures show more of the room      // where the box was, and how far the picture is on its way from there (0) to the window's own place (1)
  function box(far = away) { const b = seat(); if (far >= 1) return b; const a = wrapped(), e = far * far * (3 - 2 * far); return Object.fromEntries(Object.keys(b).map(k => [k, a[k] + (b[k] - a[k]) * e])); }
  function draw() {
    const r = Math.min(2, devicePixelRatio || 1), W = frame.clientWidth, H = frame.clientHeight; if (view.width !== Math.round(W * r) || view.height !== Math.round(H * r)) { view.width = Math.round(W * r); view.height = Math.round(H * r); }
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H);
    if (now?.house || before?.house) {      // a whole house is part of it: these pictures have soft edges already
      if (before && blend < 1) { ctx.globalAlpha = now.house && before.house ? 1 : 1 - blend; put(before); } if (now) { ctx.globalAlpha = blend; put(now); } ctx.globalAlpha = 1; emit('view'); return;
    }
    const own = box(), k = film ? (set.spread || 1) - 1 : 0, b = { x: own.x - own.w * k / 2, y: own.y - own.h * k / 2, w: own.w * (1 + k), h: own.h * (1 + k) };
    if (before && blend < 1) { const o = leaving ? box(0) : b; ctx.globalAlpha = 1 - blend; ctx.drawImage(before, o.x, o.y, o.w, o.h); }
    if (now) { const n = film && !now.src.includes('/gift-') ? own : b; ctx.globalAlpha = blend; ctx.drawImage(now, n.x, n.y, n.w, n.h); } ctx.globalAlpha = 1;
    // the edges of the picture melt into the room, except where they reach the edge of the screen
    ctx.globalCompositeOperation = 'destination-in';
    const melt = (x0, y0, x1, y1, near, far) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, near ? 'transparent' : '#000'); g.addColorStop(film ? .14 : .09, '#000'); g.addColorStop(film ? .86 : .92, '#000'); g.addColorStop(1, far ? 'transparent' : '#000'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); };
    melt(0, b.y, 0, b.y + b.h, b.y > 1, b.y + b.h < H - 1); melt(b.x, 0, b.x + b.w, 0, b.x > 1, b.x + b.w < W - 1); ctx.globalCompositeOperation = 'source-over';
    labels.forEach(l => emit('label', { ...l, x: b.x + l.u * b.w, y: b.y + l.v * b.h })); emit('view');
  }
  let glide = null, stood = null;      // the house goes over to a new place when the free part of the screen changes
  function put(i) {
    if (!i.house) { const b = box(); ctx.drawImage(i, b.x, b.y, b.w, b.h); return; } let b = street1(i);
    if (glide) { const k = clamp((performance.now() - glide.t0) / 450), e = k * k * (3 - 2 * k); b = Object.fromEntries(Object.keys(b).map(n => [n, glide.from[n] + (b[n] - glide.from[n]) * e])); if (k >= 1) glide = null; } stood = b;
    // where the screen is wider than the picture, the trees and the lawn at its sides are drawn once more, mirrored, so that nothing ends
    const W = frame.clientWidth, H = frame.clientHeight, side = .24, wide = b.w * side; const strip = (from, part, x, turn) => {
      const w = b.w * part, a = i.sky.width; ctx.save(); ctx.translate(turn ? x + w : x, 0); if (turn) ctx.scale(-1, 1);
      ctx.drawImage(i.sky, a * from, 0, a * part, 1, 0, 0, w, Math.max(0, b.y) + b.h * .1); ctx.drawImage(i.lawn, 0, b.y + b.h * .9, w, Math.max(b.h * .1, H - b.y - b.h * .9)); ctx.drawImage(i, i.width * from, 0, i.width * part, i.height, 0, b.y, w, b.h); ctx.restore(); };
    for (let x = b.x, turn = true; x > 0; x -= wide, turn = !turn) strip(0, side, x - wide + .5, turn); for (let x = b.x + b.w, turn = true; x < W; x += wide, turn = !turn) strip(1 - side, side, x - .5, turn); strip(0, 1, b.x, false);
  }
  const show = img => { if (img) { before = null; now = img; blend = 1; draw(); } };
  function fade(img, ms) {
    if (!img || img === now) return wait(ms); if (!ms) { show(img); return wait(0); } before = now; now = img; blend = 0; const t0 = performance.now();
    return new Promise(done => { const go = t => { blend = Math.min(1, (t - t0) / ms); draw(); if (blend < 1) requestAnimationFrame(go); else { before = null; done(); } }; requestAnimationFrame(go); });
  }
  const cues = (list, id) => list.forEach(([t, name]) => setTimeout(() => { if (run === id) emit('cue', { name }); }, t * 1000));
  const clearLabels = () => { labels.forEach(l => emit('label', { ...l, x: 0, y: 0, show: false })); labels = []; };
  const heard = listen((name, how) => emit('cue', { name, ...how }));
  // The outside in their color, with the grid they picked: the window without bars, and the bars alone on top of it. Both are there for
  // every color, so nothing is mixed up here. If a picture does not come, the page says that this is not their grid
  let bars = ''; const made = new Map();
  async function yard() {
    const c = colour, b = bars, id = c + b; if (!b) { missing(false); return get('color-' + c); } if (made.has(id)) { missing(false); return made.get(id); }
    const [bare, on] = await Promise.all([get('bare-' + c), b === 'none' ? true : get(`bars-${b}-${c}`)]); if (!bare || !on) { if (id === colour + bars) missing(true); return get('color-' + c); }
    if (id === colour + bars) missing(false); if (on === true) return bare;
    const both = document.createElement('canvas'), pen = both.getContext('2d'); both.width = bare.naturalWidth; both.height = bare.naturalHeight; pen.drawImage(bare, 0, 0); pen.drawImage(on, 0, 0); made.set(id, both); if (made.size > 2) made.delete(made.keys().next().value); return both;      // the one that shows and the one before it: they are large
  }
  const missing = yes => root.classList.toggle('grid-missing', yes);
  /* the whole house: one picture for each home, with white windows. Two thin layers say where the frames and the bars are, and those are painted here */
  let home = 'gray', stands = 'gray', street = false, shade = '#f2f1ed'; const houses = () => !!(set.homes && set.homes[home]); root.classList.toggle('homes', !!set.homes);
  async function whole() {
    const id = home, tone = shade, pattern = (bars || 'own').split('-')[0], [bare, frames, on] = await Promise.all([get(`../home/${id}`), get(`../home/${id}-frames`), pattern === 'none' ? true : get(`../home/${id}-${pattern}`)]); if (!bare || !frames || !on) return null;
    const all = document.createElement('canvas'), w = all.width = bare.naturalWidth, h = all.height = bare.naturalHeight, pen = all.getContext('2d'), side = document.createElement('canvas'), ink = side.getContext('2d'); side.width = w; side.height = h; pen.drawImage(bare, 0, 0);
    const lay = (mask, light, how) => { ink.globalCompositeOperation = 'source-over'; ink.clearRect(0, 0, w, h); ink.drawImage(mask, 0, 0); ink.globalCompositeOperation = 'source-in'; if (light) { ink.drawImage(mask, 0, 0); ink.globalCompositeOperation = 'multiply'; } ink.fillStyle = tone; ink.fillRect(0, 0, w, h); if (light) { ink.globalCompositeOperation = 'destination-in'; ink.drawImage(mask, 0, 0); } pen.globalCompositeOperation = how; pen.drawImage(side, 0, 0); };
    if (on !== true) lay(on, true, 'source-over'); if (tone !== '#f2f1ed') lay(frames, false, 'multiply');
    pen.globalCompositeOperation = 'destination-in'; const g = pen.createLinearGradient(0, 0, 0, h); for (const [k, a] of [[0, 0], [.02, .1], [.04, .5], [.06, .9], [.08, 1]]) { g.addColorStop(k, `rgba(0,0,0,${a})`); g.addColorStop(1 - k, `rgba(0,0,0,${a})`); } pen.fillStyle = g; pen.fillRect(0, 0, w, h);
    // the sky at the top and the lawn at the bottom, very soft: they go on above and below the picture (put)
    const small = (w1, ...from) => { const c = document.createElement('canvas'); c.width = w1; c.height = 1; const soft = c.getContext('2d'); soft.imageSmoothingQuality = 'high'; soft.drawImage(bare, ...from, 0, 0, w1, 1); return c; };
    all.sky = small(12, 0, 0, w, h * .06); all.lawn = small(1, 0, h * .94, w * .3, h * .06);
    all.house = set.homes[id]; return all;
  }
  // the house itself fills the free part of the screen, beside the price tag or below it. Its garden may go on behind the panel
  function street1({ house: [x0, y0, x1, y1], width, height }) {
    const [fw, fh] = room(inset), k = Math.min(fw * .97 / ((x1 - x0) * width), fh * .95 / ((y1 - y0) * height)); return { x: inset.left + fw / 2 - (x0 + x1) / 2 * width * k, y: inset.top + fh / 2 - (y0 + y1) / 2 * height * k, w: width * k, h: height * k };
  }
  const goOut = yes => { if (street !== yes) { street = yes; emit('whole', { on: yes }); } };
  async function seeHouse(ms) { const id = ++run, img = await whole(); if (run !== id || hand?.name !== 'color') return; if (img) { stands = home; goOut(true); await fade(img, ms); return; } const missing = home; home = stands; emit('nohouse', { id: missing }); }
  let hand = null;      // the part being moved: { name, x, frames }
  const at = (h, x) => h.frames[Math.round(clamp(x) * (h.frames.length - 1))];
  // the room is dull while something is wrong and warm once the cold is shut out, and the air and the noise move over the picture
  let weather = null, asked = false; 
  function mood() {
    const id = story.id, seal = hand && hand.name === 'seal' && hand.frames && set.way?.[id], x = hand ? hand.x : 0, gap = 1 - clamp(x / .9), ill = hand && hand.ill && story.open;
    dull.style.opacity = !ill ? 0 : ['drafts', 'noise'].includes(id) ? .30 + .70 * gap : .55 * (1 - x); warm.style.opacity = seal && id === 'drafts' && !story.open ? 1 : 0;
    const on = seal ? (id === 'noise' ? 1 : story.open ? 1 : 0) : 0;
    if (weather) weather.set(id, on, gap, box()); else if (on && !asked) { asked = true; import('./weather.js').then(m => { weather = m.createWeather({ way: set.way, calm: reducedMotion }); dark.before(weather.canvas); mood(); }).catch(() => {}); }
  }
  function place() {
    mood();
    const n = words(hand.name, hand.x); labels = (LABELS[hand.name] || []).slice(0, n).map(([id, text]) => ({ id, text, u: (set.labels[id] || [.5, .5])[0], v: (set.labels[id] || [.5, .5])[1], show: true }));
    (LABELS[hand.name] || []).slice(n).forEach(([id, text]) => emit('label', { id, text, x: 0, y: 0, show: false }));
    // what they told us, beside the place where it shows, until the part is on its way
    const tag = set.tags[story.id];
    if (hand.ill && tag && story.see) { const l = { id: 'trouble', text: story.see, u: tag[0], v: tag[1], show: true }; if (hand.x < .02) labels.push(l); else emit('label', { ...l, x: 0, y: 0, show: false }); }
  }
  // a part of the window as this visitor sees it: with their trouble until it is put right, and with their weather after that
  const seenAs = name => { const cured = cures(story.id, name) && !story.open; return set.sees[story.id]?.[name] && !cured ? story.id + '-' + name : name; };
  const seen = new ResizeObserver(draw); seen.observe(frame);
  frame.addEventListener('click', () => emit('tap', { mode, feature: street ? 'house' : null }));

  let skipping = null;
  return {
    kind: 'pictures',
    loadBox: () => get('gift').then(() => {}), loadWindow: () => get('window').then(() => { many('gift', set.open); emit('windowReady'); }),
    setInsets(i) { inset = { top: 0, right: 0, bottom: 0, left: 0, ...i }; if (mode === 'gift' || mode === 'none') place0 = inset; if (street && now?.house && stood && !reducedMotion && blend >= 1) { glide = { from: stood, t0: performance.now() }; const go = () => { draw(); if (glide && now?.house) requestAnimationFrame(go); }; go(); if (weather) mood(); return; } glide = null; draw(); if (weather) mood(); },
    async showGift() { mode = 'gift'; goOut(false); place0 = inset; away = 0; run++; hand = null; clearLabels(); day.classList.remove('on'); dark.classList.remove('on'); mood(); show(await get('gift')); },
    async showWindow() { mode = 'window'; away = 1; run++; hand = null; goOut(false); day.classList.add('on'); show(await get('window')); },
    async open() {
      if (mode !== 'gift') return; mode = 'opening'; const id = ++run, frames = await Promise.race([many('gift', set.open), wait(2400).then(() => [])]), good = frames.length > 0 && frames.every(Boolean);
      if (reducedMotion || !good) { emit('windowInView'); day.classList.add('on'); emit('cue', { name: 'pop' }); const w = await get('window'); away = 1; leaving = true; await fade(w, reducedMotion ? 400 : 600); leaving = false; mode = 'window'; return; }
      cues(OPEN, id); let cut = false; const skipped = new Promise(r => (skipping = () => { cut = true; run++; r(); }));      // a skip ends the film's pictures and its sounds
      const t0 = performance.now(), dur = 2400, from = .95; let shown = false;
      await Promise.race([skipped, new Promise(done => { const go = t => { if (run !== id) return done(); const k = (t - t0) / 1000; if (k > 1.15 && !shown) { shown = true; emit('windowInView'); } if (k > 1.42) day.classList.add('on'); away = clamp((k - .55) / 1.05); if (k >= from) { film = true; show(frames[Math.min(frames.length - 1, Math.floor((k - from) / (dur / 1000 - from) * frames.length))]); } else if (away > 0) draw(); if (k * 1000 < dur) requestAnimationFrame(go); else done(); }; requestAnimationFrame(go); })]);
      if (run !== id && !cut) return; if (!shown) emit('windowInView'); day.classList.add('on'); skipping = null; mode = 'window'; away = 1; const w = await get('window'); if (!cut) await fade(w, 260); film = false; if (run === id || cut) show(w);
    },
    skipOpen() { skipping?.(); },
    async hold(name, x = 0) {
      const id = ++run, h = hand = { name, x, frames: null }; clearLabels(); goOut(false); mood();
      if (name === 'color') {
        const p = await yard(); if (run === id) await fade(p || await get('window'), 300); return;
      }
      const as = seenAs(name), frames = await many(as, set.features[name] || 0); if (run !== id) return; h.ill = as !== name && cures(story.id, name); if (run !== id) return;
      if (!frames.length || !frames.every(Boolean)) { await fade(await get('window'), 250); return; }      // the slider still works without its pictures
      await fade(at({ frames }, h.x), 250); if (run !== id) return;
      h.frames = frames; place(); show(at(h, h.x));
    },
    // the outside in another color: one picture for each, img/still/color-….webp
    async paint(hex, name = 'white') { colour = name; shade = hex; if (hand?.name !== 'color') return; if (street) { emit('cue', { name: 'grid' }); return seeHouse(reducedMotion ? 200 : 600); } const id = ++run, p = await yard(); if (run !== id || !p) return; emit('cue', { name: 'grid' }); await fade(p, reducedMotion ? 200 : 450); },
    // another home, for whoever wants to see their color on it
    async build(id) { home = id; if (street) await seeHouse(reducedMotion ? 200 : 600); },
    // the whole house, and back to the window alone
    async see(yes) { if (hand?.name !== 'color') return; if (yes) { if (houses() && !street) await seeHouse(reducedMotion ? 200 : 700); return; } if (!street) return; goOut(false); const id = ++run, p = await yard(); if (run === id && p) await fade(p, reducedMotion ? 200 : 500); },
    // the grid they picked: colonial, prairie, french or none, and its style. The pictures from inside keep the window's own grid, and the page says so
    async grid(pattern = '', style = '') { bars = pattern && pattern !== 'none' ? `${pattern}-${style}` : pattern; if (hand?.name !== 'color') return; if (street) { yard(); emit('cue', { name: 'grid' }); return seeHouse(reducedMotion ? 0 : 500); } const id = ++run, p = await yard(); if (run !== id || !p) return; emit('cue', { name: 'grid' }); await fade(p, reducedMotion ? 0 : 420); },
    // what is wrong with their window. Told before the first part is up, and again when it has been put right
    async trouble(id = '', mended = false, see = '') { story = { id, open: !!id && !mended, see }; if (id && !mended) for (const part of Object.keys(set.sees[id] || {})) if (cures(id, part)) many(id + '-' + part, set.features[part]); },
    drive(x) { if (!hand) return; const from = hand.x; hand.x = clamp(x); if (!hand.frames) return; heard(hand.name, from, hand.x); const t = performance.now(); emit('cue', { name: 'rub', part: hand.name, speed: Math.min(6, Math.abs(hand.x - from) * 1000 / Math.max(16, t - (hand.at || 0))) }); hand.at = t; if (hand.x >= .985 && cures(story.id, hand.name)) story.open = false; place(); show(at(hand, hand.x)); },
    path() { if (!hand || !hand.frames || !set.paths[hand.name]) return null; const b = box(); return set.paths[hand.name].map(([u, v]) => ({ x: b.x + u * b.w, y: b.y + v * b.h })); },
    async rest() { const id = ++run; hand = null; goOut(false); clearLabels(); mood(); const w = await get('window'); if (run === id) await fade(w, 250); },
    async dim() { run++; hand = null; goOut(false); clearLabels(); mood(); dark.classList.add('on'); await fade(await get('window'), 400); }, burst() { dark.classList.add('lit'); setTimeout(() => dark.classList.remove('lit'), 900); }, daylight() { dark.classList.remove('on', 'lit'); },
    nudge() {}, pause() {}, resume() { draw(); }, reset() { this.showGift(); },
    on(n, fn) { (listeners[n] ||= []).push(fn); return () => (listeners[n] = listeners[n].filter(x => x !== fn)); },
    stats: () => ({ fps: 0, level: 'pictures', drawCalls: 0, triangles: 0 }), dispose() { run++; weather?.stop(); seen.disconnect(); frame.remove(); }
  };
}
