// People take the moves in any order. What the page says and shows has to be true of the window in front of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, say, keys, load, read, finish } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, { CURES, cures } = await load('js/cures.js'), plain = s => (s || '').replace(/^TO BE CONFIRMED: /, ''), all = { words: 'approved', calm: true };
const run = (name, t, body) => t.test(name, body), pick = (page, id) => page.click(`.dabs label:has([value=${id}])`);
const CLAIMS = /\bclean\.|\bclean and\b|clear (glass|again|view)|see out again|fog is|warm in here|warmer room|old paint is gone|gap is (gone|closed)|clear and covered|look at that/i;      // true only after the right move

test('each trouble has its cure, and the first suggested move is one', () => {
  for (const [id, a] of Object.entries(copy.answers)) if (id in CURES) { assert.ok(cures(id, a.keys[0].move), id); for (const m of a.anytime) { assert.equal(cures(id, m), false, `${id}: ${m}`); assert.ok(a.keys.some(k => k.move === m) || a.also[m], `${id}: ${m} has words`); } }
  assert.deepEqual(Object.keys(CURES).sort(), ['clean', 'drafts', 'fogged', 'noise']);
});

test('no words run ahead of the window, for every answer and every first move', async () => {
  const { page, close } = await visit({ ...all, words: 'marked' });
  const said = await page.evaluate(async () => {
    const at = f => import(new URL(f, location.href).href), { message, MOVES } = await at('js/message.js'), { copy, progress } = await at('js/state.js'), out = [];
    for (const id of Object.keys(copy.answers)) { message.answer = id; for (const move of MOVES) { progress.keys = []; const ask = message.ask(move); progress.keys = [move]; out.push({ id, move, ask, line: message.said(move, '').line, cured: message.cured }); } }
    return out;
  });
  assert.equal(said.length, 49);
  for (const s of said) { assert.ok(s.line, `${s.id} ${s.move}: a line for the key`); if (!s.cured) { assert.doesNotMatch(s.line, CLAIMS, `${s.id} ${s.move}`); assert.doesNotMatch(s.ask, CLAIMS, `${s.id} ${s.move}`); } }
  const of = (id, move) => said.find(s => s.id === id && s.move === move);
  assert.equal(of('clean', 'lock').line, plain(copy.answers.looking.keys.find(k => k.move === 'lock').line)); assert.equal(of('clean', 'lock').ask, ''); assert.equal(of('clean', 'tilt').line, plain(copy.answers.clean.keys[0].line)); assert.equal(of('drafts', 'lock').ask, plain(copy.answers.drafts.keys[1].ask)); await close();
});

test('on the page', { concurrency: 4 }, async t => {
  await Promise.all([
    run('hard to clean, and the locks first', t, async () => {
      const { page, trouble, close } = await visit(all); await openBox(page); await answer(page, 'clean'); await page.click('[data-f=lock]'); await page.waitForTimeout(500); assert.doesNotMatch(await say(page), CLAIMS); await earn(page, 'lock'); assert.doesNotMatch(await say(page), CLAIMS);
      await earn(page, 'tilt'); assert.ok((await say(page)).includes(plain(copy.answers.clean.keys[0].line)), await say(page)); assert.deepEqual(trouble, []); await close();
    }),
    run('a color, and the next part at once: the key still comes', t, async () => {
      const { page, trouble, close } = await visit(all); await openBox(page); await answer(page, 'looks'); const early = await page.evaluate(() => new Promise(done => {      // both taps inside the page, so a slow computer cannot let the paint dry in between
        const tap = el => { const r = el.getBoundingClientRect(), at = { bubbles: true, detail: 1, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }; el.dispatchEvent(new PointerEvent('pointerdown', at)); el.dispatchEvent(new MouseEvent('click', at)); };
        tap(document.querySelector('.dabs input[value=bronze]')); setTimeout(() => { tap(document.querySelector('[data-f=tilt]')); done(document.querySelectorAll('#rail .slot.has').length); }, 60);
      })); assert.equal(early, 0, 'the paint is still wet');
      await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 1, null, { timeout: 8000 }); assert.equal(await page.$eval('.tile[aria-pressed=true]', e => e.dataset.f), 'tilt'); assert.deepEqual(trouble, []); await close();
    }),
    run('a color as the third move: a second one can be tried before the lights go down', t, async () => {
      const { page, close } = await visit(all); await openBox(page); await answer(page, 'drafts'); await earn(page, 'seal'); await earn(page, 'lock'); await page.click('[data-f=color]'); await page.waitForTimeout(400); await pick(page, 'bronze'); await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 3, null, { timeout: 8000 });
      await page.waitForTimeout(500); await pick(page, 'black'); await page.waitForTimeout(1500); assert.equal(await page.$eval('.dabs input:checked', i => i.value), 'black'); assert.equal(await page.isVisible('.dabs'), true, 'still there after another color');
      await page.mouse.click(190, 200); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await close();      // a tap on the window goes on
    })
  ]);
});

