// Stage 2: the offer card, end dates by mail drop, proof, the people behind it, Rick's chapters, the warranty page and the form's trust lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { visit, openBox, answer, earn, say, shows, keys, inHand, load, read, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, config = (await load('js/config.js')).default, warranty = (await load('js/warranty.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, '');
const all = { words: 'approved', settings: LIVE, calm: true };
const text = (page, where) => page.locator(where).evaluate(el => el.textContent.trim().replace(/\s+/g, ' '));
const unlock = async (page, id = 'drafts') => { await openBox(page); await answer(page, id); for (const k of copy.answers[id].keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 5000 }); };
const run = (name, t, body) => t.test(name, body);
// reviews made up for the tests. They are nowhere on the page
const quotes = [{ text: 'First made-up review.', name: 'Test A.', town: 'Sampletown, MD', source: 'Sample Site', about: '' }, { text: 'Second made-up review.', name: 'Test B.', town: 'Sampletown, MD', source: 'Sample Site', about: 'drafts' }, { text: 'No source given.', name: 'Test C.', town: 'Sampletown, MD', source: '', about: '' }];

test('the offer card', { concurrency: 4 }, async t => {
  await Promise.all([
    ...Object.keys(copy.answers).map(id => run(`says "${id}" back, and the offer is the same`, t, async () => {
      const { page, trouble, close } = await visit(all); await unlock(page, id); const card = await text(page, '#card');
      for (const w of [plain(copy.answers[id].back), 'Half price per window', 'Do it once. Covered for 50 years.', plain(copy.card.onceNote), LIVE.offerTerms, 'Offer ends January\u00a031,\u00a02090.', 'Claim my gift'].map(w => w.replace(/\s+/g, ' '))) assert.ok(card.includes(w), `${w} | ${card}`);
      for (const other of Object.keys(copy.answers)) if (other !== id) assert.ok(!card.includes(plain(copy.answers[other].back)));
      assert.deepEqual(trouble, []); await close();
    })),
    run('50 years is not claimed without the note that says for which window', t, async () => {
      const { page, close } = await visit({ ...all, copy: { card: { once: 'Do it once. Covered for 50 years.', onceNote: 'TO BE CONFIRMED: x' } } }); await unlock(page); assert.doesNotMatch(await text(page, '#card'), /50 years/); await close();
    }),
    ...['small', 'usual', 'short', 'sideways', 'laptop'].flatMap(phone => [true, false].map(live => run(`offer, its terms and the button fit without scrolling: ${phone}, ${live ? 'live' : 'preview'}`, t, async () => {
      // terms as long as the real ones, and the answer with the longest line
      const offerTerms = plain(config.offerTerms).padEnd(90, ' x'), { page, close } = await visit({ ...all, phone, settings: live ? { ...LIVE, offerTerms } : { offerExpires: 'TO BE CONFIRMED: 2090-09-30' } }); await unlock(page, 'noise');
      const [b, d, h] = await page.evaluate(() => [document.querySelector('#claim').getBoundingClientRect(), document.querySelector('.r-big').getBoundingClientRect(), innerHeight].map(r => (r.toJSON ? r.toJSON() : r)));
      assert.ok(d.top >= 0 && b.bottom <= h, `button ends at ${b.bottom} of ${h}`); await close();
    })))
  ]);
});

test('end dates by mail drop', { concurrency: 4 }, async t => {
  const settings = { ...LIVE, drops: { spring1: '2089-05-09', old: '2026-01-31', draft: 'TO BE CONFIRMED: 2089-06-06', wrong: '2089-13-45' } };
  const ends = async link => { const { page, close } = await visit({ ...all, settings, link }); await page.waitForFunction(() => window.giftEarly.ready); await openBox(page).catch(() => {}); const r = [await text(page, '#r-ends'), await page.evaluate(() => document.documentElement.classList.contains('ended')), await shows(page, '#banner')]; await close(); return r; };
  await Promise.all([['?d=spring1', 'May 9, 2089'], ['?c=TEST&d=nowhere', 'January 31, 2090'], ['', 'January 31, 2090'], ['?d=draft', 'January 31, 2090'], ['?d=wrong', 'January 31, 2090'], ['?d=constructor', 'January 31, 2090'], ['?d=__proto__', 'January 31, 2090']].map(([link, date]) =>
    run(`${link || 'no drop'}: ${date}`, t, async () => { const [line, over, preview] = await ends(link); assert.equal(line.replace(/\u00a0/g, ' '), `Offer ends ${date}.`); assert.equal(over, false); assert.equal(preview, false); })));
  await run('a drop that is over ends the offer for its own cards', t, async () => {
    const { page, close } = await visit({ ...all, settings, link: '?d=old' }); await page.waitForFunction(() => /This offer has ended/.test(document.querySelector('#say').textContent), null, { timeout: 15000 }); assert.equal(await shows(page, '#offer'), false); await close();
  });
});

