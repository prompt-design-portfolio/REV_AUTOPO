// The gift price by the month: the sum is right, and it never stands there without its rate and its conditions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, config = (await load('js/config.js')).default, price = { regular: '2800', yours: '1400' }, M = 'TO BE CONFIRMED: ', settings = { ...LIVE, price };
const clean = Object.fromEntries(Object.entries(copy.monthly).map(([k, v]) => [k, v.replace(M, '')])), all = { words: 'approved', settings, calm: true };
const text = (page, where) => page.locator(where).evaluate(el => el.innerText.trim().replace(/\s+/g, ' ')), whole = page => page.evaluate(() => document.documentElement.textContent.replace(/<script[\s\S]*?<\/script>/g, ''));
const run = (name, t, body) => t.test(name, body);

// paid back month by month, the way a lender does it, without the formula on the page
const left = (owed, pay, apr, months) => { for (let i = 0; i < months; i++) owed = owed * (1 + apr / 1200) - pay; return owed; };

test('the settings are what Corey gave: 15 years, 10.99, four windows', () => { assert.deepEqual(config.financing, { years: 15, apr: 10.99, windows: 4 }); assert.deepEqual(config.price, price); assert.equal(config.offerTerms, 'Installation included. Minimum of four windows.'); });
test('$15.90 a month pays off one window in 180 months, and $63.61 four', () => {
  for (const [owed, pay] of [[1400, 15.90], [5600, 63.61]]) { assert.ok(Math.abs(left(owed, pay, 10.99, 180)) < 5, `${pay} leaves ${left(owed, pay, 10.99, 180)}`); assert.ok(left(owed, pay - .01, 10.99, 180) > left(owed, pay, 10.99, 180)); assert.ok(Math.abs(left(owed, pay, 10.99, 180)) < Math.abs(left(owed, pay + .01, 10.99, 180)) && Math.abs(left(owed, pay, 10.99, 180)) < Math.abs(left(owed, pay - .01, 10.99, 180)), 'the nearest cent'); }
});
test('on the page', { concurrency: 4 }, async t => {
  await Promise.all([
    run('under the gift price, with its rate and conditions on the card, on the form and in the request', t, async () => {
      const { page, sent, trouble, close } = await visit(all); await openBox(page); assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /a month/, 'not before the gift is unlocked'); await answer(page, 'drafts'); for (const k of copy.answers.drafts.keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await page.waitForTimeout(400);
      const note = '$15.90 a month is for one window: 180 payments, nothing down, with approved credit. Four windows are $63.61 a month.', plan = '15 years at 10.99% APR. No prepayment penalty.';
      assert.equal(await text(page, '.p-month'), `or $15.90 a month ${plan}`); assert.equal(await text(page, '#r-month'), note);
      await page.click('#claim'); await page.waitForTimeout(600); assert.equal(await text(page, '#f-month'), `${plan} ${note}`); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '(410) 555-0123'); await page.waitForTimeout(1300); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 9000 });
      assert.ok(sent[0].offerTerms.endsWith(`${plan} ${note}`)); assert.ok(sent[0].brief.some(b => /or \$15\.90 a month/.test(b))); assert.deepEqual(trouble, []); await close();
    }),
    run('it arrives last, after the new price has landed', t, async () => {
      const { page, close } = await visit({ ...all, calm: false }); await openBox(page); await answer(page, 'drafts'); for (const k of copy.answers.drafts.keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 });
      const seen = await page.evaluate(() => new Promise(done => { const out = [], began = performance.now(), look = () => { out.push([document.querySelector('.r-price b').textContent, +getComputedStyle(document.querySelector('.r-price b')).opacity, +getComputedStyle(document.querySelector('.p-month')).opacity]); if (performance.now() - began < 5500) setTimeout(look, 40); else done(out); }; look(); }));
      const first = seen.findIndex(s => s[2] > 0); assert.ok(first > 0); assert.ok(seen.slice(0, first).some(s => s[0] === '$1,400' && s[1] === 1), 'the new price stood there alone'); assert.deepEqual(seen.at(-1), ['$1,400', 1, 1]); await close();
    }),
    ...Object.entries({
      'its conditions still to be confirmed': { copy: { monthly: { ...clean, note: M + clean.note } } }, 'its rate still to be confirmed': { copy: { monthly: { ...clean, plan: M + clean.plan } } }, 'no plan in the settings': { settings: { ...settings, financing: null } }, 'no words at all': { copy: { monthly: null } }, 'a line that lost its amount': { copy: { monthly: { ...clean, each: 'or by the month' } } }
    }).map(([name, change]) => run(`${name}: the price stays, without a monthly one`, t, async () => {
      const { page, trouble, close } = await visit({ ...all, ...change }); await page.waitForFunction(() => window.giftEarly.ready); const words = await whole(page); assert.match(words, /\$1,400/); assert.doesNotMatch(words, /a month|APR|15\.90/); assert.equal(await shows(page, '#f-month'), false); assert.deepEqual(trouble, []); await close();
    })),
    run('without an amount there is no monthly one either', t, async () => { const { page, close } = await visit({ ...all, settings: LIVE }); await page.waitForFunction(() => window.giftEarly.ready); assert.doesNotMatch(await whole(page), /a month|APR|\$\d/); await close(); }),
    run('nor after the last day', t, async () => { const { page, close } = await visit({ ...all, settings: { ...settings, offerExpires: '2026-01-31' } }); await page.waitForSelector('#claim2:visible', { timeout: 15000 }); await page.click('#claim2'); await page.waitForTimeout(400); assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /a month|APR|\$\d/); await close(); })
  ]);
});