// the 3D stage by itself, moved on by hand, so nothing depends on how fast this computer draws
test('live 3D: each trouble goes with its cure, and a little of the noise stays', { timeout: 100000 }, async () => {
  const { page, trouble, close } = await visit({ ...all, depth: true }); page.setDefaultTimeout(60000);
  const got = await page.evaluate(async () => {
    const { createStage } = await import(new URL('js/stage/index.js', location.href).href), { CURES } = await import(new URL('js/cures.js', location.href).href);
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;width:80px;height:100px'; const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%'; box.append(canvas); document.body.append(box);
    const s = await createStage({ canvas, manual: true, quality: 'low' }), _ = s._, go = async n => { for (let i = 0; i < n; i += 5) { _.advance(.05, 5); await new Promise(r => setTimeout(r)); } }, out = {}, flags = {}; s.on?.('label', l => { if (l.id === 'trouble') flags.on = l.show; });
    await s.loadWindow(); s.showWindow(); await go(10);
    for (const [id, parts] of Object.entries(CURES)) for (const part of parts) {
      await s.trouble('', true); s.trouble(id, false, 'words'); await go(4); await new Promise(r => setTimeout(r, 60)); await go(24); const before = _.T.v.bad;
      const held = s.hold(part); await go(30); await held; s.drive(1); await go(60); await go(20); out[`${id} ${part}`] = [before, _.T.v.bad].map(v => +v.toFixed(2));
    }
    return out;
  });
  for (const [k, [before, after]] of Object.entries(got)) { assert.equal(before, 1, `${k} shows first`); assert.equal(after, k.startsWith('noise') ? 1 : 0, `${k} afterwards`); }
  assert.equal(Object.keys(got).length, 4); assert.deepEqual(trouble, []); await close();
});

test('live 3D that comes late: what was put right stays right', { timeout: 100000 }, async () => {
  const src = read('js/stage/index.js').replace("emit('tooslow'", "(() => {})('tooslow'").replace("  return {\n    kind: '3d'", "  return window.S = {\n    kind: '3d'"); assert.match(src, /window\.S = /);
  let come; const gate = new Promise(r => (come = r));
  const { page, trouble, close } = await visit({ ...all, depth: true }); page.setDefaultTimeout(60000); await page.route('**/js/stage/index.js', async r => { await gate; await r.fulfill({ contentType: 'text/javascript', body: src }); }); await page.reload();
  await openBox(page); await answer(page, 'clean'); await earn(page, 'tilt'); await page.click('[data-f=color]'); await pick(page, 'bronze'); await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 2, null, { timeout: 9000 }); come();
  await page.waitForFunction(() => window.S && document.documentElement.classList.contains('live') && S._.win.ready && S._.win.paint); await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => +S._.T.v.bad.toFixed(2)), 0, 'no dirt'); assert.equal(await page.evaluate(() => [...document.querySelectorAll('.flag.on')].some(f => /Dirt/.test(f.textContent))), false); assert.equal(await page.evaluate(() => S._.win.paint.uPaint.value.getHexString()), copy.color.list.find(c => c.id === 'bronze').shade.slice(1).toLowerCase()); assert.deepEqual(trouble, []); await close();
});

test('live 3D: the box comes back in its own place, also with less motion', { timeout: 100000 }, async () => {
  const { page, trouble, close } = await visit({ ...all, depth: true }); page.setDefaultTimeout(60000);
  const got = await page.evaluate(async () => {
    const { createStage } = await import(new URL('js/stage/index.js', location.href).href), out = [];
    for (const reducedMotion of [false, true]) {
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;width:80px;height:100px'; const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%'; box.append(canvas); document.body.append(box);
      const s = await createStage({ canvas, manual: true, quality: 'low', reducedMotion }), _ = s._, at = () => ['yaw', 'pitch', 'dist'].map(k => +_.rig.at[k].toFixed(2)), go = async n => { for (let i = 0; i < n; i += 5) { _.advance(.05, 5); await new Promise(r => setTimeout(r)); } };
      await s.loadBox(); s.showGift(); await go(10); const before = at(); await s.loadWindow(); s.showWindow(); await go(10); const held = s.hold('open'); await go(20); await held; s.rest(); s.showGift(); await go(30); out.push([before, at()]); s.dispose();
    }
    return out;
  });
  assert.equal(got.length, 2); for (const [before, after] of got) { assert.equal(before[1], 17); assert.deepEqual(after, before); } assert.deepEqual(trouble, []); await close();
});
