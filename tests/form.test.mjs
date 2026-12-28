// Stage 3: the form, what is sent with a request, and the thank-you screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, slide, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = v => JSON.parse(JSON.stringify(v).replaceAll('TO BE CONFIRMED: ', ''));
const all = { words: 'approved', settings: LIVE, calm: true }, full = { ...LIVE, phone: '(410) 555-0188', callPromise: 'We call within one business hour.', scheduleUrl: 'https://example.com/pick' };
const text = (page, where) => page.locator(where).evaluate(el => el.innerText.trim().replace(/\s+/g, ' '));
const send = async page => { await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '(410) 555-0123'); await page.click('#send'); }, thanked = page => page.waitForSelector('#thanks:visible', { timeout: 9000 });
const run = (name, t, body) => t.test(name, body);

test('what is sent', { concurrency: 4 }, async t => {
  await Promise.all([
    run('everything that happened on the visit, and a brief that ends with the opener', t, async () => {
      const { page, sent, trouble, close } = await visit({ ...all, phone: 'short', settings: full, link: '?c=TEST&d=spring1' }); await openBox(page); await answer(page, 'fogged'); await earn(page, 'glass');
      await page.click('#pill'); await page.click('.cards [data-rick]'); await page.waitForFunction(() => { const v = document.querySelector('#rick video'); return v && v.currentTime > .1; }, null, { timeout: 15000 }); await page.click('#talk .skip'); await page.waitForTimeout(300);
      await page.click('#pill'); await page.click('.cards [data-more=warranty]'); await page.waitForSelector('#more:visible'); await page.click('#more .shut'); await page.waitForTimeout(500);
      await page.click('#shortcut'); await page.waitForTimeout(1600); await page.click('#times button:nth-child(3)'); await send(page); await thanked(page); const [l] = sent; assert.equal(sent.length, 1);
      const { submittedAt, visit: id, secondsOnPage, ...rest } = l; assert.ok(Math.abs(new Date(submittedAt) - Date.now()) < 20000); assert.match(id, /^[\w-]{20,}$/); assert.ok(secondsOnPage >= 5 && secondsOnPage < 60 && Number.isInteger(secondsOnPage));
      const a = copy.answers.fogged, offer = 'Half price per window. Offer ends January 31, 2090.';
      assert.deepEqual({ ...rest, offer: rest.offer.replace(/\s/g, ' '), brief: rest.brief.map(b => b.replace(/\s/g, ' ')) }, {
        name: 'Test Person', phone: '4105550123', bestTime: 'Evening', code: 'TEST', test: true, concern: 'fogged', featuresTried: ['glass'], color: '', promisesSeen: ['peace'], rickPlayed: true, rickFinished: false, installOpened: false, warrantyOpened: true,
        channel: 'mail', variant: 'a', drop: 'spring1', pageVersion: '3.0', consentText: LIVE.consentText, offer, offerTerms: LIVE.offerTerms, honorThrough: '', gridPattern: '', gridStyle: '', callPromise: "We'll call you in the evening.", suspect: [],
        brief: ['THIS IS A TEST. Nobody needs a call.', "Would fix first: fogged or damaged glass. Tried on the window: Glass. Looked at Rick's story and the warranty.", 'Call: evening. From: Postcard, mailing spring1, card TEST. They were told: "We\'ll call you in the evening."', `Offer: ${offer} ${LIVE.offerTerms}`, `Open with: "${plain(a.opener)}"`]
      }); assert.deepEqual(trouble, []); await close();
    }),
    run('straight to the form, without an answer', t, async () => {
      const { page, sent, close } = await visit(all); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(1600); await send(page); await thanked(page);
      assert.equal(sent[0].concern, ''); assert.equal(sent[0].channel, 'direct'); assert.deepEqual([sent[0].featuresTried, sent[0].promisesSeen], [[], []]); assert.equal(sent[0].brief.length, 3); await close();
    }),
    ...[['?ch=email&c=X', 'email'], ['?ch=id&d=spring1', 'id'], ['?ch=ref', 'ref'], ['?ch=nonsense', 'direct'], ['?ch=__proto__&c=X', 'mail']].map(([link, channel]) => run(`${link} came by ${channel}`, t, async () => {
      const { page, close } = await visit({ ...all, link }); await page.waitForFunction(() => window.giftEarly.ready); assert.equal(await page.evaluate(async () => (await import('./js/state.js')).channel), channel); await close();
    })),
    run('a robot is let through, with a note about it, and never before five seconds', t, async () => {
      const { page, sent, close } = await visit(all); await page.waitForFunction(() => window.giftEarly.ready); await page.click('#open'); await page.waitForSelector('#shortcut:visible');
      // as fast as a robot, however busy the computer is
      await page.evaluate(() => { const $ = s => document.querySelector(s); $('#shortcut').click(); $('#f-extra').value = 'spam'; $('#f-name').value = 'Test Person'; $('#f-phone').value = '4105550123'; $('#form').requestSubmit(); }); await thanked(page); const took = await page.evaluate(() => performance.now()); assert.ok(took >= 5000, `sent after ${took} ms, by the page's own clock`); assert.deepEqual(sent[0].suspect, ['hidden field', 'too fast']); await close();
    }),
    run('nobody comes across the hidden field', t, async () => {
      const { page, close } = await visit(all); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(400);
      const seen = await page.$eval('.extra', e => { const r = e.getBoundingClientRect(); return [r.right > 0, e.getAttribute('aria-hidden'), e.querySelector('input').tabIndex, e.querySelector('input').autocomplete]; }); assert.deepEqual(seen, [false, 'true', -1, 'off']);
      const met = []; for (let i = 0; i < 14; i++) { met.push(await page.evaluate(() => document.activeElement.id)); await page.keyboard.press('Tab'); } assert.ok(met.includes('send')); assert.ok(!met.includes('f-extra')); await close();
    })
  ]);
});

