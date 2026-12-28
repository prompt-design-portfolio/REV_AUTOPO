// The whole house: it appears once a color is picked, takes every color and grid, changes with the House button, and never holds anybody up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { visit, openBox, answer, earn, say, keys, slide, load, read, finish, ADDRESS, FOLDER, PHONES } from './site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
test.after(finish);

const copy = (await load('js/copy.js')).default, all = { words: 'approved', calm: true }, HOMES = Object.keys(copy.color.houses);
const run = (name, t, body) => t.test(name, body), seen = page => page.getAttribute('#scene', 'aria-label'), pick = (page, id) => page.click(`.dabs label:has([value=${id}])`);
const outside = page => page.waitForFunction(() => /two-story house/.test(document.querySelector('#scene').getAttribute('aria-label')), null, { timeout: 15000 }), inside = page => page.waitForFunction(() => !/two-story house/.test(document.querySelector('#scene').getAttribute('aria-label')), null, { timeout: 8000 });
const files = page => page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /img\/home\/|home(s)?\.js/.test(n)).map(n => n.split('/').pop()));
const unlocked = `if (!localStorage.getItem('tc-gift2')) localStorage.setItem('tc-gift2', JSON.stringify({ opened: true, keys: ['open', 'tilt', 'lock'], promises: ['comfort', 'peace'], unlocked: true }))`;

