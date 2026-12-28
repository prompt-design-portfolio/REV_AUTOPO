// The gift as a price: the regular price on the window during the game, cut to the new one at the unlock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, price = { regular: '2800', yours: '1400' }, settings = { ...LIVE, price };
const words = Object.fromEntries(Object.entries(copy.price).map(([k, v]) => [k, v.replace(/^TO BE CONFIRMED: /, '')])), all = { words: 'approved', settings, calm: true };
const text = (page, where) => page.locator(where).evaluate(el => el.innerText.trim().replace(/\s+/g, ' '));
const play = async (page, id = 'drafts') => { await openBox(page); await answer(page, id); for (const k of copy.answers[id].keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 }); };
const ready = page => page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 5000 });
const hears = (page, words) => page.waitForFunction(w => document.querySelector('#live').textContent.replace(/\s+/g, ' ').includes(w), words, { timeout: 4000 });
const run = (name, t, body) => t.test(name, body);

test('the price from the window to the form', { concurrency: 5 }, async t => {
  await Promise.all([
    run('hangs on the window during the game only, and is cut on the card', t, async () => {
      const { page, trouble, close } = await visit(all);
      assert.equal(await shows(page, '#price'), false, 'not beside the box'); await openBox(page); assert.equal(await shows(page, '#price'), false, 'not during the question');
      await answer(page, 'drafts'); assert.equal(await text(page, '#price'), 'Regular price $2,800 a window'); assert.ok((await text(page, '#dock')).includes(words.start));
      for (const k of copy.answers.drafts.keys) await earn(page, k.move);
      await page.waitForSelector('#reward:visible', { timeout: 9000 }); await ready(page);
      assert.match(await text(page, '#card .r-price'), /^Regular price \$2,800 \$1,400 a window, installed You save \$1,400 or \$15\.90 a month 15 years at 10\.99% APR\. No prepayment penalty\.$/); assert.ok((await text(page, '#card')).includes(words.note));
      await hears(page, 'Regular price $2,800. Gift price $1,400 a window, or $15.90 a month.'); assert.equal(await page.getAttribute('.r-price', 'aria-hidden'), 'true', 'read out once, not twice');
      await page.click('#later'); await page.waitForTimeout(600); assert.equal(await shows(page, '#price'), false); assert.equal(await text(page, '#offer [aria-hidden]'), '$2,800 $1,400 a window or $15.90 a month');
      await page.click('#claim2'); assert.equal(await text(page, '#f-offer [aria-hidden]'), '$2,800 $1,400 a window or $15.90 a month'); assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /Half price|40% off/, 'one offer, not two');
      assert.deepEqual(trouble, []); await close();
    }),
    ...['noise', 'looks', 'clean', 'old', 'fogged', 'looking'].map(id => run(`"${id}" gets the same price`, t, async () => {
      const { page, close } = await visit(all); await play(page, id); await ready(page); assert.match(await text(page, '#card .r-price'), /\$2,800 \$1,400 a window, installed You save \$1,400 or \$15\.90 a month/); await close();
    })),
    run('starting over takes the tag down and hangs it again', t, async () => {
      const { page, close } = await visit(all); await play(page); await ready(page); await page.click('#later'); await page.waitForTimeout(600); await page.click('#again'); await page.waitForTimeout(500);
      assert.equal(await shows(page, '#price'), false); await play(page, 'old'); await ready(page); assert.equal(await text(page, '.r-big .r-price b'), '$1,400'); await close();
    })
  ]);
});

