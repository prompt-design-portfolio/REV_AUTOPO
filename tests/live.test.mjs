// Walks through the page the way a homeowner would. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, say, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, '');

test('going live', { concurrency: 4 }, async t => {
  await Promise.all([
    // the consent sentence may be left out: the form works, and only the link to the privacy policy stands there
    t.test('without a consent sentence the form is live, and nothing stands in its place', async () => {
      const { page, trouble, sent, close } = await visit({ words: 'approved', settings: { ...LIVE, consentText: '' }, calm: true }); assert.equal(await shows(page, '#banner'), false); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(500);
      assert.equal((await page.textContent('#f-consent')).trim(), 'Privacy policy'); assert.equal(await page.getAttribute('#f-consent a', 'href'), LIVE.privacyUrl);
      await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.waitForTimeout(600); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 10000 }); assert.equal(sent.length, 1); assert.equal(sent[0].consentText, ''); assert.deepEqual(trouble, []); await close();
    }),
    // each setting on its own, and every way someone might type the marker
    ...[...['leadEndpoint', 'consentText', 'offerTerms', 'offerExpires', 'privacyUrl'].map(k => [k, `TO BE CONFIRMED: ${LIVE[k]}`]), ...['TO BE CONFIRMED', 'to be confirmed by legal', 'TO BE CONFIRMED - draft', 'TO BE CONFIRMED : draft', '"TO BE CONFIRMED: draft"', '[To be confirmed] draft', 'Draft, to be confirmed'].map(v => ['consentText', v])].map(([k, v]) =>
      t.test(`${k} set to ${v} does not switch the form on`, async () => {
        const { page, sent, close } = await visit({ settings: { ...LIVE, [k]: v }, calm: true });
        assert.equal(await shows(page, '#banner'), true, 'still a preview');
        await openBox(page); await page.click('#shortcut');
        assert.doesNotMatch(await page.evaluate(() => document.body.textContent), /to be confirmed:/i, 'the marker itself is not shown');
        await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send');
        await page.waitForFunction(() => /This is a preview/.test(document.querySelector('#say').textContent)); await page.waitForTimeout(200);
        assert.equal(sent.length, 0); await close();
      })),
    t.test('version B: words still to be confirmed show in preview only', async () => {
      const versions = { b: { line: 'TO BE CONFIRMED: Another line.', button: 'TO BE CONFIRMED: Another button' } };
      const live = await visit({ settings: { ...LIVE, versions }, link: '?v=b' }), first = await live.page.locator('#words').innerText(); await live.close();
      assert.match(first, /This one's on us\.[^]*Open your gift/); assert.doesNotMatch(first, /confirmed|Another/i);
      const preview = await visit({ settings: { versions }, link: '?v=b' }); assert.match(await preview.page.locator('#words').innerText(), /^Improving your home this year\?\s+Another line\.\s+Another button\b/); await preview.close();
    }),
    t.test('live with nothing approved: no question, no marker, and the game still works', async () => {
      const { page, trouble, close } = await visit({ settings: LIVE, calm: true });
      await openBox(page);
      assert.equal(await shows(page, '#banner'), false); assert.equal(await shows(page, '#ask'), false);
      for (const n of [1, 2]) { await earn(page, await page.$eval('.tile.next,.tile[aria-pressed=true]', e => e.dataset.f)); assert.equal(await say(page), `Key ${n} of 3`); await page.waitForSelector('.tile.next'); await page.click('.tile.next'); }
      await earn(page); await page.waitForSelector('#reward:visible', { timeout: 9000 });
      const all = await page.evaluate(() => document.body.innerText + document.body.textContent); assert.doesNotMatch(all, /to be confirmed/i);
      // none of these words either: here every one of them is still a draft
      const { default: copy } = await load('js/copy.js'), lines = o => (typeof o === 'string' ? [o.replace('TO BE CONFIRMED: ', '')] : o && typeof o === 'object' ? Object.values(o).flatMap(lines) : []);
      const drafts = [copy.question, copy.answers, copy.promises, copy.onward, copy.neighbor, copy.yours, copy.proof.points, copy.trust, copy.next].flatMap(lines).filter(d => d.length > 12);
      assert.ok(drafts.length > 80, `${drafts.length}`); for (const d of drafts) assert.ok(!all.includes(d), d);
      assert.deepEqual(trouble, []); await close();
    }),
    t.test('live with only some answers approved shows only those', async () => {
      const answers = Object.fromEntries(Object.entries(copy.answers).map(([id, a]) => [id, { label: (['drafts', 'looks', 'looking'].includes(id) ? '' : 'TO BE CONFIRMED: ') + plain(a.label), keys: a.keys.map(k => ({ ...k, line: 'TO BE CONFIRMED: ' + plain(k.line) })) }]));
      const { page, close } = await visit({ settings: LIVE, copy: { question: plain(copy.question), answers }, calm: true });
      await openBox(page); assert.deepEqual(await page.$$eval('#ask [data-answer]', b => b.map(x => x.dataset.answer)), ['drafts', 'looks', 'looking']);
      await answer(page, 'drafts'); await earn(page); assert.equal(await say(page), 'Key 1 of 3', 'its lines are not approved yet'); await close();
    }),
    t.test('one real answer beside "Just looking" is not a question', async () => {
      const answers = Object.fromEntries(['drafts', 'looking'].map(id => [id, { ...copy.answers[id], label: plain(copy.answers[id].label) }]));
      const { page, close } = await visit({ settings: LIVE, copy: { question: plain(copy.question), answers }, calm: true }); await openBox(page); assert.equal(await shows(page, '#ask'), false); await close();
    }),
    t.test('a mistake in the wording file does not switch a live form off', async () => {
      const { page, sent, close } = await visit({ settings: LIVE, files: { 'js/copy.js': 'export default { question: "no end' }, calm: true });
      await openBox(page); assert.equal(await shows(page, '#banner'), false); assert.equal(await shows(page, '#ask'), false);
      await page.click('#shortcut'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send');
      await page.waitForFunction(() => /Thank you/.test(document.querySelector('#say').textContent)); assert.equal(sent.length, 1); await close();
    }),
    t.test('preview says how many lines are still to be confirmed', async () => {
      const count = v => (typeof v === 'string' ? +!!v : Object.entries(v).reduce((n, [k, x]) => n + (['move', 'promise', 'about', 'id', 'shade', 'anytime'].includes(k) ? 0 : count(x)), 0));
      const drafts = JSON.stringify((await load('js/config.js')).default).split('TO BE CONFIRMED: ').length - 1;
      const { page, close } = await visit({}); assert.match(await page.locator('#banner').innerText(), new RegExp(`\\b${count(copy) + drafts} lines to confirm`)); await close();
      const done = await visit({ words: 'approved' }); assert.equal(await done.page.locator('#banner').innerText(), 'Preview: the estimate form is not connected yet.'); await done.close();
    }),
    t.test('the preview bar never covers the logo, even on two lines', async () => {
      const { page, close } = await visit({ phone: 'small' }); await page.waitForTimeout(400);
      const [bar, logo] = await page.evaluate(() => ['#banner', '.plate'].map(s => document.querySelector(s).getBoundingClientRect()).map(r => [r.top, r.bottom])); assert.ok(logo[0] >= bar[1], `${logo[0]} under ${bar[1]}`); await close();
    })
  ]);
});
