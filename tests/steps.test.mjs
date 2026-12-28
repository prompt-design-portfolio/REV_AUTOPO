// Walks through the page the way a homeowner would. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, say, keys, inHand, shows, finish, slide } from './site.mjs';
test.after(finish);


test('the opened box is the first step', { concurrency: 2 }, async t => {
  await Promise.all([
    t.test('on', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await answer(page, 'looking');
      assert.equal(await shows(page, '#rail .first-step'), true); assert.match(await page.getAttribute('#rail', 'aria-label'), /Box opened.*0 filled/);
      const [r, d] = await page.evaluate(() => [document.querySelector('#rail').getBoundingClientRect(), document.querySelector('#dock').getBoundingClientRect()].map(b => b.left + b.width / 2)); assert.ok(Math.abs(r - d) < 1, 'the keys stay in the middle'); await close();
    }),
    t.test('off', async () => {
      const { page, close } = await visit({ calm: true, settings: { headStart: false } }); await openBox(page); await answer(page, 'looking');
      assert.equal(await page.locator('#rail .first-step').count(), 0); assert.match(await say(page), /Try 3 things on the window to unlock your gift\.$/); await close();
    })
  ]);
});

test('by keyboard, with the question read aloud', async () => {
  const { page, close } = await visit({ phone: 'laptop', calm: true });
  await page.focus('#open'); await page.keyboard.press('Enter'); await page.waitForSelector('#ask:visible', { timeout: 15000 });
  await page.waitForFunction(() => document.activeElement.id === 'a-title', null, { timeout: 5000 });
  await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.dataset.answer), 'drafts');
  await page.keyboard.press('Enter'); await page.waitForSelector('#control input'); assert.equal(await inHand(page), 'seal'); await close();
});

test('live 3D: the question, one key, no errors', { timeout: 60000 }, async () => {
  const { page, trouble, close } = await visit({ depth: true, calm: true });
  await openBox(page); await answer(page, 'drafts'); assert.equal(await inHand(page), 'seal'); await page.waitForTimeout(1500); await slide(page);
  await page.waitForFunction(() => document.querySelectorAll('#rail .slot.has').length === 1, null, { timeout: 20000 }); assert.match(await say(page), /^Key 1 of 3: Comfort/); assert.deepEqual(trouble, []); await close();
});
