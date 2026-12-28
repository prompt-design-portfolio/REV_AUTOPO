// Walks through the page the way a homeowner would. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, say, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, '');

test('going live', { concurrency: 4 }, async t => {
  await Promise.all([
    t.test('settings still marked to be confirmed do not switch the form on', async () => {
      const { page, sent, close } = await visit({ settings: { ...LIVE, consentText: 'TO BE CONFIRMED: draft consent', offerTerms: 'TO BE CONFIRMED: draft terms' }, calm: true });
      assert.equal(await shows(page, '#banner'), true, 'still a preview');
      await openBox(page); await page.click('#shortcut'); assert.match(await page.locator('#f-consent').innerText(), /^draft consent/);
      await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send');
      await page.waitForFunction(() => /This is a preview/.test(document.querySelector('#say').textContent));
      assert.equal(sent.length, 0); await close();
    }),
    t.test('live with nothing approved: no question, no marker, and the game still works', async () => {
      const { page, trouble, close } = await visit({ settings: LIVE, calm: true });
      await openBox(page);
      assert.equal(await shows(page, '#banner'), false); assert.equal(await shows(page, '#ask'), false);
      for (const n of [1, 2]) { await earn(page, await page.$eval('.tile.next,.tile[aria-pressed=true]', e => e.dataset.f)); assert.equal(await say(page), `Key ${n} of 3`); await page.waitForSelector('.tile.next'); await page.click('.tile.next'); }
      await earn(page); await page.waitForSelector('#reward:visible', { timeout: 9000 });
      assert.doesNotMatch(await page.evaluate(() => document.body.innerText + document.body.textContent), /to be confirmed/i);
      assert.deepEqual(trouble, []); await close();
    }),
    t.test('live with only some answers approved shows only those', async () => {
      const some = structuredClone(copy); some.question = plain(some.question); for (const id of ['drafts', 'looks', 'looking']) some.answers[id].label = plain(some.answers[id].label);
      const { page, close } = await visit({ settings: { ...LIVE, copy: some }, calm: true });
      await openBox(page); assert.deepEqual(await page.$$eval('#ask [data-answer]', b => b.map(x => x.dataset.answer)), ['drafts', 'looks', 'looking']);
      await answer(page, 'drafts'); await earn(page); assert.equal(await say(page), 'Key 1 of 3', 'its lines are not approved yet'); await close();
    }),
    t.test('preview says how many lines are still to be confirmed', async () => {
      const { page, close } = await visit({});
      const n = await page.evaluate(async () => { const c = (await import('./js/config.js?real')).default; let n = 0; const go = v => { if (typeof v === 'string') n += /^to be confirmed:/i.test(v); else if (v && typeof v === 'object') Object.values(v).forEach(go); }; go(c); return n; });
      assert.ok(n > 25); assert.match(await page.locator('#banner').innerText(), new RegExp(`\\b${n} lines to confirm`)); await close();
    }),
    t.test('the preview bar never covers the logo, even on two lines', async () => {
      const { page, close } = await visit({ phone: 'small' }); await page.waitForTimeout(400);
      const [bar, logo] = await page.evaluate(() => ['#banner', '.plate'].map(s => document.querySelector(s).getBoundingClientRect()).map(r => [r.top, r.bottom])); assert.ok(logo[0] >= bar[1], `${logo[0]} under ${bar[1]}`); await close();
    })
  ]);
});
