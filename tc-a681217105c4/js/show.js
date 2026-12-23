// Runs the picture behind the interface. Normally that is the live 3D stage. If the stage is late or
// cannot run, still pictures take its place with the same calls, so the game, the gift and the form
// never wait for 3D.
const WINDOW = 'img/window-still.webp';
const STOP = { open: 1150, tilt: 1500, glass: 1400, lock: 900, seal: 1200, grid: 1050 };   // when each part stops, ms
const BOX_LIMIT = 3500;   // after the tap: open with a picture

const HEARD = ['cue', 'buzz', 'label', 'tap', 'windowInView', 'hold', 'quality'];

const sleep = ms => new Promise(r => setTimeout(r, ms));
// a promise that cannot hang the page
const within = (promise, ms, fallback) => Promise.race([Promise.resolve(promise).catch(() => fallback), sleep(ms).then(() => fallback)]);

export function createShow({ canvas, scene, root, reduced, debug }) {
  const heard = {};
  const on = (name, fn) => { (heard[name] = heard[name] || []).push(fn); };
  const say = (name, detail = {}) => (heard[name] || []).forEach(fn => fn(detail));

  let live = null, using = null, insets = { top: 0, right: 0, bottom: 0, left: 0 };
  let boxIn = false, windowIn = false, busy = 0, screen = 'gift', endWait = null, paused = false, dark = false;
  let gotBox, gotWindow;
  const box = new Promise(r => { gotBox = r; }), win = new Promise(r => { gotWindow = r; });

  /* ---- still pictures ---- */
  let still = null;
  const middle = () => ({ x: (insets.left + innerWidth - insets.right) / 2, y: (insets.top + innerHeight - insets.bottom) / 2 });
  const stills = {
    setInsets() {
      if (!still) return;
      const w = innerWidth - insets.left - insets.right, h = innerHeight - insets.top - insets.bottom;
      Object.assign(still.style, { left: insets.left + w * .04 + 'px', top: insets.top + h * .02 + 'px', width: w * .92 + 'px', height: h * .96 + 'px' });
    },
    showGift() { if (still) { still.remove(); still = null; } root.dataset.room = 'night'; },
    showWindow() {
      root.dataset.room = 'day';
      if (!still) { still = new Image(); still.className = 'still'; still.alt = ''; still.onerror = () => still && still.remove(); still.src = WINDOW; scene.append(still); }
      stills.setInsets();
    },
    async open() { say('cue', { name: 'pop' }); await sleep(reduced() ? 0 : 250); stills.showWindow(); say('windowInView'); await sleep(reduced() ? 400 : 900); say('cue', { name: 'land' }); },
    skipOpen() {},
    async play(f) { await sleep(reduced() ? 250 : Math.min(700, STOP[f])); return middle(); },
    setControl() {}, dim() { root.dataset.room = 'night'; }, burst() {}, daylight() { root.dataset.room = 'day'; }, pause() {}, resume() {}, reset() {}
  };
  using = stills;

  function goLive() {
    using = live; live.setInsets(insets);
    root.classList.add('live'); root.classList.toggle('pictures', live.kind === 'pictures');
    if (paused) call('pause');
  }
  const call = (name, ...a) => { try { return using[name] && using[name](...a); } catch (e) { console.warn(e); return undefined; } };

  async function make() {
    const options = { canvas, reducedMotion: reduced(), quality: 'auto', debug };
    try { return await (await import('./stage/index.js')).createStage(options); } catch (e) { say('no3d', { reason: String(e && e.message || e) }); }
    return pictures();
  }
  // the pictures count as ready only when the two that matter are really here
  const there = src => new Promise(r => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = src; });
  async function pictures(place = canvas) {
    const both = await within(Promise.all([there('img/still/gift.webp'), there('img/still/window.webp')]), 12000, [false]);
    if (!both.every(Boolean)) return null;
    try { return await (await import('./stage/pictures.js')).createPictures({ canvas: place, reducedMotion: reduced() }); } catch { return null; }
  }
  const listen = stage => { for (const name of HEARD) stage.on(name, d => { if (using === stage) say(name, d); }); };

  // the live stage came too late or not at all, or this phone cannot draw it: pictures from here on. True if they are there
  let swapping = false;
  const lull = async () => { while (busy && !endWait) await sleep(200); };      // between movements, or while a tap waits for the box
  async function toPictures() {
    if (swapping || !live || live.kind === 'pictures') return false; swapping = true;
    await lull();
    // the pictures get a place of their own; the live window stays until they are ready, and for good if they never are
    const place = document.createElement('canvas'), old = live; canvas.after(place);
    const made = await pictures(place);
    if (!made) { place.remove(); return false; }
    listen(made); made.setInsets(insets);
    await Promise.all([made.loadBox(), made.loadWindow()]); await lull();
    live = made; boxIn = windowIn = true;
    for (const id of ['outer', 'lowe', 'space', 'inner', 'seal']) say('label', { id, show: false });      // the words belonged to the old window
    if (screen === 'gift') made.showGift(); else made.showWindow({ instant: true });
    if (dark) made.dim();
    goLive(); gotBox(); gotWindow(); old.dispose(); canvas.remove();
    return true;
  }

  // the stage asks for each model twice before it gives up. True if it came
  const came = load => load().then(() => true, e => { console.warn(e); return false; });
  const loadBox = () => live.loadBox().then(() => {
    boxIn = true; gotBox();
    if (screen === 'gift' && using !== live && !busy) { live.showGift(); goLive(); }
  });
  const needBox = async () => { if (await came(loadBox)) say('boxReady'); else if (!await toPictures()) gotBox(); };      // no pictures either: nothing left to wait for
  const loadWindow = () => live.loadWindow().then(() => { windowIn = true; gotWindow(); swap(); });

  async function start(first) {
    screen = first;
    if (first === 'window') stills.showWindow(); else root.dataset.room = 'night';
    const made = await make();
    if (!made) { gotBox(); say('loaded'); return; }   // no 3D and no picture set: the plain pictures carry on, with no waiting
    live = made;
    listen(live); live.on('toolate', toPictures); live.on('tooslow', toPictures);
    live.setInsets(insets);
    if (first === 'gift') await needBox();
    if (!await came(loadWindow)) await toPictures();
    if (first === 'window') await came(loadBox);      // for starting over, which asks again if it did not come: the live window is worth keeping
    say('loaded');
  }
  // the live window takes over from the picture whenever it comes: between movements, and not behind the offer or the form
  function swap() {
    if (using === live || !live || !windowIn || screen !== 'window' || busy || paused || dark) return;
    live.showWindow({ instant: true }); goLive();
  }

  async function open(next, tapped) {
    busy++;
    const since = performance.now() - tapped;
    if (!boxIn) {
      root.classList.add('tapped');
      await Promise.race([box, sleep(Math.max(0, BOX_LIMIT - since)), new Promise(r => { endWait = r; })]);
      endWait = null;
    }
    root.classList.remove('tapped');
    screen = 'window';
    if (boxIn) {
      if (using !== live) { live.showGift(); goLive(); }
      const opened = live.open();
      insets = next; live.setInsets(insets);
      await within(opened, 14000);
      busy--;
    } else {
      insets = next;
      await stills.open();
      busy--; swap();
    }
  }

  async function play(f) {
    busy++;
    const at = await within(call('play', f), STOP[f] + (windowIn ? 2500 : 0), null);      // while the window is still on its way, its key comes on time all the same
    busy--;
    swap();
    return at && Number.isFinite(at.x) && Number.isFinite(at.y) ? at : middle();
  }

  return {
    on, start, open, play,
    skipOpen() { if (endWait) endWait(); else call('skipOpen'); },
    setInsets(i) { insets = i; call('setInsets', i); },
    setControl(f, v) { call('setControl', f, v); },
    dim() { dark = true; call('dim'); }, burst() { call('burst'); }, daylight() { dark = false; call('daylight'); swap(); },
    pause() { paused = true; call('pause'); }, resume() { paused = false; call('resume'); swap(); },
    reset() {
      screen = 'gift'; dark = false; stills.showGift();
      if (live && boxIn) { live.reset(); live.showGift(); if (using !== live) goLive(); } else { using = stills; root.classList.remove('live'); if (live) needBox(); }
    },
    get middle() { return middle(); },
    get live() { return using === live ? live : null; },
    get canSkip() { return !live || windowIn; }
  };
}
