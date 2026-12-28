// Letters made larger by the phone, for people who need them: the offer keeps its button on the screen, and no card is cut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, offerTerms = 'Minimum of four windows. New customers only. Cannot be combined with other discounts.';
const all = { words: 'approved', calm: true }, price = { regular: '2800', yours: '1400' };
const run = (name, t, body) => t.test(name, body);
const larger = async (page, size) => { await page.evaluate(size => { let s = document.querySelector('#larger'); if (!s) { s = document.createElement('style'); s.id = 'larger'; document.head.append(s); } s.textContent = `html,body{-webkit-text-size-adjust:${size}%!important;text-size-adjust:${size}%!important}`; }, size); await page.waitForTimeout(200); };

test('the offer card', { concurrency: 5 }, async t => {
  const cases = [['small', 130], ['short', 130], ['short', 150], ['usual', 150]];
  await Promise.all(cases.flatMap(([phone, size]) => [['in words', {}], ['as a price', price]].map(([name, price]) => run(`${name}, ${phone}, ${size}%`, t, async () => {
    const { page, trouble, close } = await visit({ ...all, phone, settings: { ...LIVE, offerTerms, price } }); await larger(page, size); await openBox(page); await answer(page, 'noise');
    for (const k of copy.answers.noise.keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 5000 });
    const [top, bottom, high, wide, words] = await page.evaluate(() => [document.querySelector('.r-big').getBoundingClientRect().top, document.querySelector('#claim').getBoundingClientRect().bottom, innerHeight, document.querySelector('.paper').scrollWidth - document.querySelector('.paper').clientWidth, document.querySelector('#card').innerText]);
    assert.ok(top >= 0 && bottom <= high, `the button ends at ${bottom} of ${high}`); assert.ok(wide <= 0, `${wide} too wide`); for (const w of ['Covered for 50 years', '7900 double-hung', 'Minimum of four windows', 'Offer ends', ...(price.yours ? ['or $15.90 a month', '10.99% APR', '180 payments', '$63.61 a month'] : [])]) assert.ok(words.includes(w), w); assert.deepEqual(trouble, []); await close();
  }))));
});

test('the three cards', { concurrency: 4 }, async t => {
  const cut = page => page.evaluate(() => [...document.querySelectorAll('#cards button')].filter(b => b.offsetParent).flatMap(b => { const r = b.getBoundingClientRect(), s = document.createRange(); s.selectNodeContents(b.querySelector('span:last-child')); const w = s.getBoundingClientRect(); return w.left < r.left - .5 || w.right > r.right + .5 || w.bottom > r.bottom + .5 || r.right > innerWidth || r.left < 0 || r.bottom > innerHeight || r.top < 0 ? [`${b.innerText} ${[w.left, w.right, w.bottom].map(Math.round)} in ${[r.left, r.right, r.bottom].map(Math.round)}`] : []; }));
  await Promise.all(['small', 'short', 'usual', 'sideways'].map(phone => run(phone, t, async () => {
    const { page, close } = await visit({ ...all, phone, settings: LIVE }); await openBox(page); await answer(page, 'noise');
    for (const size of [100, 130, 150]) { await larger(page, size); await page.click('#pill'); await page.waitForTimeout(150); assert.deepEqual(await cut(page), [], `${size}%`); await page.waitForTimeout(500); await page.click('#back'); await page.waitForTimeout(100); }
    await close();
  })));
});
