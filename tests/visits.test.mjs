// Walks through the page the way a homeowner would. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, say, keys, inHand, shows, load, finish, LIVE, slide } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, '');

test('coming back, skipping and changing course', { concurrency: 4 }, async t => {
  await Promise.all([
    t.test('the same visit is not asked twice, and the answer is not kept on the phone', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await answer(page, 'clean'); await earn(page);
      assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /clean/);
      await page.reload(); await page.waitForSelector('#control input,.tile.next', { timeout: 15000 });
      assert.equal(await shows(page, '#ask'), false); assert.equal(await keys(page), 1); assert.match(await say(page), /^Key 1 of 3: Comfort/); await close();
    }),
    t.test('a later visit is asked once more, keeps its keys, and is never promised the same thing twice', async () => {
      const { page, context, close } = await visit({ calm: true }); await openBox(page); await answer(page, 'drafts'); await earn(page);
      await page.close();      // a new tab has no memory of the answer
      const again = await visit({ context }); await again.page.waitForSelector('#ask:visible', { timeout: 15000 });
      await again.page.click('#ask [data-answer="old"]'); assert.equal(await keys(again.page), 1);
      await again.page.waitForSelector('.tile.next[data-f="open"]'); await again.page.click('.tile.next'); await earn(again.page);
      assert.match(await say(again.page), /^Key 2 of 3: Peace of mind/); await close();
    }),
    t.test('any three moves unlock the gift, not only the suggested ones', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await answer(page, 'drafts');
      for (const [i, m] of ['tilt', 'open', 'glass'].entries()) { await earn(page, m); assert.ok((await say(page)).includes(plain(copy.answers.drafts.keys[i].line)), 'the line fits the answer, whatever was moved'); }
      await page.waitForSelector('#reward:visible', { timeout: 9000 }); await page.waitForFunction(() => document.activeElement.id === 'claim');
      await page.click('#later'); for (const m of ['open', 'tilt', 'lock', 'glass', 'seal', 'grid']) { await page.click(`[data-f="${m}"]`); await slide(page); assert.equal(await inHand(page), m); } await close();
    }),
    t.test('a tap ends the pause after the third promise', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await answer(page, 'looks'); await earn(page, 'open'); await earn(page, 'tilt'); await earn(page, 'lock');
      const from = Date.now(); await page.waitForTimeout(150); await page.mouse.click(195, 120); await page.waitForFunction(() => document.querySelector('#dock').dataset.phase !== 'game', null, { timeout: 5000 });
      assert.ok(Date.now() - from < 1100, `${Date.now() - from} ms`); await close();
    }),
    t.test('straight to the form from the question', async () => {
      const { page, trouble, close } = await visit({}); await openBox(page); await page.waitForSelector('#ask:visible'); await page.click('#shortcut');
      assert.equal(await shows(page, '#form'), true); assert.equal(await page.inputValue('#f-name'), ''); assert.equal(await page.inputValue('#f-phone'), '');
      await page.goBack(); await page.waitForTimeout(500);
      assert.equal(await shows(page, '#sheet'), false); assert.equal(await shows(page, '#ask'), false); assert.equal(await shows(page, '#offer'), true); assert.deepEqual(trouble, []); await close();
    }),
    t.test('start over asks again', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await page.click('#shortcut'); await page.click('#close'); await page.waitForTimeout(400); await page.click('#again');
      assert.equal(await shows(page, '#ask'), false); await openBox(page); assert.equal(await shows(page, '#ask'), true); await close();
    }),
    t.test('an offer that has ended skips the box and the question, and the form still works', async () => {
      const { page, sent, trouble, close } = await visit({ approve: true, settings: { ...LIVE, offerExpires: '2026-01-31' } });
      await page.waitForFunction(() => /This offer has ended/.test(document.querySelector('#say').textContent), null, { timeout: 15000 });
      assert.equal(await shows(page, '#ask'), false); assert.equal(await shows(page, '#offer'), false);
      await page.click('#claim2'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send');
      await page.waitForFunction(() => /Thank you/.test(document.querySelector('#say').textContent)); assert.equal(sent.length, 1); assert.deepEqual(trouble, []); await close();
    }),
    t.test('a mistake in the wording file leaves a working preview', async () => {
      const { page, close } = await visit({ files: { 'js/copy.js': 'export default { question: "no end' }, calm: true });
      await page.waitForFunction(() => performance.getEntriesByType('navigation')[0].type === 'reload' && window.giftEarly.ready, null, { timeout: 15000 });
      assert.equal(await shows(page, '#banner'), true); await openBox(page); assert.equal(await shows(page, '#ask'), false); await earn(page); assert.equal(await say(page), 'Key 1 of 3'); await close();
    })
  ]);
});