test('the cut', { concurrency: 2 }, async t => {
  // what the card looks like, picture by picture
  const film = page => page.evaluate(() => new Promise(done => {
    const seen = [], began = performance.now(), big = document.querySelector('.r-price b'), cut = document.querySelector('.p-was i');
    const look = () => { seen.push([Math.round(performance.now() - began), +getComputedStyle(big).opacity, big.textContent, cut.getBoundingClientRect().width > 20]); if (performance.now() - began < 3600) setTimeout(look, 40); else done(seen); }; look();
  }));
  await Promise.all([
    run('the old price stands alone, is struck through, and only then the new one counts down to its place', t, async () => {
      const { page, trouble, close } = await visit({ ...all, calm: false }); await play(page); const seen = await film(page);
      const struck = seen.findIndex(s => s[3]), shown = seen.findIndex(s => s[1] > 0), numbers = seen.slice(shown).map(s => +s[2].replace(/\D/g, ''));
      assert.ok(struck > 0 && shown > struck, `struck at ${struck}, shown at ${shown}`); assert.ok(seen[struck][0] - seen[0][0] > 500, 'time to read the old price');
      assert.ok(numbers.every((n, i) => !i || n <= numbers[i - 1]), 'never goes up'); assert.ok(new Set(numbers).size > 3, 'counts'); assert.equal(numbers.at(-1), 1400); assert.deepEqual(trouble, []); await close();
    }),
    run('tapping on before the end leaves nothing half done', t, async () => {
      const { page, trouble, close } = await visit({ ...all, calm: false }); await play(page); await ready(page); await page.click('#claim'); await page.waitForSelector('#form:visible');
      await page.waitForTimeout(2500); assert.equal(await page.$eval('.r-price b', b => b.textContent), '$1,400'); assert.equal(await page.evaluate(() => document.querySelector('.r-price').getAnimations({ subtree: true }).length), 0); assert.deepEqual(trouble, []); await close();
    }),
    run('with reduced motion nothing flies or counts', t, async () => {
      const { page, close } = await visit(all); await play(page); const seen = await film(page); assert.ok(seen.every(s => s[1] === 1 && s[2] === '$1,400' && s[3])); await close();
    })
  ]);
});

test('without a full, approved price it is "Half price per window", without an amount', { concurrency: 5 }, async t => {
  const M = 'TO BE CONFIRMED: ', cases = {
    'no price': { price: {} }, 'no price setting at all': { price: null }, 'one price missing': { price: { regular: '2800', yours: '' } }, 'a price still to be confirmed': { price: { regular: M + '2800', yours: '1400' } },
    'a new price that is not lower': { price: { regular: '1400', yours: '1400' } }, 'not a number': { price: { regular: 'about 2800', yours: '1400' } }
  }, check = async (settings, words, whole) => {      // the words are in place as soon as the page is; one of the cases is played to the end
    const { page, trouble, close } = await visit({ ...all, settings: { ...LIVE, ...settings }, copy: words ? { price: words } : {} }); await page.waitForFunction(() => window.giftEarly.ready);
    if (whole) { await play(page); await ready(page); await hears(page, 'Half price per window.'); }
    for (const place of ['#card', '#offer', '#f-offer']) assert.match((await page.locator(place).textContent()).replace(/\s+/g, ' '), /Half price per window/); assert.doesNotMatch(await page.evaluate(() => document.documentElement.textContent.replace(/<script[\s\S]*?<\/script>/g, '')), /\$\d/); assert.equal(await shows(page, '#price'), false); assert.deepEqual(trouble, []); await close();
  };
  await Promise.all([
    ...Object.entries(cases).map(([name, s]) => run(name, t, () => check(s, null, name === 'a price still to be confirmed'))),
    run('the line that says for which window still to be confirmed', t, () => check({ price }, { ...words, note: M + words.note })),
    run('the words "Regular price" still to be confirmed', t, () => check({ price }, { ...words, regular: M + words.regular })),
    run('an offer that has ended shows no price', t, async () => {
      const { page, close } = await visit({ ...all, settings: { ...settings, offerExpires: '2026-01-31' } }); await page.waitForFunction(() => /This offer has ended/.test(document.querySelector('#say').textContent), null, { timeout: 15000 });
      assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /\$\d|Half price|40% off/); await close();
    })
  ]);
});
