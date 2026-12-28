// Stage 4: what the link says, what is counted, versions, test requests and a gift code typed by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { visit, openBox, answer, earn, keys, shows, read, finish, LIVE } from './site.mjs';
test.after(finish);
const run = (name, t, fn) => t.test(name, fn);
const COUNTED = { ...LIVE, eventsEndpoint: 'https://leads.example/steps' }, approved = { words: 'approved', calm: true };
const doc = fs.readFileSync(new URL('../docs/measurement.md', import.meta.url), 'utf8');
const listed = read('js/events.js').match(/STEPS = \[([^\]]+)\]/)[1].match(/[a-z_0-9]+(?=')/g);
// everything counted so far, in order
const counts = v => v.sent.filter(s => s.step);
const until = async (v, name) => { for (let i = 0; i < 100 && !counts(v).some(c => c.step === name); i++) await v.page.waitForTimeout(50); const c = counts(v).find(c => c.step === name); assert.ok(c, `${name} is counted`); return c; };

test('docs/measurement.md lists every step and every field, and the page counts nothing else', () => {
  for (const s of listed) assert.match(doc, new RegExp('\\| [^\\n]*`' + s + '`[^\\n]*\\|'), s);
  const used = ['main', 'form', 'more', 'install', 'rick'].flatMap(f => [...read(`js/${f}.js`).matchAll(/step\('([a-z_0-9]+)'\)/g)].map(m => m[1])); for (const s of used) assert.ok(listed.includes(s), s);
  for (const s of listed) if (!/^(key|promise)\d$|^share_tapped$|_opened$|^rick_/.test(s)) assert.ok(used.includes(s), `${s} is really counted`);
});

test('a whole visit is counted, step by step', { concurrency: 3 }, async t => {
  await Promise.all([
    run('from the card to the thank-you', t, async () => {
      const v = await visit({ ...approved, settings: COUNTED, link: '?c=K7M2QX&d=spring1&usps_mid=123&usps_sn=456' }), { page, trouble, close } = v;
      await openBox(page); await answer(page, 'noise'); await earn(page); for (const n of [2, 3]) { await page.waitForSelector('.tile.next'); await page.click('.tile.next'); await earn(page); }
      await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 20000 }); await page.click('#claim'); await page.waitForSelector('#send:visible'); await page.click('#send'); await until(v, 'form_error');
      await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.waitForTimeout(1500); await page.click('#send'); await until(v, 'form_sent');
      const all = counts(v), names = all.map(c => c.step);
      assert.deepEqual(names.filter(n => /^(arrived|opened|question|key|unlocked|form)/.test(n)), ['arrived', 'opened', 'question_shown', 'question_answered', 'key1', 'key2', 'key3', 'unlocked', 'form_opened', 'form_error', 'form_sent']);
      for (const s of ['promise1', 'promise2', 'promise3', 'proof_seen']) assert.ok(names.includes(s), s); assert.equal(new Set(names).size, names.length, 'each one once');
      const example = JSON.parse(/```json\n([\s\S]*?)```/.exec(doc)[1]);
      for (const c of all) { assert.deepEqual(Object.keys(c), Object.keys(example)); assert.deepEqual([c.code, c.channel, c.drop, c.variant, c.plain, c.visit], ['K7M2QX', 'mail', 'spring1', 'a', false, all[0].visit]); assert.doesNotMatch(JSON.stringify({ ...c, time: '', visit: '' }), /Test Person|4105550123|usps|123&|456/); }
      assert.equal(all.find(c => c.step === 'question_shown').concern, ''); for (const c of all.slice(names.indexOf('question_answered'))) assert.equal(c.concern, 'noise', c.step);
      const lead = v.sent.find(s => s.name); assert.equal(lead.visit, all[0].visit); assert.equal(lead.test, false); assert.deepEqual(trouble, []); await close();
    }),
    run('no counting in preview, or without an address', t, async () => {
      for (const settings of [{ eventsEndpoint: COUNTED.eventsEndpoint }, LIVE]) { const v = await visit({ ...approved, settings }); await openBox(v.page); await v.page.waitForTimeout(300); assert.equal(v.sent.length, 0); await v.close(); }
    }),
    run('a request that got no answer', t, async () => {
      const v = await visit({ ...approved, settings: COUNTED, answer: 500 }), { page } = v; await openBox(page); await page.click('#shortcut'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.waitForTimeout(1500); await page.click('#send');
      await until(v, 'send_failed'); assert.ok(!counts(v).some(c => c.step === 'form_sent')); await v.close();
    })
  ]);
});

test('what the link says', { concurrency: 4 }, async t => {
  const first = async link => { const v = await visit({ ...approved, settings: COUNTED, link }); const c = await until(v, 'arrived'); await v.close(); return [c.code, c.channel, c.drop, c.variant, c.plain]; };
  await Promise.all([
    ['', ['', 'direct', '', 'a', false]], ['?c=K7M2QX', ['K7M2QX', 'mail', '', 'a', false]], ['?c=K7M2QX&ch=email&d=spring1', ['K7M2QX', 'email', 'spring1', 'a', false]], ['?ch=id&d=spring1', ['', 'id', 'spring1', 'a', false]], ['?ch=ref', ['', 'ref', '', 'a', false]],
    ['?c=%3Cb%3EK7%3C/b%3E&ch=nonsense&d=a%20b%22&v=constructor&plain=yes', ['bK7b', 'mail', 'ab', 'a', false]], ['?plain=1', ['', 'direct', '', 'a', true]]
  ].map(([link, want]) => run(link || 'nothing', t, async () => assert.deepEqual(await first(link), want))));
});

test('plain=1 never asks for 3D, and the game works', async () => {
  const v = await visit({ ...approved, depth: true, settings: COUNTED, link: '?plain=1' }), asked = []; v.page.on('request', r => asked.push(r.url()));
  await openBox(v.page); await answer(v.page, 'looks'); await earn(v.page); assert.equal(await keys(v.page), 1); assert.equal(await v.page.evaluate(() => document.documentElement.classList.contains('pictures')), true);
  assert.ok(!asked.some(u => /\.glb|three|stage\/index/.test(u)), asked.filter(u => /glb|three/.test(u)).join()); assert.ok(!counts(v).some(c => c.step === 'no_3d')); assert.deepEqual(v.trouble, []); await v.close();
});

test('named versions, one change at a time', { concurrency: 4 }, async t => {
  const versions = { b: { button: 'See my gift' }, tag: { question: 'Which would you change first?' }, short: { question: false }, start: { headStart: false }, two: { line: 'Another line.', button: 'Another button' }, draft: { button: 'TO BE CONFIRMED: Draft button' }, none: { line: '' } };
  const at = (v, more = {}) => visit({ ...approved, settings: { ...COUNTED, versions }, link: `?v=${v}`, ...more });
  await Promise.all([
    run('the button', t, async () => { const v = await at('B'); assert.equal((await v.page.textContent('#open')).trim(), 'See my gift'); assert.equal((await until(v, 'arrived')).variant, 'b'); assert.match(await v.page.textContent('#line'), /This one's on us/); await v.close(); }),
    run('the question', t, async () => { const v = await at('tag'); await openBox(v.page); assert.equal(await v.page.textContent('#a-title'), 'Which would you change first?'); await v.close(); }),
    run('no question at all', t, async () => { const v = await at('short'); await openBox(v.page); assert.equal(await shows(v.page, '#ask'), false); await earn(v.page); assert.equal(await keys(v.page), 1); assert.ok(!counts(v).some(c => c.step === 'question_shown')); assert.equal(counts(v)[0].variant, 'short'); await v.close(); }),
    run('without the head start', t, async () => { const v = await at('start'); await openBox(v.page); await answer(v.page, 'looking'); assert.equal(await v.page.locator('#rail .first-step').count(), 0); assert.equal(counts(v)[0].variant, 'start'); await v.close(); }),
    run('a draft, an empty one and one that is not there are the normal page', t, async () => { for (const n of ['draft', 'none', 'nobody']) { const v = await at(n); assert.equal((await v.page.textContent('#open')).trim(), 'Open your gift'); assert.equal((await until(v, 'arrived')).variant, 'a'); await v.close(); } }),
    run('preview warns about two changes at once', t, async () => {
      for (const [n, warns] of [['two', true], ['b', false]]) { const v = await visit({ settings: { versions }, link: `?v=${n}` }); assert.equal(/Test one at a time/.test(await v.page.textContent('#banner')), warns); await v.close(); }
    })
  ]);
});

test('?c=TEST goes all the way and says that it is a test', async () => {
  const v = await visit({ ...approved, settings: COUNTED, link: '?c=test' }), { page } = v; assert.equal(await shows(page, '#banner'), false); await openBox(page); await page.click('#shortcut');
  await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.waitForTimeout(1500); await page.click('#send'); await until(v, 'form_sent');
  const lead = v.sent.find(s => s.name); assert.equal(lead.test, true); assert.match(lead.brief[0], /^THIS IS A TEST/); await v.close();
});

test('a gift code typed by hand', { concurrency: 4 }, async t => {
  await Promise.all([
    run('goes along with everything after it', t, async () => {
      const v = await visit({ ...approved, settings: COUNTED }), { page, trouble } = v; await until(v, 'arrived'); const place = () => page.$eval('#open', b => b.getBoundingClientRect().top), before = await place();
      assert.equal(await shows(page, '#have'), true); await page.click('#have'); await page.waitForSelector('#gift-code:visible'); assert.equal(await page.evaluate(() => document.activeElement.id), 'gc-input');
      await page.click('#gift-code .go'); assert.equal(await page.textContent('#gc-error'), 'Please enter the code from your card.'); assert.equal(await page.getAttribute('#gc-input', 'aria-invalid'), 'true');
      await page.fill('#gc-input', ' k7m 2qx '); assert.equal(await page.textContent('#gc-error'), ''); await page.keyboard.press('Enter'); assert.equal(await shows(page, '#gift-code'), false); assert.equal((await page.textContent('#have')).trim(), 'Gift code added'); assert.equal(await place(), before, 'nothing moves');
      const c = await until(v, 'code_added'); assert.deepEqual([c.code, c.channel], ['K7M2QX', 'mail']); await page.$eval('#have', b => b.click()); assert.equal(await shows(page, '#gift-code'), false, 'it is in');
      await openBox(page); assert.equal((await until(v, 'opened')).code, 'K7M2QX'); assert.equal(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes('K7M')), false, 'not kept on the phone'); assert.deepEqual(trouble, []); await v.close();
    }),
    run('not for somebody who scanned the card, and not while its words are drafts', t, async () => {
      for (const o of [{ link: '?c=K7M2QX' }, { copy: { code: {} } }]) { const v = await visit({ ...approved, settings: COUNTED, ...o }); await until(v, 'arrived'); assert.equal(await shows(v.page, '#have'), false); await v.close(); }
    }),
    run('Escape and the cross close it, and the keyboard stays inside', t, async () => {
      const { page, close } = await visit({ phone: 'laptop', ...approved, settings: COUNTED }); await page.waitForSelector('#have:visible'); await page.click('#have');
      const seen = []; for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => !!document.activeElement.closest('#gift-code'))); } assert.ok(seen.every(Boolean));
      await page.keyboard.press('Escape'); assert.equal(await shows(page, '#gift-code'), false); assert.equal(await page.evaluate(() => document.activeElement.id), 'have'); await page.click('#have'); await page.click('#gift-code .shut'); assert.equal(await shows(page, '#gift-code'), false); await close();
    }),
    ...['small', 'usual', 'sideways'].map(phone => run('fits: ' + phone, t, async () => {
      const { page, close } = await visit({ phone, ...approved, settings: COUNTED }); await page.waitForSelector('#have:visible');
      const fit = await page.evaluate(() => { const [h, o, t] = ['#have', '#open', '#gift h1'].map(s => document.querySelector(s).getBoundingClientRect()); return { tall: h.height, apart: h.top - o.bottom, low: innerHeight - h.bottom, high: t.top - document.querySelector('.plate').getBoundingClientRect().bottom }; });
      assert.ok(fit.tall >= 44 && fit.apart >= 4 && fit.low >= 0 && (phone === 'sideways' || fit.high >= 0), JSON.stringify(fit)); await close();
    }))
  ]);
});
