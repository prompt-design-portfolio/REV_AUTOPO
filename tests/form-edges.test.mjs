// What can go wrong around the form: hurried fingers, large letters, slow answers, and an offer that ends while the page is open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = v => JSON.parse(JSON.stringify(v).replaceAll('TO BE CONFIRMED: ', ''));
const price = { regular: '2800', yours: '1400' }, all = { words: 'approved', settings: { ...LIVE, phone: '(410) 555-0188' }, calm: true };
const text = (page, where) => page.locator(where).evaluate(el => el.innerText.trim().replace(/\s+/g, ' ')), thanked = page => page.waitForSelector('#thanks:visible', { timeout: 9000 });
const type = async page => { await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '(410) 555-0123'); };
const toForm = async page => { await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(1600); };
const answers = (page, reply) => page.route('https://leads.example/new', async r => { const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' }; if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); r.fulfill({ status: await reply(JSON.parse(r.request().postData())), headers: cors, body: '' }).catch(() => {}); });
const larger = (page, size) => page.evaluate(size => { let s = document.querySelector('#larger'); if (!s) { s = document.createElement('style'); s.id = 'larger'; document.head.append(s); } s.textContent = `html,body{-webkit-text-size-adjust:${size}%!important;text-size-adjust:${size}%!important}`; }, size);
const run = (name, t, body) => t.test(name, body);

test('hurried fingers and slow answers', { concurrency: 4 }, async t => {
  await Promise.all([
    run('the second half of a double tap is not a tap on the form, but a tap after typing is', t, async () => {
      const { page, sent, trouble, close } = await visit(all); await openBox(page); await page.waitForTimeout(1000);
      // two taps in the same spot, a moment apart: the one that opens the form, and one on its button
      const tap = (typed) => page.evaluate(typed => {
        const $ = s => document.querySelector(s), at = { bubbles: true, cancelable: true, detail: 1, clientX: 180, clientY: 700 }, press = el => { el.dispatchEvent(new PointerEvent('pointerdown', at)); el.dispatchEvent(new MouseEvent('click', at)); };
        press($('#shortcut')); if (typed) for (const [id, v] of [['#f-name', 'Test Person'], ['#f-phone', '4105550123']]) { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); } press($('#send')); return $('#e-name').textContent + $('#e-phone').textContent;
      }, typed);
      assert.equal(await tap(false), '', 'no complaint about empty fields'); await page.click('#close'); await page.waitForTimeout(500);
      await tap(true); await thanked(page); assert.equal(sent.length, 1); assert.deepEqual(trouble, []); await close();
    }),
    ...[['small', true], ['short', true], ['usual', false], ['android', false], ['small', false]].map(([phone, live]) => run(`a double tap on the button does nothing on the thank-you screen: ${phone}, ${live ? 'live' : 'preview'}`, t, async () => {
      const { page, trouble, close } = await visit(live ? { ...all, phone } : { phone, calm: true }); await toForm(page); await type(page); await page.waitForTimeout(live ? 3500 : 300); await page.$eval('#send', b => b.scrollIntoView({ block: 'center' }));
      // each tap by the moment the finger came down, counted from the moment the screen was there: a busy computer is slower than a hand
      await page.evaluate(() => { const box = document.querySelector('#thanks'); let shown = 0; window.taps = []; new MutationObserver(() => { shown ||= box.hidden ? 0 : performance.now(); }).observe(box, { attributes: true });
        addEventListener('pointerdown', e => { if (!box.hidden) window.taps.push({ after: e.timeStamp - (shown || performance.now()), hit: '' }); }, true); box.addEventListener('click', e => { window.taps.at(-1).hit = e.target.textContent.trim() || 'the page'; e.preventDefault(); }); });
      const { x, y, width, height } = await page.locator('#send').boundingBox(); await page.touchscreen.tap(x + width / 2, y + height / 2); if (live) await thanked(page);
      for (const [dx, dy] of [[0, 0], [0, 60], [-80, -40]]) { await page.waitForTimeout(60); await page.touchscreen.tap(x + width / 2 + dx, y + height / 2 + dy); }
      const taps = await page.evaluate(() => window.taps), hurried = taps.filter(t => t.after < 500);      // the page waits 600, and this clock starts a little later than the page's
       assert.deepEqual(hurried.filter(t => t.hit), []); if (hurried.length === taps.length) { assert.equal(await page.evaluate(() => document.activeElement.id), 'th-title'); assert.equal(await shows(page, '#thanks'), true); }
      await page.waitForTimeout(700); if (await shows(page, '#th-back')) { await page.$eval('#th-back', b => b.scrollIntoView()); await page.tap('#th-back'); } await page.waitForTimeout(450); assert.equal(await shows(page, '#sheet'), false, 'a moment later taps count again'); assert.deepEqual(trouble, []); await close();
    })),
    run('while it is on its way nothing can be changed, and afterwards it can', t, async () => {
      const { page, close } = await visit(all); let go; const got = []; await answers(page, async l => { got.push(l); await new Promise(r => { go = r; }); return got.length > 1 ? 200 : 500; });
      await toForm(page); await type(page); await page.waitForFunction(() => performance.now() > 5100); await page.click('#send'); await page.waitForFunction(() => /Sending/.test(document.querySelector('#send').textContent)); const state = () => page.evaluate(() => [document.querySelector('#f-name').readOnly, document.querySelector('#f-phone').readOnly, document.querySelector('#close').getAttribute('aria-disabled')]);
      assert.deepEqual(await state(), [true, true, 'true']); await page.click('#times button:nth-child(1)', { force: true }); assert.equal(await page.getAttribute('#times button:nth-child(1)', 'aria-pressed'), 'false');
      for (let i = 0; i < 60 && !go; i++) await page.waitForTimeout(100); go(); await page.waitForFunction(() => /couldn't confirm/.test(document.querySelector('#e-form').textContent)); assert.deepEqual(await state(), [false, false, null]);
      // closed, opened again and sent at once: a second try, and no robot
      await page.click('#close'); await page.waitForTimeout(400); await page.click('#claim2'); await page.fill('#f-phone', '(410) 555-0124'); go = null; await page.click('#send'); for (let i = 0; i < 60 && !go; i++) await page.waitForTimeout(50); go(); await thanked(page);
      assert.deepEqual(got.map(l => [l.phone, l.suspect]), [['4105550123', []], ['4105550124', []]]); assert.equal(got[0].visit, got[1].visit); await close();
    })
  ]);
});

test('large letters', { concurrency: 4 }, async t => {
  await Promise.all([['small', {}], ['small', price], ['usual', {}], ['usual', price]].map(([phone, price]) => run(`the way out stays on the screen: ${phone}, ${price.yours ? 'price' : 'words'}`, t, async () => {
    const { page, close } = await visit({ ...all, phone, settings: { ...LIVE, price } }); await toForm(page);
    const out = () => page.evaluate(() => { const q = s => document.querySelector(s).getBoundingClientRect(), x = q('#close'), tag = q('#f-offer'), words = document.querySelector('#f-offer strong'), r = document.createRange(); r.selectNodeContents(words.querySelector('[aria-hidden]') || words); const w = r.getBoundingClientRect(); return [x.right <= innerWidth && x.width >= 43.5, tag.right <= x.left, w.left >= tag.left && w.right <= tag.right && w.bottom <= tag.bottom].join(); });
    for (const size of [100, 120, 130, 150]) { await larger(page, size); await page.waitForTimeout(120); assert.equal(await out(), 'true,true,true', `${size}% on the form`); }
    await type(page); await page.click('#send'); await thanked(page); assert.equal(await out(), 'true,true,true', 'on the thank-you screen'); await page.waitForTimeout(700); await page.click('#th-back'); await close();
  })));
});

test('the price keeps its conditions', { concurrency: 2 }, async t => {
  await Promise.all([
    run('on the form, in the request and for a screen reader', t, async () => {
      const { page, sent, close } = await visit({ ...all, settings: { ...LIVE, price } }), note = plain(copy.price.note); await toForm(page);
      assert.ok((await text(page, '#f-terms')).startsWith(`${note} ${LIVE.offerTerms} Offer ends`)); for (const tag of ['#f-offer', '#offer']) assert.equal(await page.locator(`${tag} .sr`).textContent(), 'Regular price $2,800. Gift price $1,400 a window, or $15.90 a month.');
      await type(page); await page.click('#send'); await thanked(page); assert.ok(sent[0].offerTerms.startsWith(`${note} ${LIVE.offerTerms} 15 years`)); assert.match(sent[0].offerTerms, /15 years at 10\.99% APR.*180 payments.*\$63\.61 a month\.$/); assert.match(sent[0].offer, /or \$15\.90 a month\. Offer ends/); assert.ok(sent[0].brief.some(b => b.startsWith('Offer: Regular price $2,800.') && b.includes(note))); await close();
    }),
    run('without a price only the terms', t, async () => { const { page, close } = await visit(all); await toForm(page); assert.match(await text(page, '#f-terms'), /^Terms for the test\. Offer ends/); await close(); })
  ]);
});

test('the last day passes while the page is open', { concurrency: 3 }, async t => {
  const later = async options => { const v = await visit({ ...all, settings: { ...all.settings, price }, ...options }); await v.page.addInitScript(() => { const now = Date.now.bind(Date); Date.now = () => now() + +(sessionStorage.getItem('later') || 0); }); await v.page.reload(); return v; };
  const pass = (page, back) => page.evaluate(back => { sessionStorage.setItem('later', 90 * 365 * 864e5); if (back) document.dispatchEvent(new Event('visibilitychange')); }, back), ended = page => page.waitForFunction(() => /This offer has ended/.test((document.querySelector('#say') || {}).textContent || ''), null, { timeout: 15000 });
  await Promise.all([
    run('coming back to the window: it says so', t, async () => { const { page, trouble, close } = await later(); await openBox(page); await answer(page, 'drafts'); await pass(page, true); await ended(page); assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /\$\d|Half price/); assert.deepEqual(trouble, []); await close(); }),
    run('coming back to a form with something in it: that stays, and the offer goes', t, async () => {
      const { page, sent, close } = await later(); await toForm(page); await type(page); await pass(page, true); await page.waitForTimeout(500);
      assert.equal(await page.inputValue('#f-name'), 'Test Person'); assert.equal(await text(page, '#sheet .strip'), 'This offer has ended. You can still request a free estimate.'); assert.equal(await shows(page, '#f-terms'), false);
      await page.click('#send'); await thanked(page); assert.deepEqual([sent[0].offer, sent[0].offerTerms], ['None. The offer had ended.', '']);
      await page.waitForTimeout(700); await page.click('#th-back'); await page.waitForFunction(() => document.documentElement.classList.contains('ended') && /We have your request/.test(document.querySelector('#say').textContent), null, { timeout: 15000 }); await close();
    }),
    run('opening the form late: it says so', t, async () => { const { page, close } = await later(); await openBox(page); await pass(page); await page.click('#shortcut'); await page.waitForTimeout(400); assert.equal(await shows(page, '#f-ended'), true); assert.equal(await shows(page, '#f-offer'), false); await page.click('#close'); await ended(page); await close(); })
  ]);
});

test('and besides', { concurrency: 4 }, async t => {
  await Promise.all([
    ...['small', 'usual', 'sideways', 'laptop'].map(phone => run(`after the last day a second request is possible: ${phone}`, t, async () => {
      const { page, sent, trouble, close } = await visit({ ...all, phone, settings: { ...all.settings, offerExpires: '2026-01-31' } }); await page.waitForSelector('#claim2:visible', { timeout: 15000 }); await page.click('#claim2'); await page.waitForTimeout(1600); await type(page); await page.click('#send'); await thanked(page); await page.waitForTimeout(700); await page.click('#th-back'); await page.waitForTimeout(500);
      const at = await page.locator('#shortcut').boundingBox(), high = page.viewportSize().height; assert.ok(at && at.y + at.height <= high && at.height >= 43.5, JSON.stringify(at)); await page.click('#shortcut'); await page.waitForTimeout(400); assert.equal(await shows(page, '#form'), true); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '(410) 555-0199'); await page.waitForTimeout(1300); await page.click('#send'); await thanked(page);
      assert.deepEqual(sent.map(l => l.phone), ['4105550123', '4105550199']); assert.deepEqual(trouble, []); await close();
    })),
    run('a preview counts nothing', t, async () => { const { page, close } = await visit({ calm: true, settings: { eventsEndpoint: 'https://leads.example/steps' } }); const out = []; page.on('request', r => { if (/leads\.example/.test(r.url())) out.push(r.url()); }); await page.reload(); await toForm(page); assert.deepEqual(out, []); await close(); }),
    run('a promise that was not on the screen is not in the request', t, async () => {
      const { page, sent, close } = await visit({ calm: true, settings: LIVE }); await openBox(page); await earn(page, 'glass'); await page.click('#shortcut'); await page.waitForTimeout(1600); await type(page); await page.click('#send'); await thanked(page);
      assert.deepEqual([sent[0].featuresTried, sent[0].promisesSeen], [['glass'], []]); assert.doesNotMatch(JSON.stringify(sent[0]), /to be confirmed/i); await close();
    })
  ]);
});