test('the live house', async t => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); t.after(() => browser.close());
  const open = async (calm = false) => {
    const page = await browser.newPage({ viewport: { width: 195, height: 422 } }), trouble = []; page.setDefaultTimeout(60000);
    page.on('pageerror', e => trouble.push(e.message)); page.on('console', m => { if (/error|THREE/i.test(m.type() + m.text()) && !/favicon|GPU stall/.test(m.text())) trouble.push(m.text().slice(0, 400)); });
    await page.route('**/bare.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><style>canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas>' })); await page.goto(ADDRESS + 'bare.html');
    await page.evaluate(async ({ folder, calm }) => {
      const { createStage } = await import(folder + 'js/stage/index.js'), s = window.stage = await createStage({ canvas: document.getElementById('c'), quality: 'high', manual: true, reducedMotion: calm });
      window.told = []; s.on('whole', d => told.push(d.on)); window.nap = ms => new Promise(r => setTimeout(r, ms)); window.go = (dt, n) => s._.advance(dt, n);
      window.until = async ok => { for (let i = 0; i < 400 && !ok(); i++) await nap(25); if (!ok()) throw new Error('it never came: ' + ok); };
      window.out = async () => { s.hold('color'); await nap(60); go(.05, 30); await until(() => s._.whole?.ready('gray')); s.paint('#3b3632'); go(.05, 16); await until(() => told.at(-1) === true); go(.05, 100); };
      await s.loadWindow(); s.setInsets({ top: 40, bottom: 190 }, true); s.showWindow(); await nap(100); go(.05, 20);
    }, { folder: ADDRESS, calm });
    return { page, trouble };
  };
  await run('it is not made before anybody goes outside, appears after a pick, and costs few draw calls', t, async () => {
    const { page, trouble } = await open(), s = await page.evaluate(async () => {
      const o = { before: stage._.whole }; stage.hold('color'); await nap(60); go(.05, 30); await until(() => stage._.whole?.ready('gray')); go(.05, 60); o.unasked = told.length; o.near = stage._.T.v.whole;
      stage.paint('#3b3632'); go(.05, 16); await until(() => told.length); let last = stage._.rig.at.dist, back = 0; for (let i = 0; i < 50; i++) { go(.05, 1); const d = stage._.rig.at.dist; if (d < last - .001) back++; last = d; } go(.05, 60);
      const w = stage._.whole, home = w.get('gray'); return { ...o, back, whole: stage._.T.v.whole, calls: stage.stats().drawCalls, triangles: stage.stats().triangles, colors: [...new Set(home.state.map(s => s.now.getHexString()))], windows: home.state.length, run: w.u.uPaintRun.value, last: Math.max(...home.state.map(s => s.at)), box: w.shot().points.map(([x, y, z]) => stage._.rig.project({ x, y, z })).map(p => [p.x, p.y]) };
    });
    assert.equal(s.before, null); assert.equal(s.unasked, 0, 'the window stays close until something is picked'); assert.equal(s.near, 0); assert.equal(s.whole, 1); assert.equal(s.back, 0, 'the camera only ever goes back, in one move');
    assert.ok(s.windows >= 10); assert.deepEqual(s.colors, ['3b3632'], 'every window has the color'); assert.ok(s.run > s.last && s.last < 3.2, `the last one after ${s.last} s`); assert.ok(s.calls <= 6, `${s.calls} draw calls`); assert.ok(s.triangles < 20000, `${s.triangles} triangles`);
    for (const [x, y] of s.box) assert.ok(x > -1 && x < 196 && y > 39 && y < 233, `a corner of the house at ${Math.round(x)}, ${Math.round(y)}`); assert.deepEqual(trouble, []); await page.close();
  });
  await run('a color, a grid and another home from there: at once, on every window, on every quality level', t, async () => {
    const { page, trouble } = await open(), s = await page.evaluate(async homes => {
      await out(); const w = stage._.whole, o = {}; stage.paint('#8a6f4e'); await stage.grid('prairie', 'flat'); go(.05, 90); const state = id => w.get(id).state.map(s => [s.now.getHexString(), s.bars.join()].join()); o.gray = [...new Set(state('gray'))]; o.told = told.length;
      o.homes = []; for (const id of homes.slice(1)) { await stage.build(id); go(.05, 40); go(.05, 1); o.homes.push([w.shown, w.wiping, [...new Set(state(id))].join(), stage.stats().drawCalls]); } for (const l of ['low', 'mid']) { stage._.setLevel(l); go(.05, 3); }
      stage.grid('prairie', 'sdl'); await until(() => told.at(-1) === false); go(.05, 60); o.close = [stage._.T.v.whole, told.at(-1)]; return o;
    }, HOMES);
    assert.deepEqual(s.gray, ['8a6f4e,1,1,2']); assert.equal(s.told, 1, 'the house stays where it is'); assert.deepEqual(s.homes, HOMES.slice(1).map(id => [id, false, '8a6f4e,1,1,2', 4])); assert.deepEqual(s.close, [0, false], 'a style of grid is shown from close by'); assert.deepEqual(trouble, []); await page.close();
  });
  await run('another move, the unlock and starting over all lead back to the window', t, async () => {
    const { page, trouble } = await open(), s = await page.evaluate(async () => {
      const at = () => [stage._.T.v.whole, stage._.T.v.flip, stage._.whole.group.visible, stage._.room.wall.visible, told.at(-1)], o = {}; await out(); stage.hold('open'); go(.05, 3); stage.drive(1); go(.05, 40); o.move = [...at(), +stage._.rig.at.dist.toFixed(1)]; o.sash = stage._.T.v.lowY > .3;
      stage.hold('color'); await nap(50); go(.05, 40); await nap(50); go(.05, 80); o.again = stage._.T.v.whole; stage.dim(); go(.05, 14); o.dark = at(); stage.burst(); stage.daylight(); go(.05, 40); stage.hold('color'); await nap(50); go(.05, 40); await nap(50); go(.05, 80); o.after = stage._.T.v.whole; stage.rest(); go(.05, 40); o.rest = at(); return o;
    });
    assert.deepEqual(s.move.slice(0, 5), [0, 0, false, true, false]); assert.ok(s.move[5] < 9); assert.equal(s.sash, true); assert.equal(s.again, 1, 'their color is on: out there they see the house again'); assert.deepEqual(s.dark, [0, 0, false, true, false], 'gone within the time of the dark'); assert.equal(s.after, 1); assert.deepEqual(s.rest, [0, 0, false, true, false]); assert.deepEqual(trouble, []); await page.close();
  });
  await run('two picks before the house is there, and another move halfway: the last one counts, and nothing is left behind', t, async () => {
    const { page, trouble } = await open(), s = await page.evaluate(async () => {
      const o = {}; stage.hold('color'); await nap(30); go(.05, 20); stage.paint('#e8dcc0'); go(.05, 4); stage.paint('#3b3632'); go(.05, 20); await until(() => told.at(-1) === true); go(.05, 120); o.colors = [...new Set(stage._.whole.get('gray').state.map(s => s.now.getHexString()))];
      stage.hold('lock'); go(.05, 6); stage.hold('open'); go(.05, 6); o.turned = stage._.T.v.flip; go(.05, 50); o.end = [stage._.T.v.whole, stage._.T.v.flip, stage._.whole.group.visible, stage._.room.wall.visible]; return o;
    });
    assert.deepEqual(s.colors, ['3b3632']); assert.equal(s.turned, 1, 'the window does not turn while the house can still be seen'); assert.deepEqual(s.end, [0, 0, false, true]); assert.deepEqual(trouble, []); await page.close();
  });
  await run('with reduced motion the camera never travels, and no light runs along the house', t, async () => {
    const { page, trouble } = await open(true), s = await page.evaluate(async () => {
      stage.hold('color'); go(.05, 10); await until(() => stage._.whole?.ready('gray')); stage.paint('#3b3632'); go(.05, 10); await until(() => stage._.T.calls.length === 0); await nap(50); const seen = new Set(); for (let i = 0; i < 40; i++) { go(.02, 1); seen.add(stage._.rig.at.dist.toFixed(2)); }
      const far = stage._.T.v.whole, runs = stage._.whole.u.uPaintRun.value > 90; stage.grid('prairie', 'flat'); await until(() => stage._.whole.get('gray').state[1].bars[2] === 2); go(.05, 20); stage.grid('prairie', 'sdl'); await until(() => told.at(-1) === false); const way = new Set(); for (let i = 0; i < 30; i++) { go(.02, 1); way.add(stage._.rig.at.dist.toFixed(2)); } return { far, close: stage._.T.v.whole, way: way.size, stops: seen.size, run: runs, time: stage._.whole.u.uTime.value };
    });
    assert.equal(s.far, 1); assert.equal(s.close, 0); assert.ok(s.way <= 2, `${s.way} places on the way in`); assert.ok(s.stops <= 2, `${s.stops} places`); assert.equal(s.run, true); assert.equal(s.time, 0, 'leaves and clouds are still'); assert.deepEqual(trouble, []); await page.close();
  });
});

