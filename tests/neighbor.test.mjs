// "Send this gift to a neighbor": where it shows, what goes out, and that nothing in it points back to the sender.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, load, shows, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, ''), words = Object.fromEntries(Object.entries(copy.neighbor).map(([k, v]) => [k, plain(v)])), run = (name, t, body) => t.test(name, body);
const LINK = '?c=ABC123&d=drop1&ch=mail', all = { words: 'approved', calm: true, settings: LIVE, link: LINK };
const sharing = () => { window.went = []; Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async d => { window.went.push(d); if (window.refuse) throw new DOMException('no', window.refuse); } }); };
const none = () => { Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: undefined }); window.put = []; Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, value: { writeText: async t => { window.put.push(t); } } }); };
const locked = () => { for (const k of ['share', 'clipboard']) Object.defineProperty(Navigator.prototype, k, { configurable: true, value: undefined }); };
const request = async page => { await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 15000 }); await page.waitForTimeout(700); };
const toThanks = async page => { await openBox(page); await page.click('#shortcut'); await request(page); };
const unlockedCard = async page => { await openBox(page); await answer(page, 'drafts'); for (const m of ['seal', 'lock', 'color']) await earn(page, m); await page.waitForSelector('#reward:visible', { timeout: 14000 }); await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 6000 }); };
const unlocked = async page => { await unlockedCard(page); await page.click('#later'); await page.waitForSelector('#pass .link:visible'); };