test('under the form', { concurrency: 4 }, async t => {
  await Promise.all([
    run('the promise, the number, the other way and what happens next', t, async () => {
      const { page, close } = await visit({ ...all, settings: { ...full, labels: { name: 'First and last name', phone: 'Cell phone', time: 'When should we call?' } } }); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(400);
      assert.deepEqual([await text(page, '#l-name'), await text(page, '#l-phone'), await text(page, '#t-label')], ['First and last name', 'Cell phone', 'When should we call?']); assert.equal(await page.getByLabel('Cell phone').count(), 1);
      assert.equal(await text(page, '#f-promise'), full.callPromise); assert.equal(await page.getAttribute('#f-call a', 'href'), 'tel:4105550188'); assert.deepEqual(await page.$eval('#f-schedule a', a => [a.textContent, a.href, a.target, a.rel]), ['Pick a time instead', full.scheduleUrl, '_blank', 'noopener']);
      assert.deepEqual(await page.$$eval('#f-next li', l => l.map(x => x.textContent)), plain(copy.next.steps)); await close();
    }),
    run('what is empty is not there', t, async () => {
      const { page, close } = await visit({ ...all, settings: { ...LIVE, phone: '', callPromise: '', scheduleUrl: '' }, copy: { next: { title: '', steps: ['A step without a heading'], schedule: 'Pick a time instead' } } }); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(1600);
      for (const s of ['#f-promise', '#f-call', '#f-schedule', '#f-next']) assert.equal(await shows(page, s), false, s); await send(page); await thanked(page); for (const s of ['#th-promise', '#th-call', '#th-next', '#th-more h3']) assert.equal(await shows(page, s), false, s); await close();
    }),
    run('a tap on the number and on the other way is counted once', t, async () => {
      const { page, close } = await visit({ ...all, settings: { ...full, eventsEndpoint: 'https://leads.example/steps' } }); const steps = []; page.on('request', r => { if (r.url().endsWith('/steps')) steps.push(JSON.parse(r.postData()).step); });
      await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(400); for (const s of ['#f-call a', '#f-schedule a']) for (let i = 0; i < 2; i++) await page.$eval(s, a => { a.addEventListener('click', e => e.preventDefault()); a.click(); });
      await page.waitForTimeout(300); assert.deepEqual(steps.filter(s => /tapped/.test(s)), ['call_tapped', 'schedule_tapped']); await close();
    })
  ]);
});