test('proof', { concurrency: 4 }, async t => {
  await Promise.all([
    run('beside every button that claims the offer, and on the form', t, async () => {
      const { page, close } = await visit({ ...all, copy: { proof: { ...JSON.parse(JSON.stringify(copy.proof).replaceAll('TO BE CONFIRMED: ', '')), quotes } } }); await unlock(page);
      assert.match(await text(page, '#card .proof'), /71,000\+ 5-Star Reviews.*Family owned since 1980.*Made in our own factory.*Our own installers/);
      await page.click('#later'); assert.equal(await shows(page, '#dock > .proof'), true);
      await page.click('.cards [data-more=warranty]'); await page.waitForSelector('#more:visible'); assert.equal(await shows(page, '#more .foot .proof'), true); await page.click('#more .shut'); await page.waitForTimeout(400);
      await page.click('#claim2'); assert.equal(await page.locator('#form .proof').count(), 1);
      assert.deepEqual(await page.$$eval('#form .quote', q => q.map(x => x.textContent.replace(/\s+/g, ' ').trim())), ['Test B., Sampletown, MD From Sample Site Second made-up review.', 'Test A., Sampletown, MD From Sample Site First made-up review.'], 'the one that fits the answer first, and none without a source'); await close();
    }),
    run('the reviews from Google: their own photos, stars read aloud, and the one that fits the answer first', t, async () => {
      assert.equal(copy.proof.quotes.length, 3);
      for (const q of copy.proof.quotes) { assert.match(q.name, /^[A-Z][a-z]+ [A-Z]\.$/, 'a first name and one letter'); assert.equal(q.source, 'Google'); assert.doesNotMatch(q.text, /for life|lifetime/i, 'nothing that the warranty does not say'); assert.ok(fs.statSync(new URL('../tc-309937929a42/' + plain(q.photo), import.meta.url)).size < 40000); assert.ok(q.sees && q.stars === 5); }
      for (const q of copy.proof.quotes) {
        const { page, trouble, close } = await visit(all); await openBox(page); await answer(page, q.about); await page.click('#shortcut'); await page.waitForTimeout(400); await page.$eval('#f-proof', e => e.scrollIntoView()); await page.waitForFunction(() => document.querySelector('.quote img').naturalWidth > 0);
        const first = await page.$eval('.quote', f => ({ name: f.querySelector('.who').textContent, photo: f.querySelector('img').getAttribute('src'), sees: f.querySelector('img').alt, stars: f.querySelector('.stars').getAttribute('aria-label'), text: f.querySelector('blockquote').textContent }));
        assert.deepEqual(first, { name: q.name, photo: plain(q.photo), sees: q.sees, stars: '5 out of 5 stars', text: q.text }); assert.equal(await page.locator('.quote').count(), 3); assert.deepEqual(trouble, []); await close();
      }
    }),
    run('a photo waits for the customer to say yes, and the review does not', t, async () => {
      const { page, close } = await visit({ ...all, copy: { proof: { ...copy.proof, quotes: copy.proof.quotes.map(q => ({ ...q, photo: 'TO BE CONFIRMED: ' + plain(q.photo) })) } } }); await openBox(page); await page.click('#shortcut'); assert.equal(await page.locator('.quote').count(), 3); assert.equal(await page.locator('.quote img').count(), 0); await close();
    }),
    run('empty settings show nothing at all', t, async () => {
      const { page, close } = await visit({ ...all, copy: { proof: { reviews: '', rating: '', site: '', points: [], quotes: [] }, trust: {}, card: {} } }); await unlock(page);
      assert.equal(await page.locator('.proof').count(), 0); await page.click('#claim'); assert.equal(await page.locator('.quote').count(), 0); assert.equal(await shows(page, '#f-trust'), false); await close();
    }),
    run('an average shows only with the site it comes from', t, async () => {
      const at = async proof => { const { page, close } = await visit({ ...all, copy: { proof: { points: [], quotes: [], reviews: '', ...proof } } }); await openBox(page); const r = await page.locator('.proof').count() ? await text(page, '#card .proof') : ''; await close(); return r; };
      assert.equal(await at({ rating: '4.8', site: '' }), ''); assert.equal(await at({ rating: '4.8', site: 'Sample Site' }), '4.8 out of 5 on Sample Site');
    })
  ]);
});

