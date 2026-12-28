// The one green button after each key, the way to the price, the smaller tag, and the order of the form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, slide, keys, inHand, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, ''), next = f => plain(copy.onward[f]);
const all = { words: 'approved', calm: true, settings: { ...LIVE, price: { regular: '2800', yours: '1400' } } }, run = (name, t, body) => t.test(name, body);
const label = page => page.locator('.onward').evaluate(b => b.textContent), box = (page, s) => page.locator(s).boundingBox();

test('from one key to the next', { concurrency: 4 }, async t => {
  await Promise.all([
    run('the button names the next move, starts it, and gives way to its slider', t, async () => {
      const { page, trouble, close } = await visit(all); await openBox(page); await answer(page, 'clean'); const moves = copy.answers.clean.keys.map(k => k.move); assert.equal(await page.locator('.onward').count(), 0);
      await earn(page, moves[0]); await page.waitForSelector('.onward:visible'); assert.equal(await label(page), next(moves[1])); assert.equal(await page.locator('#amount').count(), 0, 'the slider has done its work'); const b = await box(page, '.onward'); assert.ok(b.height >= 44 && b.width > 300);
      await page.click('.onward'); await page.waitForTimeout(700); assert.equal(await inHand(page), moves[1]); assert.equal(await page.locator('.onward').count(), 0); assert.ok(await page.locator(moves[1] === 'color' ? '.dabs' : '#amount').count()); assert.deepEqual(trouble, []); await close();
    }),
    run('the tile of a finished part brings its slider back', t, async () => {
      const { page, close } = await visit(all); await openBox(page); await answer(page, 'old'); await earn(page, 'open'); await page.waitForSelector('.onward:visible'); await page.waitForTimeout(600); await page.click('[data-f=open]'); await page.waitForSelector('#amount'); await close();
    }),
    run('with the keyboard the focus goes on to the button', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'laptop' }); await openBox(page); await answer(page, 'old'); await page.focus('#amount'); for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight'); await page.waitForSelector('.onward:visible'); assert.ok(await page.evaluate(() => document.activeElement.classList.contains('onward'))); await page.keyboard.press('Enter'); await page.waitForTimeout(700); assert.notEqual(await inHand(page), 'open'); await close();
    }),
    run('an answer by finger and then the keyboard: Enter on a tile takes that part in hand', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'laptop' }); await openBox(page); await answer(page, 'old'); await page.focus('[data-f=grid]'); await page.keyboard.press('Enter'); await page.waitForTimeout(400); assert.equal(await inHand(page), 'grid'); await close();
    }),
    run('no label stands half behind the price tag', t, async () => {
      for (const [phone, settings] of [['small', all.settings], ['small', { ...all.settings, leadEndpoint: '' }], ['short', all.settings], ['usual', all.settings]]) { const { page, close } = await visit({ ...all, phone, settings }); await openBox(page); await answer(page, 'drafts'); await page.waitForSelector('#price:visible'); await page.waitForTimeout(3600);
        const hit = await page.evaluate(() => { const t = document.querySelector('#price').getBoundingClientRect(); return [...document.querySelectorAll('.flag.on')].filter(f => { const r = f.getBoundingClientRect(); return r.right > t.left && r.left < t.right && r.top < t.bottom - 1 && r.bottom > t.top; }).map(f => f.textContent); }); assert.deepEqual(hit, [], phone); await close(); }
    }),
    run('beside the colors it is one more line, and the smallest phones keep the green tile', t, async () => {
      for (const [phone, there] of [['usual', true], ['small', false]]) { const { page, close } = await visit({ ...all, phone }); await openBox(page); await answer(page, 'looks'); await earn(page, 'color'); await page.waitForSelector('.tile.next'); assert.equal(await shows(page, '.onward'), there, phone); assert.ok(await shows(page, '.dabs')); await close(); }
    }),
    run('after the third key the button opens the gift at once', t, async () => {
      const { page, trouble, close } = await visit(all); await openBox(page); await answer(page, 'clean'); const moves = copy.answers.clean.keys.map(k => k.move); await earn(page, moves[0]); await earn(page, moves[1]); await earn(page, moves[2]);
      const from = Date.now(); await page.waitForFunction(w => document.querySelector('.onward')?.textContent === w, next('unlock')); await page.waitForTimeout(150); if (await shows(page, '.onward')) await page.click('.onward'); await page.waitForFunction(() => document.querySelector('#dock').dataset.phase !== 'game', null, { timeout: 1500 }); assert.ok(Date.now() - from < 1800, `${Date.now() - from} ms`);
      await page.waitForSelector('#reward:visible', { timeout: 6000 }); assert.deepEqual(trouble, []); await close();
    }),
    run('live, without approved words, there is the green tile and the slider', t, async () => {
      const { page, trouble, close } = await visit({ ...all, words: 'marked' }); await openBox(page); await page.waitForSelector('#amount'); await earn(page); await page.waitForSelector('.tile.next'); assert.equal(await page.locator('.onward').count(), 0); assert.equal(await page.locator('#amount').count(), 1); assert.deepEqual(trouble, []); await close();
    }),
    run('the price tag makes room on a phone once it has been read', t, async () => {
      const { page, close } = await visit({ ...all, calm: false }); await openBox(page); await answer(page, 'clean'); await page.waitForTimeout(500); const was = await box(page, '.p-tag'); await page.waitForFunction(() => document.querySelector('#price').classList.contains('less'), null, { timeout: 6000 }); await page.waitForTimeout(500); const is = await box(page, '.p-tag'); assert.ok(is.height < was.height * .65, `${was.height} to ${is.height}`);
      assert.match(await page.innerText('.p-tag'), /Regular price\s+\$2,800\s+a window/i); assert.ok(await page.evaluate(() => [...document.querySelectorAll('.p-tag > :is(span,b)')].every(e => parseFloat(getComputedStyle(e).fontSize) >= 12))); await close();
    }),
    run('the form: the fields, then the consent, then the button, then the rest', t, async () => {
      for (const phone of ['usual', 'short', 'small']) { const { page, close } = await visit({ ...all, phone }); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(700);
        const tops = await page.evaluate(() => ['f-title', 'f-name', 'f-phone', 'times', 'f-consent', 'send', 'f-trust', 'f-terms'].map(id => document.getElementById(id).getBoundingClientRect().top)); assert.deepEqual(tops, [...tops].sort((a, b) => a - b), phone); assert.equal(await page.innerText('#f-title'), plain(copy.trust.heading));
        const b = await box(page, '#send'), high = page.viewportSize().height; if (phone !== 'small') assert.ok(b.y + b.height <= high, `${phone}: the button ends at ${b.y + b.height} of ${high}`); await close(); }
    })
  ]);
});
