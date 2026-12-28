// The live window by itself: how a part moves in the hand, what the glass mirrors, the views behind it and the sound of moving.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { load, finish, visit, openBox, answer, slide, ADDRESS, FOLDER } from './site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
test.after(finish);

const { carry } = await load('js/stage/motion.js');
// moves a part until it is still, and says how far it came back from its stop
function ride(h, aim, dt = 1 / 60) { let back = 1, time = 0; h.aim = aim; while ((h.x !== aim || h.speed) && time < 3) { carry(h, dt); time += dt; assert.ok(h.x >= 0 && h.x <= 1, `${h.name} left its track: ${h.x}`); if (h.struck > .1) back = Math.min(back, h.x); } return { back, time }; }

test('a part in the hand', async t => {
  await t.test('every part comes to rest exactly at its end, soon, on a quick and on a slow phone', () => {
    for (const name of ['open', 'tilt', 'lock', 'glass', 'seal', 'grid']) for (const dt of [1 / 120, 1 / 60, 1 / 20]) for (const aim of [1, .4]) { const h = { name, x: 0 }, { time } = ride(h, aim, dt); assert.equal(h.x, aim, `${name} at ${dt}`); assert.equal(h.speed, 0); assert.ok(time < .75, `${name} took ${time}`); }
  });
  await t.test('a sash that is thrown up bounces a little, one that is brought there gently hardly does', () => {
    const thrown = ride({ name: 'open', x: 0 }, 1).back, h = { name: 'open', x: 0, aim: 0 }; for (let i = 0; i < 180; i++) { h.aim = i / 180; carry(h, 1 / 60); } h.struck = 0; const gentle = ride(h, 1).back;
    assert.ok(thrown < .995 && thrown > .95, `${thrown}`); assert.ok(gentle > thrown && gentle > .995, `${gentle}`);
  });
  await t.test('it keeps up with the finger', () => { const h = { name: 'open', x: 0, aim: 0 }; for (let i = 0; i <= 45; i++) { h.aim = i / 60; carry(h, 1 / 60); } assert.ok(h.aim - h.x < .07, `${h.aim - h.x} behind`); });
  await t.test('with reduced motion nothing bounces', () => assert.equal(ride({ name: 'open', x: 0, still: true }, 1).back, 1));
});

