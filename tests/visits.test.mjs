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
      await again.page.waitForTimeout(750);
      await again.page.click('#ask [data-answer="old"]'); await again.page.waitForTimeout(600); assert.equal(await keys(again.page), 1);
      await again.page.waitForSelector('.tile.next[data-f="open"]'); await again.page.click('.tile.next'); await earn(again.page);
      assert.equal(await say(again.page), 'Key 2 of 3 ' + plain(copy.answers.old.keys[0].line), 'comfort was already theirs: the line, and no second comfort'); await close();
    }),
    t.test('any three moves unlock the gift, not only the suggested ones', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await answer(page, 'drafts');
      for (const m of ['tilt', 'open', 'glass']) { await earn(page, m); assert.ok((await say(page)).endsWith(plain(copy.answers.drafts.also[m])), 'every move has a line that fits the answer'); }
      await page.waitForSelector('#reward:visible', { timeout: 9000 }); await page.waitForFunction(() => document.activeElement.id === 'claim');
      await page.click('#later'); for (const m of ['open', 'tilt', 'lock', 'glass', 'seal', 'grid', 'color']) { await page.click(`[data-f="${m}"]`); await slide(page); assert.equal(await inHand(page), m); } await close();
    }),
    t.test('the question waits until the box is open and the window stands there', async () => {
      const { page, close } = await visit({});
      await page.evaluate(() => { window.seen = []; const t0 = performance.now(), look = () => { const a = document.querySelector('#ask'); seen.push([performance.now() - t0, !a.hidden, document.documentElement.dataset.screen]); requestAnimationFrame(look); }; look(); });
      await openBox(page); const seen = await page.evaluate(() => seen), first = seen.find(s => s[1]);
      assert.ok(first[0] > 1000, `came after ${Math.round(first[0])} ms`); assert.equal(first[2], 'window'); await close();
    }),
    t.test('a second tap, or one meant for the opening, does not answer the question', async () => {
      // the page taps itself while the tag falls, so that a busy computer is not too late for it
      let page, close; for (let turn = 0; turn < 4; turn++) {      // on a very busy computer it may still be too late: then once more
      ({ page, close } = await visit({})); await page.evaluate(() => { window.taps = 0; new MutationObserver((_, me) => { const ask = document.querySelector('#ask'); if (ask.hidden) return; me.disconnect(); const from = performance.now();
        const tap = () => { if (performance.now() - from > 540) return; const b = ask.querySelector('[data-answer="drafts"]').getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, on = document.elementFromPoint(x, y);
          if (on) { taps++; for (const kind of ['pointerdown', 'pointerup', 'click']) on.dispatchEvent(new (kind === 'click' ? MouseEvent : PointerEvent)(kind, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1, isPrimary: true })); } setTimeout(tap, 50); }; tap(); }).observe(document.querySelector('#ask'), { attributes: true, attributeFilter: ['hidden'] }); });
      await page.click('#open'); await page.waitForSelector('#ask:visible'); await page.waitForTimeout(700); if (await page.evaluate(() => taps) > 0) break; await close(); page = null; } assert.ok(page, 'no tap came early enough to count'); assert.equal(await shows(page, '#ask'), true); await page.waitForTimeout(500);
      assert.equal(await page.$eval('#dock', d => d.dataset.phase), 'ask', 'still waiting for an answer');
      const b = await page.locator('#ask [data-answer="old"]').boundingBox(), at = [b.x + b.width / 2, b.y + b.height / 2];
      await page.mouse.click(...at); await page.waitForTimeout(330); await page.mouse.click(...at); await page.waitForTimeout(500);
      assert.equal(await inHand(page), 'open', 'the second half of a double tap does not choose a tile'); await close();
    }),
    t.test('tapping on while a key is still flying does not lose its promise', async () => {
      const { page, close } = await visit({ words: 'approved' }); await openBox(page); await answer(page, 'drafts'); await slide(page); await page.waitForTimeout(200); await page.click('[data-f="lock"]');
      await page.waitForFunction(() => /^Key 1 of 3: Comfort/.test(document.querySelector('#say').textContent.trim()), null, { timeout: 2000 }); await page.waitForTimeout(1500); assert.match(await say(page), /^Key 1 of 3: Comfort/);
      await page.waitForFunction(() => /Slide across both locks/.test(document.querySelector('#say').textContent), null, { timeout: 4000 }); assert.equal(await inHand(page), 'lock'); await close();
    }),
    t.test('a tap ends the pause after the third promise', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await answer(page, 'looks'); await earn(page, 'open'); await earn(page, 'tilt'); await earn(page, 'lock');
      // timed by the page itself, so that a busy computer does not count
      await page.evaluate(() => { addEventListener('click', () => { window.tapped = performance.now(); }, true); new MutationObserver(() => { window.went ||= performance.now(); }).observe(document.querySelector('#dock'), { attributes: true, attributeFilter: ['data-phase'] }); });
      await page.waitForTimeout(150); await page.mouse.click(195, 120); await page.waitForFunction(() => window.went, null, { timeout: 5000 }); const took = await page.evaluate(() => went - tapped);
      assert.ok(took >= 0 && took < 400, `${took} ms`); await close();
    }),
    t.test('straight to the form from the question', async () => {
      const { page, trouble, close } = await visit({}); await openBox(page); await page.waitForSelector('#ask:visible'); await page.click('#shortcut');
      assert.equal(await shows(page, '#form'), true); assert.equal(await page.inputValue('#f-name'), ''); assert.equal(await page.inputValue('#f-phone'), '');
      await page.goBack(); await page.waitForSelector('#sheet', { state: 'hidden', timeout: 2000 });
      assert.equal(await shows(page, '#ask'), false); assert.equal(await shows(page, '#offer'), true); assert.deepEqual(trouble, []); await close();
    }),
    t.test('start over asks again', async () => {
      const { page, close } = await visit({ calm: true }); await openBox(page); await page.click('#shortcut'); await page.click('#close'); await page.waitForTimeout(400); await page.click('#again');
      assert.equal(await shows(page, '#ask'), false); await openBox(page); assert.equal(await shows(page, '#ask'), true); await close();
    }),
    t.test('an offer that has ended skips the box and the question, and the form still works', async () => {
      const { page, sent, trouble, close } = await visit({ words: 'approved', settings: { ...LIVE, offerExpires: '2026-01-31' } });
      await page.waitForFunction(() => /This offer has ended/.test(document.querySelector('#say').textContent), null, { timeout: 15000 });
      assert.equal(await shows(page, '#ask'), false); assert.equal(await shows(page, '#offer'), false);
      await page.click('#claim2'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send');
      await page.waitForFunction(() => /Thank you/.test(document.querySelector('#say').textContent)); assert.equal(sent.length, 1); assert.deepEqual(trouble, []); await close();
    }),
    t.test('a mistake in the wording file leaves a working preview', async () => {
      const { page, close } = await visit({ files: { 'js/copy.js': 'export default { question: "no end' }, calm: true });
      assert.equal(await shows(page, '#banner'), true); await openBox(page); assert.equal(await shows(page, '#ask'), false); await earn(page); assert.equal(await say(page), 'Key 1 of 3'); await close();
    })
  ]);
});