test('the thank-you screen', { concurrency: 4 }, async t => {
  const sent = async options => { const v = await visit({ ...all, settings: full, ...options }); await openBox(v.page); await v.page.click('#shortcut'); await v.page.waitForTimeout(1600); await send(v.page); await thanked(v.page); await v.page.waitForTimeout(700); return v; };
  await Promise.all([
    run('says what happens next, and leads back to the window', t, async () => {
      const { page, trouble, close } = await sent(); const words = await text(page, '#thanks'); assert.equal(await shows(page, '#form'), false); assert.equal(await page.evaluate(() => document.activeElement.id), 'th-title');
      for (const w of ["Thank you. We'll call you to set up your free estimate.", full.callPromise, 'What happens next', ...plain(copy.next.steps), full.phone, 'Meet Rick, our owner', 'Watch an installation', 'Our warranty']) assert.ok(words.includes(w), `${w} | ${words}`);
      await page.click('#th-back'); await page.waitForTimeout(500); assert.equal(await shows(page, '#sheet'), false); assert.match(await text(page, '#say'), /^Thank you/); assert.equal(await page.evaluate(() => document.activeElement.id), 'say');
      assert.equal(await page.evaluate(() => /Test Person|555/.test(JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + [...document.querySelectorAll('input')].map(i => i.value).join())), false, 'nothing typed is left'); assert.deepEqual(trouble, []); await close();
    }),
    run("the phone's Back button goes to the window and not off the page", t, async () => { const { page, close } = await sent(); await page.goBack(); await page.waitForTimeout(500); assert.match(page.url(), /tc-309937929a42/); assert.equal(await shows(page, '#sheet'), false); assert.match(await text(page, '#say'), /^Thank you/); await close(); }),
    run('Rick starts from there', t, async () => { const { page, trouble, close } = await sent(); await page.click('#th-more button:nth-child(1)'); await page.waitForFunction(() => { const v = document.querySelector('#rick video'); return v && !v.paused && v.currentTime > .1; }, null, { timeout: 15000 }); await page.waitForTimeout(400); assert.equal(await shows(page, '#sheet'), false); assert.deepEqual(trouble, []); await close(); }),
    ...[[2, 'Watch'], [3, 'warranty']].map(([n, title]) => run(`page ${n} opens from there, and Back closes only that`, t, async () => {
      const { page, trouble, close } = await sent(); await page.click(`#th-more button:nth-child(${n})`); await page.waitForSelector('#more:visible', { timeout: 8000 }); assert.match(await text(page, '#m-title'), new RegExp(n === 3 ? 'warranty' : '.', 'i')); await page.waitForTimeout(500); assert.equal(await shows(page, '#sheet'), false);
      await page.goBack(); await page.waitForTimeout(500); assert.equal(await shows(page, '#more'), false); assert.match(page.url(), /tc-309937929a42/); assert.match(await text(page, '#say'), /^Thank you/); assert.deepEqual(trouble, []); await close();
    })),
    run('a preview shows it too, and says that nothing was sent', t, async () => {
      const { page, sent: out, close } = await visit({ calm: true }); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(500); await send(page); await thanked(page); assert.equal(await text(page, '#th-title'), 'This is a preview. Nothing was sent.'); assert.equal(out.length, 0); await close();
    }),
    run('a request that did not arrive stays in the form', t, async () => {
      const { page, close } = await visit({ ...all, settings: full, answer: 500 }); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(1600); await send(page); await page.waitForFunction(() => /couldn't confirm/.test(document.querySelector('#e-form').textContent), null, { timeout: 9000 });
      assert.equal(await shows(page, '#thanks'), false); assert.equal(await page.inputValue('#f-name'), 'Test Person'); await close();
    }),
    ...['small', 'usual', 'sideways', 'laptop'].map(phone => run(`nothing is cut: ${phone}`, t, async () => {
      const { page, close } = await sent({ phone }); const bad = await page.evaluate(() => { const box = document.querySelector('#thanks'), r = box.getBoundingClientRect(), out = []; if (box.scrollWidth > box.clientWidth) out.push('too wide');
        for (const b of box.querySelectorAll('button,a')) { const q = b.getBoundingClientRect(); if (q.height < 43.5) out.push(`${b.textContent} is ${q.height} high`); if (q.left < r.left || q.right > r.right) out.push(b.textContent); const s = b.querySelector('span:last-child'), p = b.querySelector('.pic'); if (s && p && s.getBoundingClientRect().top < p.getBoundingClientRect().bottom - 1) out.push(`${b.textContent}: words over the picture`); if (s && s.getBoundingClientRect().bottom > q.bottom + 1) out.push(`${b.textContent}: words cut`); } return out; });
      assert.deepEqual(bad, []); await close();
    }))
  ]);
});
