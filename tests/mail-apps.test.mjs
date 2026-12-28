// The page as it opens from an email: in the small browser inside a mail app, or on a computer. A real mail app cannot run
// here, so this takes away what those browsers are known to lack: storage, sound, vibration, step counts, half the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, say, keys, inHand, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, run = (name, t, body) => t.test(name, body), all = { words: 'approved', settings: LIVE, calm: true, link: '?c=TEST&ch=email&d=drop1' };
const bare = () => {      // no storage at all: even looking at it is an error, as with cookies turned off
  for (const store of ['localStorage', 'sessionStorage']) Object.defineProperty(window, store, { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });
  for (const name of ['vibrate', 'sendBeacon', 'share', 'audioSession', 'deviceMemory']) try { Object.defineProperty(Navigator.prototype, name, { value: undefined, configurable: true }); } catch { /* not there anyway */ }
  delete window.AudioContext; delete window.webkitAudioContext;
};
const toEnd = async (page, id) => { await openBox(page); await answer(page, id); for (const k of copy.answers[id].keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 6000 }); };
const onScreen = (page, list) => page.evaluate(list => list.filter(s => { const e = document.querySelector(s); if (!e) return true; const r = e.getBoundingClientRect(); return r.top < -.5 || r.left < -.5 || r.bottom > innerHeight + .5 || r.right > innerWidth + .5; }), list);

test('from the email to the request', { concurrency: 4 }, async t => {
  await Promise.all([
    run('a mail app without storage, sound or vibration', t, async () => {
      const { page, sent, trouble, close } = await visit({ ...all, phone: 'mail', before: bare }); assert.deepEqual(await onScreen(page, ['#open', 'h1', '#offer']), []);
      await toEnd(page, 'fogged'); assert.deepEqual(await onScreen(page, ['#claim']), []); await page.click('#claim'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 15000 });
      assert.equal(sent.length, 1); assert.deepEqual([sent[0].channel, sent[0].code, sent[0].drop, sent[0].concern], ['email', 'TEST', 'drop1', 'fogged']); assert.deepEqual(trouble, []); await close();
    }),
    run('the bars of the mail app come and go: nothing ends up off the screen', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'mail' }); await openBox(page); await answer(page, 'looks');
      for (const height of [700, 560, 612]) { await page.setViewportSize({ width: 390, height }); await page.waitForTimeout(450); assert.deepEqual(await onScreen(page, ['#shortcut', '.tile', '.dabs label:last-of-type']), [], `${height}`); } await close();
    }),
    run('the keyboard takes half of it: the field and the button can be reached', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'mail' }); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(500); await page.focus('#f-phone'); await page.setViewportSize({ width: 390, height: 320 }); await page.waitForTimeout(500);
      assert.deepEqual(await onScreen(page, ['#f-phone']), []); await page.locator('#send').scrollIntoViewIfNeeded(); assert.deepEqual(await onScreen(page, ['#send']), []); await close();
    }),
    run('Back from the form returns to the window, and does not leave for the email', t, async () => {
      const { page, close } = await visit({ ...all, phone: 'mail' }); await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(400); await page.goBack(); await page.waitForTimeout(400); assert.match(page.url(), /ch=email/); assert.equal(await shows(page, '#sheet'), false); await close();
    }),
    ...['laptop', 'wide'].map(phone => run(`on a computer: ${phone}`, t, async () => {
      const { page, sent, trouble, close } = await visit({ ...all, phone }); assert.deepEqual(await onScreen(page, ['#open']), []); await toEnd(page, 'drafts'); assert.deepEqual(await onScreen(page, ['#claim', '#card']), []); await page.click('#claim'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.keyboard.press('Enter'); await page.waitForSelector('#thanks:visible', { timeout: 15000 });
      assert.equal(sent.length, 1); assert.deepEqual(trouble, []); await close();
    }))
  ]);
});

test('the picture version tells the same story', { concurrency: 3 }, async t => {
  const got = page => page.evaluate(() => performance.getEntriesByType('resource').map(r => /still\/(.*)\.webp/.exec(r.name)?.[1]).filter(Boolean));
  await Promise.all([
    ...Object.keys(copy.answers).filter(id => id !== 'looking').map(id => run(`${id}: their trouble shows until it is put right`, t, async () => {
      const { page, trouble, close } = await visit({ ...all, link: '?plain=1' }); await openBox(page); await answer(page, id); const first = copy.answers[id].keys[0].move; assert.equal(await inHand(page), first);
      await page.waitForFunction(see => [...document.querySelectorAll('#labels *')].some(e => e.textContent.trim() === see && e.offsetParent !== null && getComputedStyle(e).opacity > .5), copy.answers[id].see.replace('TO BE CONFIRMED: ', ''), { timeout: 6000 });
      assert.ok((await got(page)).some(n => n.startsWith(first === 'color' ? 'looks-color' : `${id}-${first}`))); await earn(page, first); await page.waitForTimeout(500); assert.equal(await page.evaluate(see => [...document.querySelectorAll('#labels *')].some(e => e.textContent.trim() === see && getComputedStyle(e).opacity > .5 && e.offsetParent !== null), copy.answers[id].see.replace('TO BE CONFIRMED: ', '')), false); assert.equal(await keys(page), 1); assert.match(await say(page), /^Key 1 of 3/); assert.deepEqual(trouble, []); await close();
    })),
    run('it never asks for the live window', t, async () => { const { page, close } = await visit({ ...all, link: '?plain=1' }); await openBox(page); await answer(page, 'drafts'); assert.deepEqual(await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /three\.js|\.glb|stage\/index/.test(n))), []); await close(); })
  ]);
});
