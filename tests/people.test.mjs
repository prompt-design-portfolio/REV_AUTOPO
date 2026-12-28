// The button "Meet us", its three cards and Rick, where taps come quickly or at the wrong moment, and the panel's width on a computer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, slide, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = v => JSON.parse(JSON.stringify(v).replaceAll('TO BE CONFIRMED: ', ''));
const all = { words: 'approved', settings: LIVE, calm: true }, focus = page => page.evaluate(() => document.activeElement.id || document.activeElement.dataset.rick !== undefined && 'rick card' || document.activeElement.tagName);
const run = (name, t, body) => t.test(name, body);
const game = async options => { const v = await visit({ ...all, ...options }); await openBox(v.page); await answer(v.page, 'drafts'); return v; };
const talking = page => page.waitForFunction(() => { const v = document.querySelector('#rick video'); return v && !v.paused && v.currentTime > .2; }, null, { timeout: 15000 });
const twice = async (page, x, y) => { await page.touchscreen.tap(x, y); await page.waitForTimeout(160); await page.touchscreen.tap(x, y); await page.waitForTimeout(400); };

test('Meet us and Rick', { concurrency: 4 }, async t => {
  await Promise.all([
    ...['tablet', 'laptop'].map(phone => run(`the button at the top stops him, and the focus goes back to his card: ${phone}`, t, async () => {
      const { page, trouble, close } = await game({ phone }); await page.click('.cards [data-rick]'); await talking(page);
      assert.equal(await page.locator('#pill span').textContent(), 'Back to the window'); assert.equal(await page.getAttribute('#pill', 'aria-pressed'), null, 'it does something, it is no switch');
      await page.focus('#pill'); await page.keyboard.press('Enter'); await page.waitForTimeout(500); assert.equal(await shows(page, '#talk'), false); assert.equal(await focus(page), 'rick card'); assert.deepEqual(trouble, []); await close();
    })),
    run('without its own words the button still says that it leads back', t, async () => {
      const { page, close } = await game({ copy: { people: { ...plain(copy.people), back: '' } } }); await page.click('#pill'); await page.click('.cards [data-rick]'); await talking(page); assert.equal(await page.locator('#pill span').textContent(), 'Keep exploring the window'); await close();
    }),
    run('it does not cover the third promise', t, async () => {
      const { page, close } = await game({ phone: 'short', calm: false }); const [a, b, c] = copy.answers.drafts.keys; await earn(page, a.move); await earn(page, b.move); await page.click(`[data-f="${c.move}"]`).catch(() => {}); await page.waitForTimeout(150);
      await slide(page); await page.waitForTimeout(150); await page.locator('#pill').dispatchEvent('click'); await page.waitForFunction(() => /Key 3 of 3/.test(document.querySelector('#say').textContent), null, { timeout: 6000 });
      assert.equal(await page.$eval('#dock', d => d.classList.contains('meeting')), false); assert.match(await page.locator('#say').innerText(), /Key 3 of 3/); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await close();
    }),
    run('two quick taps on it open it once', t, async () => {
      const { page, close } = await game({ phone: 'short' }); const b = await page.locator('#pill').boundingBox(); await twice(page, b.x + b.width / 2, b.y + b.height / 2);
      assert.equal(await page.getAttribute('#pill', 'aria-expanded'), 'true'); await page.waitForTimeout(300); await page.click('#pill'); assert.equal(await page.getAttribute('#pill', 'aria-expanded'), 'false', 'a later tap closes it'); await close();
    }),
    run('two quick taps on his card do not pause him', t, async () => {
      const { page, close } = await game({ phone: 'short' }); await page.click('#pill'); await page.waitForTimeout(600); const b = await page.locator('.cards [data-rick]').boundingBox(); await twice(page, b.x + 14, b.y + b.height - 10); await talking(page); await close();
    }),
    ...['small', 'short'].map(phone => run(`the film's own controls are on the screen: ${phone}`, t, async () => {
      const { page, close } = await game({ phone }); await page.click('#pill'); await page.click('.cards [data-more=install]'); await page.waitForSelector('#more.film:visible'); await page.waitForTimeout(500);
      const [row, foot] = await page.evaluate(() => [document.querySelector('#more .row').getBoundingClientRect().bottom, document.querySelector('#more .foot').getBoundingClientRect().top]); assert.ok(row <= foot + 1, `the controls end at ${row}, the button's bar begins at ${foot}`); await close();
    }))
  ]);
});

test('the panel keeps to its width, whatever the proof says', { concurrency: 3 }, async t => {
  const base = plain(copy.proof), cases = { 'as it is': {}, 'with a review site': { site: 'Google' }, 'with an average': { rating: '4.8', site: 'Consumer Affairs' }, 'with a long fact': { points: ['A much longer fact than anybody should ever write beside a button'] } };
  await Promise.all(Object.entries(cases).flatMap(([name, more]) => ['laptop', 'usual'].map(phone => run(`${name}: ${phone}`, t, async () => {
    const { page, close } = await visit({ ...all, phone, copy: { proof: { ...base, ...more } } }); await page.waitForFunction(() => window.giftEarly.ready);
    // the panel as it is after the unlock, without playing the game
    await openBox(page); const out = await page.evaluate(() => {
      const dock = document.querySelector('#dock'); dock.dataset.phase = 'explore'; const p = getComputedStyle(dock), box = dock.getBoundingClientRect(), left = box.left + parseFloat(p.paddingLeft), right = box.right - parseFloat(p.paddingRight);
      return [...dock.children].filter(e => e.offsetParent && !e.matches('.surface,.sr')).map(e => [e.id || e.className, e.getBoundingClientRect()]).filter(([, r]) => r.left < left - 1 || r.right > right + 1).map(([n, r]) => `${n} ${r.left}-${r.right} of ${left}-${right}`);
    }); assert.deepEqual(out, []); await close();
  }))));
});