test('Rick, the film and the warranty before the unlock', { concurrency: 4 }, async t => {
  await Promise.all([
    run('phone: one button opens all three, and the keys stay', t, async () => {
      const { page, trouble, close } = await visit({ ...all, phone: 'short' }); await openBox(page); await answer(page, 'drafts'); await earn(page, 'seal'); await page.waitForSelector('.onward:visible');      // it comes a moment after the key, and the panel makes room for it
      assert.equal(await text(page, '#pill'), 'Meet us'); const h = await page.$eval('#dock', d => d.offsetHeight);
      await page.click('#pill'); assert.deepEqual(await page.$$eval('.cards button', b => b.filter(x => x.offsetParent).map(x => x.textContent.trim())), ['Meet Rick, our owner', 'Watch an installation', 'Our warranty']);
      assert.equal(await page.$eval('#dock', d => d.offsetHeight), h, 'the panel keeps its size'); assert.equal(await shows(page, '#shortcut'), true);
      await page.click('#back'); assert.equal(await shows(page, '.cards'), false); assert.match(await say(page), /^Key 1 of 3/);
      await page.click('#pill'); await page.click('.cards [data-more=warranty]'); await page.waitForSelector('#more:visible'); assert.equal(await text(page, '#more .foot .go'), 'Get my free estimate', 'nothing is claimed before it is unlocked');
      await page.click('#more .shut'); await page.waitForTimeout(400); assert.equal(await keys(page), 1); assert.equal(await shows(page, '#tiles'), true); await earn(page, 'lock'); assert.equal(await keys(page), 2);
      assert.deepEqual(trouble, []); await close();
    }),
    run('laptop: the row is there all along', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'laptop' }); await openBox(page); await answer(page, 'drafts'); assert.equal(await shows(page, '.cards'), true); assert.equal(await shows(page, '#pill'), false); await close();
    }),
    run('live with nothing approved: the button plays Rick, as before', t, async () => {
      const { page, close } = await visit({ settings: { ...LIVE, rick: { ...config.rick, buttonText: 'TO BE CONFIRMED: x' } }, calm: true }); await openBox(page); assert.equal(await text(page, '#pill'), 'Hear from Rick'); await page.click('#pill'); assert.equal(await page.$eval('#dock', d => d.classList.contains('talking')), true); await close();
    })
  ]);
});