test('on the page', { concurrency: 4 }, async t => {
  await Promise.all([
    run('nothing of it is in the first view, nor before somebody goes outside', t, async () => {
      const { page, close } = await visit(all); await page.waitForSelector('#open'); await page.waitForTimeout(1500); assert.deepEqual(await files(page), []); await openBox(page); await answer(page, 'looking'); await page.waitForTimeout(800); assert.deepEqual(await files(page), []); await close();
    }),
    run('without 3D: the house comes after the color, once for each home that is seen, and a screen reader hears of it', t, async () => {
      const { page, trouble, close } = await visit({ ...all, link: '?plain=1' }); await openBox(page); await answer(page, 'looks'); await page.waitForTimeout(800); assert.deepEqual(await files(page), []); assert.doesNotMatch(await seen(page), /house/);
      await pick(page, 'bronze'); await outside(page); assert.match(await seen(page), /bronze outside\. .*two-story house with gray siding\. Choose/); assert.deepEqual((await files(page)).sort(), ['gray-frames.webp', 'gray-own.webp', 'gray.webp']);
      await pick(page, 'black'); await page.waitForTimeout(500); assert.match(await seen(page), /black outside.*two-story house/); const box = await page.locator('.house').boundingBox(); assert.ok(box.width >= 44 && box.height >= 44, 'a finger finds the button');
      await page.click('.house'); await page.waitForFunction(() => /red brick/.test(document.querySelector('#scene').getAttribute('aria-label'))); await page.waitForTimeout(400); assert.equal((await files(page)).length, 6); assert.equal(await page.textContent('#live'), 'Red brick');
      await page.click('.tile[data-f=tilt]'); await inside(page); assert.deepEqual(trouble, []); await close();
    }),
    run('the third key: the unlock comes by itself, no later than before the house', t, async () => {
      const { page, trouble, close } = await visit({ ...all, calm: false, link: '?plain=1' }); await openBox(page); await answer(page, 'looking'); await earn(page, 'open'); await earn(page, 'tilt'); await page.waitForTimeout(500); await page.click('[data-f=color]'); await page.waitForTimeout(400);
      const from = Date.now(); await pick(page, 'brown'); await outside(page); await page.waitForFunction(() => document.querySelector('#dock').dataset.phase === 'unlocking', null, { timeout: 9000 }); const took = Date.now() - from; assert.ok(took > 2300 && took < 6500, `${took} ms`); await inside(page); await page.waitForSelector('#claim:visible', { timeout: 15000 }); assert.deepEqual(trouble, []); await close();
    }),
    run('Make it yours: a color and a pattern show on the whole house, a style close by', t, async () => {
      const { page, trouble, close } = await visit({ ...all, link: '?plain=1', before: unlocked }); await page.click('.y-go', { timeout: 20000 }); await page.waitForSelector('#yours:visible'); await page.waitForTimeout(400); await page.click('#yours label:has([value=prairie])'); await outside(page); assert.match(await seen(page), /with a Prairie grid.*two-story house/);
      await pick(page, 'cream'); await page.waitForTimeout(700); assert.ok((await files(page)).includes('gray-prairie.webp')); assert.match(await seen(page), /two-story house/); await page.click('#yours label:has([value=sdl])'); await inside(page); assert.deepEqual(trouble, []); await close();
    }),
    run('Start over: the first home, white windows, and nothing shows before the next pick', t, async () => {
      const { page, trouble, close } = await visit({ ...all, link: '?plain=1', before: unlocked }); await page.waitForSelector('#claim2:visible'); await page.click('[data-f=color]'); await pick(page, 'black'); await outside(page); await page.click('.house'); await page.waitForTimeout(500); await page.click('#again'); await page.waitForSelector('#open:visible'); assert.doesNotMatch(await seen(page), /house/);
      await openBox(page); await answer(page, 'looks'); await page.waitForTimeout(2600); assert.doesNotMatch(await seen(page), /house/); await pick(page, 'white'); await outside(page); assert.match(await seen(page), /white double-hung.*gray siding/); assert.deepEqual(trouble, []); await close();
    }),
    run('a picture that does not come leaves the window as it is', t, async () => { const { page, close } = await visit({ ...all, link: '?plain=1', files: { 'img/home/gray.webp': null } }); await openBox(page); await answer(page, 'looks'); await pick(page, 'bronze'); await page.waitForTimeout(2500); assert.doesNotMatch(await seen(page), /house/); assert.equal(await keys(page), 1); await close(); }),
    run('live 3D on the page: a pick, the house, another home and another move, without errors', t, async () => {
      const index = read('js/stage/index.js').replace('average() < 14', 'false'); assert.notEqual(index, read('js/stage/index.js'));      // a computer without a graphics chip is too slow for it, and would get the pictures
      PHONES.tiny = { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }; const { page, trouble, close } = await visit({ ...all, calm: false, phone: 'tiny', depth: true, files: { 'js/stage/index.js': index } }); page.setDefaultTimeout(40000); await openBox(page); await answer(page, 'looks'); await pick(page, 'bronze'); await outside(page);
      await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 1); assert.match(await say(page), /^Key 1 of 3/); await page.click('.house'); await page.waitForFunction(() => /red brick/.test(document.querySelector('#scene').getAttribute('aria-label'))); await page.waitForTimeout(1500); await page.click('.tile[data-f=tilt]'); await inside(page); await slide(page); await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 2); assert.deepEqual(trouble, []); await close();
    })
  ]);
});

test('its size: the code, and the pictures for phones without 3D', () => {
  const zipped = ['js/stage/home.js', 'js/stage/homes.js'].reduce((n, f) => n + zlib.gzipSync(read(f)).length, 0); assert.ok(zipped < 40000, `${zipped} bytes`);
  const dir = new URL(`../${FOLDER}/img/home/`, import.meta.url), size = f => fs.statSync(new URL(f + '.webp', dir)).size, total = fs.readdirSync(dir).reduce((n, f) => n + fs.statSync(new URL(f, dir)).size, 0); assert.ok(total < 600000, `${total} bytes`);
  for (const id of HOMES) { assert.ok(size(id) < 41000, `${id} ${size(id)}`); for (const p of ['frames', 'own', 'colonial', 'prairie', 'french']) assert.ok(size(`${id}-${p}`) < 10000, `${id} ${p}`); }
});
