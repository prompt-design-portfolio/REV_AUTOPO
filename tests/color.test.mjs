// The color of the outside: picking one, the key it earns, and where the choice goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, say, keys, inHand, shows, load, read, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, ''), all = { words: 'approved', calm: true };
const pick = (page, id) => page.click(`.dabs label:has([value=${id}])`), picked = page => page.$eval('.dabs input:checked', i => i.value).catch(() => ''), fetched = page => page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /color-/.test(n)).join(' '));
const run = (name, t, body) => t.test(name, body);

test('picking a color', { concurrency: 4 }, async t => {
  await Promise.all([
    run('one tap earns the key, a second color does not earn another', t, async () => {
      const { page, trouble, close } = await visit(all); await openBox(page); await answer(page, 'looks');
      assert.equal(await inHand(page), 'color'); assert.ok((await say(page)).includes(plain(copy.answers.looks.keys[0].ask)), await say(page)); assert.equal(await page.locator('.dabs label').count(), 6); assert.equal(await picked(page), 'white', 'it starts in white'); assert.deepEqual(await page.$$eval('.dabs label', l => l.map(e => [e.textContent, e.querySelector('i').style.getPropertyValue('--shade')])), copy.color.list.map(c => [plain(c.name), c.shade]), 'every color with its name and shade'); assert.equal(await keys(page), 0, 'and that is not a choice yet'); assert.equal(await page.locator('.flag.on').count(), 0, 'nothing is wrong with it');
      await pick(page, 'bronze'); await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 1, null, { timeout: 8000 }); assert.match(await say(page), /^Key 1 of 3: Beauty/);
      assert.match(await page.getAttribute('#scene', 'aria-label'), /white inside and bronze outside/);
      await pick(page, 'black'); await page.waitForTimeout(900); assert.equal(await keys(page), 1); assert.equal(await picked(page), 'black'); assert.match(await fetched(page), /color-black/);
      // another part and back: their color is still picked
      await earn(page, 'tilt'); await page.click('[data-f=color]'); assert.equal(await picked(page), 'black'); assert.equal(await keys(page), 2); assert.deepEqual(trouble, []); await close();
    }),
    run('by keyboard, with names', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'laptop' }); await openBox(page); await answer(page, 'looks');
      assert.equal(await page.textContent('.paints legend'), 'Pick a color for the outside'); await page.focus('.dabs input'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200); assert.equal(await picked(page), 'cream');
      await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 1, null, { timeout: 8000 }); assert.equal(await page.evaluate(() => document.activeElement.value), 'cream', 'the keyboard stays on the colors'); await close();
    }),
    run('it stays for the visit, and a fresh start takes it off', t, async () => {
      const { page, close } = await visit(all); await openBox(page); await answer(page, 'looks'); await earn(page, 'color'); await page.reload(); await page.waitForSelector('#rail .slot.has'); await page.click('[data-f=color]'); assert.equal(await picked(page), 'bronze');
      assert.equal(await page.evaluate(() => JSON.stringify(localStorage)).then(s => /bronze/.test(s)), false, 'only until the tab is closed'); await close();
    }),
    run('white counts too', t, async () => {
      const { page, close } = await visit(all); await openBox(page); await answer(page, 'looking'); await earn(page, 'open'); await page.click('[data-f=color]'); await pick(page, 'white'); await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 2, null, { timeout: 8000 }); await close();
    }),
    run('white with the keyboard: Space and Enter count on the one that is on already', t, async () => {
      for (const key of [' ', 'Enter']) { const { page, trouble, close } = await visit({ ...all, phone: 'laptop' }); await openBox(page); await answer(page, 'looks'); await page.focus('.dabs input[value=white]'); await page.keyboard.press(key); await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 1, null, { timeout: 8000 }); await page.waitForTimeout(400); assert.equal(await keys(page), 1); assert.deepEqual(trouble, []); await close(); }
    }),
    run('it goes along with the request', t, async () => {
      const { page, sent, close } = await visit({ ...all, settings: LIVE }); await openBox(page); await answer(page, 'looks'); await earn(page, 'color'); await page.click('#shortcut'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 15000 });
      assert.equal(sent[0].color, 'Bronze'); assert.deepEqual(sent[0].featuresTried, ['color']); assert.match(sent[0].brief.join(' '), /Liked the outside in Bronze\./); await close();
    }),
    run('live, without approved names there is no color, and the rest works', t, async () => {
      const { page, trouble, close } = await visit({ calm: true, words: 'marked', settings: LIVE }); await openBox(page); await page.waitForSelector('#control input'); assert.equal(await page.locator('[data-f=color]').count(), 0); assert.equal(await page.locator('.tile').count(), 6); await earn(page); assert.equal(await keys(page), 1); assert.deepEqual(trouble, []); await close();
    }),
    run('no button for a home while there are no pictures of one', t, async () => {
      const set = JSON.parse(read('img/still/set.json')); delete set.homes; const { page, close } = await visit({ ...all, files: { 'img/still/set.json': JSON.stringify(set) } }); await openBox(page); await answer(page, 'looks'); await page.waitForTimeout(500); assert.equal(await shows(page, '.h-main'), false); await close();
    })
  ]);
});

test('it fits every screen, and each color can be tapped', { concurrency: 5 }, async t => {
  await Promise.all(['small', 'short', 'usual', 'sideways', 'tablet', 'laptop'].map(phone => run(phone, t, async () => {
    const { page, trouble, close } = await visit({ ...all, phone }); await openBox(page); await answer(page, 'looks'); await page.waitForTimeout(500);
    const bad = await page.evaluate(() => {
      const out = [], own = (el, x, y) => { const at = document.elementFromPoint(x, y); return at && el.contains(at); };
      for (const el of [...document.querySelectorAll('.tile,.dabs label'), document.querySelector('#shortcut')]) {
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, name = el.textContent.trim();
        // the finger's reach: 44 px across, even where the button itself looks narrower
        for (const [dx, dy] of [[-21, 0], [21, 0], [0, -21], [0, 21]]) if (!own(el, x + dx, y + dy)) out.push(`${name} at ${dx},${dy}`);
        if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(name + ' is off the screen'); const words = el.querySelector('span'); if (words && words.getBoundingClientRect().width > r.width) out.push(name + ' is cut off');
      }
      if (document.documentElement.scrollWidth > innerWidth) out.push('wider than the screen'); return out;
    });
    assert.deepEqual(bad, []); assert.deepEqual(trouble, []); await close();
  })));
});

test('a phone on its side: the way on is on the screen once a color is picked', async () => {
  for (const settings of [LIVE, {}]) {
    const { page, close } = await visit({ ...all, phone: 'sideways', settings }); await openBox(page); await answer(page, 'looks'); await pick(page, 'black'); await page.waitForSelector('#control .go:visible'); await page.waitForTimeout(500);
    const [next, form, high] = await page.evaluate(() => [document.querySelector('#control .go').getBoundingClientRect().bottom, document.querySelector('#shortcut').getBoundingClientRect().bottom, innerHeight]); assert.ok(next <= high - 4 && form <= high, `they end at ${next} and ${form} of ${high}`); await close();
  }
});

test('live 3D: the outside and a color, without errors', { timeout: 90000 }, async () => {
  const { page, trouble, close } = await visit({ ...all, depth: true }); page.setDefaultTimeout(40000); await openBox(page); await answer(page, 'looks'); await page.waitForTimeout(1500); await pick(page, 'brown');
  await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 1, null, { timeout: 30000 }); assert.deepEqual(trouble, []); await close();
});