test("Rick starts with the part that fits the answer, then offers the rest", { concurrency: 4 }, async t => {
  const at = s => s.split(':').reduce((n, x) => n * 60 + +x, 0);
  await t.test("every chapter is 30 to 60 seconds and begins and ends between two sentences", () => {
    const lines = [...read('video/rick-story.vtt').matchAll(/([\d:.]+) --> ([\d:.]+)[^\n]*\n([^\n]+)/g)].map(m => [at(m[1]), at(m[2]), m[3].trim()]);
    for (const [id, [a, b]] of Object.entries(config.rick.chapters)) {
      assert.ok(at(b) - at(a) >= 30 && at(b) - at(a) <= 60, `${id}: ${at(b) - at(a)} s`);
      const first = lines.find(l => l[1] > at(a) + .3), last = [...lines].reverse().find(l => l[0] < at(b) - .3);
      assert.match(first[2], /^[A-Z]/, `${id} begins: ${first[2]}`); assert.match(last[2], /[.?!]$/, `${id} ends: ${last[2]}`); assert.ok(Math.abs(first[0] - at(a)) < .3, `${id} begins at ${first[0]}`);
    }
  });
  await t.test('his last word is heard in full, and the next one never begins', () => {
    // the pauses in the sound of the film, in seconds: where a last word dies away and where the next begins
    const pauses = [[30, 30.55], [124, 124.8], [174.4, 174.87], [206, 206.55]], fade = +/left \/ \.(\d+),/.exec(read('js/rick.js'))[1] / 10;
    for (const [id, [, b]] of Object.entries(config.rick.chapters)) assert.ok(pauses.some(([from, to]) => at(b) - fade >= from - .001 && at(b) <= to), `${id} ends at ${b}`);
  });
  await Promise.all([
    run('plays the chapter and stops at its end', t, async () => {
      const chapters = { ...config.rick.chapters, old: ['2:46.0', '2:48.0'] };
      const { page, close } = await visit({ ...all, settings: { ...LIVE, rick: { ...config.rick, buttonText: 'Meet Rick, our owner', chapters } } }); await openBox(page); await answer(page, 'old'); await page.click('#pill'); await page.click('.cards [data-rick]'); const tall = () => page.$eval('#dock', d => d.offsetHeight), h = await tall();
      await page.waitForFunction(() => { const v = document.querySelector('#rick video'); return v && v.currentTime > 165.9 && !v.paused; }, null, { timeout: 15000 });
      await page.waitForSelector('#talk .after:visible', { timeout: 15000 }); assert.ok(await page.$eval('#rick video', v => v.paused && v.currentTime < 169)); assert.equal(await tall(), h, 'the panel keeps its size');
      assert.deepEqual(await page.$$eval('#talk .after button', b => b.map(x => x.textContent)), ['Back to the window', 'Hear the whole story']); assert.equal(await shows(page, '#pill'), false, 'one way back is enough');
      await page.click('#talk .after .whole'); await page.waitForFunction(() => { const v = document.querySelector('#rick video'); return !v.paused && v.currentTime < 20 && v.currentTime > .1; }, null, { timeout: 15000 });
      assert.ok(await page.$eval('#talk input', b => +b.max > 200)); await page.click('#talk .skip'); assert.equal(await shows(page, '#tiles'), true); assert.equal(await inHand(page), 'open'); await close();
    })
  ]);
});

test('the warranty page: a plain summary first, and every word of the terms still there', async () => {
  const { page, close } = await visit({ ...all, phone: 'usual' }); await unlock(page); await page.click('#later'); await page.click('.cards [data-more=warranty]'); await page.waitForSelector('.terms-page:visible');
  const seen = await page.locator('.terms-page').innerText(), whole = (await page.locator('.terms-page').textContent()).replace(/\s+/g, ' ');
  assert.ok(seen.includes(plain(copy.warranty.head)) && seen.includes(plain(copy.warranty.text)));
  assert.ok(seen.indexOf(plain(copy.warranty.head)) < seen.indexOf('Insulated glass seal failure'));
  const g = warranty.guarantee; for (const w of [warranty.product, warranty.star, warranty.governs, warranty.notCovered, warranty.voids, warranty.claim, warranty.transfer, g.title, g.intro, ...g.points.flat(), ...warranty.covered.flatMap(c => [c[0], c[1]])]) assert.ok(whole.includes(w), w);
  assert.ok(!seen.includes(warranty.notCovered) && !seen.includes(warranty.claim) && !seen.includes(g.intro), 'three sections wait closed'); assert.ok(seen.includes(warranty.governs), 'and this line does not');
  assert.deepEqual(await page.$$eval('.terms-page p', p => [...new Set(p.map(x => getComputedStyle(x).backgroundImage + getComputedStyle(x).boxShadow))]), ['nonenone'], 'plain text, not a gift tag');
  for (const [name, w] of [['What is not covered', warranty.notCovered], ['How to claim or transfer', warranty.claim], [g.title, g.intro]]) { await page.click(`summary:text-is("${name}")`); assert.ok((await page.locator('.terms-page').innerText()).includes(w), name); }
  await close();
});

test('trust lines on the form', async () => {
  const { page, close } = await visit({ ...all, settings: { ...LIVE, licenseLine: 'MHIC # 125294', phone: '(301) 450-6862' } }); await openBox(page); await page.click('#shortcut'); const form = await text(page, '#form');
  for (const w of ['No payment requested', 'No obligation', 'MHIC # 125294', '4200 Parliament Place, Suite 600, Lanham, MD 20706', 'Or call us: (301) 450-6862']) assert.ok(form.includes(w), w);
  assert.equal(await page.inputValue('#f-name'), ''); await close();
});