test('sending the gift on', { concurrency: 4 }, async t => {
  await Promise.all([
    run('after the request: the phone\'s own way to send, with a clean link', t, async () => {
      const { page, trouble, close } = await visit({ ...all, before: sharing }); await toThanks(page); assert.ok(await shows(page, '#th-pass')); const said = await page.innerText('#th-pass'); for (const k of ['title', 'text', 'button', 'note']) assert.ok(said.replace(/\s+/g, ' ').includes(words[k]), k);
      await page.click('.pass-on'); const [d] = await page.evaluate(() => went); assert.equal(d.text, words.message); assert.equal(d.title, words.subject); const to = new URL(d.url); assert.deepEqual([...to.searchParams], [['ch', 'ref'], ['d', 'drop1']], 'no code, nothing they typed'); assert.doesNotMatch(d.url + d.text, /ABC123|Test|4105550123|drafts/); assert.deepEqual(trouble, []); await close();
    }),
    run('they change their mind: nothing happens, and it can be tapped again', t, async () => {
      const { page, trouble, close } = await visit({ ...all, before: sharing }); await toThanks(page); await page.evaluate(() => (window.refuse = 'AbortError')); await page.click('.pass-on'); await page.waitForTimeout(150); assert.equal(await shows(page, '#th-pass .pass-say'), false); await page.click('.pass-on'); assert.equal(await page.evaluate(() => went.length), 2); assert.deepEqual(trouble, []); await close();
    }),
    run('without a way to send: copied, and it says so', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'laptop', before: none }); await toThanks(page); await page.click('.pass-on'); await page.waitForSelector('#th-pass .pass-say:visible'); assert.equal(await page.innerText('#th-pass .pass-say'), words.copied); const [text] = await page.evaluate(() => put); assert.ok(text.startsWith(words.message + ' http')); assert.match(text, /\?ch=ref&d=drop1$/); await close();
    }),
    run('not even that: the link itself, ready to be copied by hand', t, async () => {
      const { page, trouble, close } = await visit({ ...all, phone: 'mail', before: locked }); await toThanks(page); await page.click('.pass-on'); await page.waitForSelector('.by-hand:visible'); assert.match(await page.inputValue('.by-hand'), /\?ch=ref&d=drop1$/); assert.equal(await page.evaluate(() => { const b = document.querySelector('.by-hand'); return b.selectionEnd - b.selectionStart === b.value.length; }), true); assert.deepEqual(trouble, []); await close();
    }),
    run('under the window once it is unlocked, and not before', t, async () => {
      const { page, close } = await visit({ ...all, before: sharing }); await openBox(page); await answer(page, 'drafts'); assert.equal(await shows(page, '#pass'), false); assert.ok(await shows(page, '#pill'), 'Meet us stays where it was'); await close();
      const v = await visit({ ...all, before: sharing }); await unlocked(v.page); const r = await v.page.locator('#pass .link').boundingBox(); assert.ok(r.height >= 44 && r.y + r.height <= 844, JSON.stringify(r)); await v.page.click('#pass .link'); assert.equal(await v.page.evaluate(() => went.length), 1); await v.close();
    }),
    run('low screens keep the room for the window', t, async () => {
      for (const phone of ['small', 'mail', 'sideways']) { const { page, close } = await visit({ ...all, phone, before: sharing }); await openBox(page); await answer(page, 'drafts'); for (const m of ['seal', 'lock', 'color']) await earn(page, m); await page.waitForSelector('#reward:visible', { timeout: 14000 }); await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 6000 }); await page.click('#later'); await page.waitForSelector('#claim2:visible'); await page.waitForTimeout(600);
        assert.equal(await shows(page, '#pass'), false, phone); const d = await page.locator('#dock').boundingBox(); assert.ok(d.y >= 0 && d.y + d.height <= page.viewportSize().height + 1, `${phone}: ${JSON.stringify(d)}`); await close(); }
    }),
    run('a double tap opens the list once, and says nothing wrong', t, async () => {
      const { page, trouble, close } = await visit({ ...all, before: () => { window.went = 0; let open = false; Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async () => { if (open) throw new DOMException('busy', 'InvalidStateError'); went++; open = true; await new Promise(r => setTimeout(r, 400)); open = false; } }); } });
      await toThanks(page); await page.dblclick('.pass-on'); await page.waitForTimeout(700); assert.equal(await page.evaluate(() => went), 1); assert.equal(await shows(page, '#th-pass .pass-say'), false); assert.deepEqual(trouble, []); await close();
    }),
    run('a double tap on "Keep exploring" sends nothing', t, async () => {
      const { page, close } = await visit({ ...all, before: sharing }); await unlockedCard(page);
      // both taps within the page, so that a busy computer cannot come between them
      const went = await page.evaluate(() => { const r = document.querySelector('#later').getBoundingClientRect(), at = { bubbles: true, cancelable: true, detail: 1, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }; for (const to of ['#later', '#pass .link']) { const el = document.querySelector(to); el.dispatchEvent(new PointerEvent('pointerdown', at)); el.dispatchEvent(new MouseEvent('click', at)); } return window.went.length; });
      assert.equal(went, 0); assert.equal(await shows(page, '#claim2'), true); await close();
    }),
    run('the offer ends while the page is open: nothing is sent on any more', t, async () => {
      const { page, close } = await visit({ ...all, before: `{ const now = Date.now.bind(Date), start = now(); window.jump = 0; Date.now = () => now() + jump; }`, settings: { ...LIVE, offerExpires: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) } });
      await openBox(page); await page.click('#shortcut'); await page.evaluate(() => { window.jump = 5 * 86400000; }); await request(page); assert.equal(await shows(page, '#th-pass'), false); assert.equal(await shows(page, '#pass'), false); await close();
    }),
    run('"Copied" goes away with the next screen', t, async () => {
      const { page, close } = await visit({ ...all, before: none }); await unlocked(page); await page.click('#pass .link'); await page.waitForSelector('#pass .pass-say:visible'); await page.click('#claim2'); await page.waitForTimeout(500); await page.click('#close'); await page.waitForTimeout(600); assert.equal(await shows(page, '#pass .pass-say'), false); await close();
    }),
    run('a test stays a test', t, async () => {
      const { page, close } = await visit({ ...all, link: '?c=TEST', before: sharing }); await toThanks(page); await page.click('.pass-on'); assert.match(await page.evaluate(() => went[0].url), /\?c=TEST&ch=ref$/); await close();
    }),
    run('the neighbor gets the same gift, is not asked for a code, and the caller reads how they came', t, async () => {
      const { page, sent, trouble, close } = await visit({ ...all, link: '?ch=ref&d=drop1' }); await page.waitForTimeout(500); assert.equal(await shows(page, '#have'), false); assert.equal(await shows(page, '#room-code'), false); await toThanks(page); assert.equal(sent[0].channel, 'ref'); assert.equal(sent[0].code, ''); assert.match(sent[0].brief.join(' '), /A neighbor shared it/); assert.deepEqual(trouble, []); await close();
    }),
    run('live, without approved words, there is no button', t, async () => {
      const { page, trouble, close } = await visit({ ...all, words: 'marked' }); await toThanks(page); assert.equal(await shows(page, '#th-pass'), false); assert.equal(await page.locator('.pass-on').count(), 0); assert.deepEqual(trouble, []); await close();
    }),
    run('an offer that has ended is not passed on', t, async () => {
      const { page, close } = await visit({ ...all, settings: { ...LIVE, offerExpires: '2020-01-31' } }); assert.equal(await page.locator('.pass-on').count(), 0); await close();
    }),
    run('it is counted, without a word about who', t, async () => {
      const { page, close } = await visit({ ...all, before: sharing, settings: { ...LIVE, eventsEndpoint: 'https://leads.example/steps' } }); await page.evaluate(() => { window.steps = []; navigator.sendBeacon = (u, b) => { steps.push(JSON.parse(b)); return true; }; }); await toThanks(page); await page.click('.pass-on'); const s = (await page.evaluate(() => steps)).find(x => x.step === 'share_tapped'); assert.ok(s); assert.doesNotMatch(JSON.stringify(s), /Test|4105550123/); await close();
    })
  ]);
});

test('the words promise nothing to the sender', () => { assert.doesNotMatch(Object.values(words).join(' '), /reward|earn|\$|credit|bonus|you.ll get|win\b|free/i); });