test('the live window', async t => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }); t.after(() => browser.close());
  const open = async calm => {
    const page = await browser.newPage({ viewport: { width: 195, height: 422 } }), trouble = []; page.setDefaultTimeout(60000);
    page.on('pageerror', e => trouble.push(e.message)); page.on('console', m => { if (/error|THREE/i.test(m.type() + m.text()) && !/favicon|GPU stall/.test(m.text())) trouble.push(m.text().slice(0, 400)); });
    await page.route('**/bare.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><style>canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas>' })); await page.goto(ADDRESS + 'bare.html');
    await page.evaluate(async ({ folder, calm }) => {
      const { createStage } = await import(folder + 'js/stage/index.js'), look = await import(folder + 'js/stage/look.js'), s = window.stage = await createStage({ canvas: document.getElementById('c'), quality: 'high', manual: true, reducedMotion: calm });
      window.mirror = look.mirror; window.go = (dt, n) => s._.advance(dt, n); window.nap = ms => new Promise(r => setTimeout(r, ms)); await s.loadWindow(); s.showWindow(); await nap(300); go(.05, 20);
    }, { folder: ADDRESS, calm });
    return { page, trouble };
  };
  await t.test('it draws from both sides, on every quality level, without a word from the graphics chip', async () => {
    const { page, trouble } = await open(false);
    const seen = await page.evaluate(async () => {
      const out = {}; for (const l of ['high', 'mid', 'low']) { stage._.setLevel(l); go(.05, 2); } out.inside = { mirror: mirror.uMirror.value, yard: !!mirror.uYard.value }; stage._.setLevel('high');
      stage.hold('color'); for (const house of ['gray', 'brick']) { await stage.build(house); go(.05, 30); } out.calls = stage.stats().drawCalls; await stage.rest(); go(.05, 20);
      stage.hold('open'); await nap(50); go(.05, 20); stage.drive(1); go(1 / 60, 30); out.lit = mirror.uGlintPower.value; go(1 / 60, 90); out.after = mirror.uGlintPower.value; stage.dim(); go(.05, 20); out.dark = mirror.uMirror.value; return out;
    });
    assert.deepEqual(trouble, []); assert.deepEqual(seen.inside, { mirror: 1, yard: true }, 'the glass mirrors the yard they see'); assert.equal(seen.dark, 0, 'and nothing in the dark');
    assert.ok(seen.lit > .2, 'a light passes over the glass when the part is there'); assert.equal(seen.after, 0, 'and is gone again'); assert.ok(seen.calls <= 66, `${seen.calls} draw calls from the yard`); await page.close();
  });
  await t.test('with reduced motion no light passes over it', async () => {
    const { page } = await open(true), most = await page.evaluate(async () => { stage.hold('open'); go(.05, 20); stage.drive(1); let m = 0; for (let i = 0; i < 40; i++) { go(1 / 30, 1); m = Math.max(m, mirror.uGlintPower.value); } return m; }); assert.equal(most, 0); await page.close();
  });
  await t.test('the views have the size the shader counts on, and stay small', async () => {
    const page = await browser.newPage(); await page.route('**/bare.html', r => r.fulfill({ contentType: 'text/html', body: '' })); await page.goto(ADDRESS + 'bare.html');
    const size = await page.evaluate(async names => Object.fromEntries(await Promise.all(names.map(async n => { const i = new Image(); i.src = `img/view/${n}.webp`; await i.decode(); return [n, [i.naturalWidth, i.naturalHeight]]; }))), ['summer', 'winter', 'street', 'room']);
    assert.deepEqual(size, { summer: [1024, 640], winter: [1024, 640], street: [1024, 640], room: [1024, 512] });
    const dir = new URL(`../${FOLDER}/img/view/`, import.meta.url), total = fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(new URL(f, dir)).size, 0); assert.ok(total < 110000, `${total} bytes`); await page.close();
  });
  await t.test('on the pictures, the words about a trouble point at the window', () => {
    const { tags } = JSON.parse(fs.readFileSync(new URL(`../${FOLDER}/img/still/set.json`, import.meta.url), 'utf8')); assert.deepEqual(Object.keys(tags).sort(), ['clean', 'drafts', 'fogged', 'noise']);
    for (const [id, [x, y]] of Object.entries(tags)) assert.ok(x > .1 && x < .9 && y > .1 && y < .9, `${id} at ${x}, ${y}`);
  });
  await t.test('a part is heard while it moves and silent once it is still', async () => {
    const page = await browser.newPage(); await page.route('**/bare.html', r => r.fulfill({ contentType: 'text/html', body: '' })); await page.goto(ADDRESS + 'bare.html');
    const [moving, still] = await page.evaluate(async folder => {
      const real = AudioNode.prototype.connect; let meter; AudioNode.prototype.connect = function (to, ...r) { if (to === this.context.destination && !meter) { meter = this.context.createAnalyser(); real.call(this, meter); } return real.call(this, to, ...r); };
      const { audio } = await import(folder + 'js/audio.js'), nap = ms => new Promise(r => setTimeout(r, ms)), loud = () => { const d = new Float32Array(2048); meter.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length); };
      audio.unlock(); await audio.load(); await nap(500); let most = 0; for (let i = 0; i < 25; i++) { audio.play('rub', { part: 'open', speed: 2 }); await nap(16); most = Math.max(most, loud()); } await nap(700); return [most, loud()];
    }, ADDRESS);
    assert.ok(moving > .003 && moving < .15, `${moving}`); assert.ok(still < .0005, `${still}`); await page.close();
  });
});

test('the window tells the sound that a part is moving, and how fast', { timeout: 90000 }, async t => {
  await Promise.all([['in 3D', { depth: true }], ['on pictures', { link: '?plain=1' }]].map(([name, how]) => t.test(name, async () => {
    const { page, close } = await visit({ words: 'approved', calm: false, ...how }); page.setDefaultTimeout(40000);
    await page.waitForFunction(() => document.documentElement.classList.contains('live')); await openBox(page); await answer(page, 'drafts'); await page.waitForSelector('#amount:visible');
    await page.evaluate(async () => { const { audio } = await import(new URL('js/audio.js', location.href).href), real = audio.play; window.rubs = []; audio.play = (cue, how) => { if (cue === 'rub') window.rubs.push(how); return real(cue, how); }; });
    const part = await page.$eval('.tile[aria-pressed=true]', e => e.dataset.f); await page.waitForTimeout(600); await page.$eval('#amount', async bar => { for (let v = 0; v <= 60; v += 6) { bar.value = v; bar.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 40)); } });
    await page.waitForFunction(() => window.rubs.some(r => r.speed > 0), null, { timeout: 8000 }); assert.ok((await page.evaluate(() => window.rubs)).every(r => r.part === part), part); await close();
  })));
});
