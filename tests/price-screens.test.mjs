// The price tag and the card with the price, on every size of screen: nothing is covered and nothing has to be scrolled to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, load, finish, LIVE, PHONES } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, all = { words: 'approved', calm: true }, settings = { ...LIVE, price: { regular: '2800', yours: '1400' } };
const ready = page => page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 5000 });
const run = (name, t, body) => t.test(name, body);

test('there is room for it', { concurrency: 3 }, async t => {
  await Promise.all(['small', 'short', 'usual', 'sideways', 'tablet', 'laptop'].map(phone => run(phone, t, async () => {
    const { page, close } = await visit({ ...all, phone, settings: { ...settings, offerTerms: 'Minimum of four windows. New customers only. Cannot be combined with other discounts.' } }); await openBox(page); await answer(page, 'noise');
    // nothing to hold, read or press is behind the tag
    const behind = () => page.evaluate(() => {
      const tag = document.querySelector('#price').getBoundingClientRect(), over = r => r.width > 0 && r.left < tag.right && r.right > tag.left && r.top < tag.bottom && r.bottom > tag.top, on = (x, y) => x > tag.left && x < tag.right && y > tag.top && y < tag.bottom, out = [];
      if (document.querySelector('#hands').classList.contains('on')) {
        if (over(document.querySelector('#hands .grip').getBoundingClientRect())) out.push('handle');
        const way = document.querySelector('#hands .way'), long = way.getTotalLength(); for (let i = 0; i <= 40; i++) { const p = way.getPointAtLength(long * i / 40); if (on(p.x, p.y)) { out.push('track'); break; } }
      }
      for (const s of ['#pill', '#top .plate', '#dock', '#rail']) { const e = document.querySelector(s); if (e.offsetParent && over(e.getBoundingClientRect())) out.push(s); }
      for (const e of document.querySelectorAll('#labels .flag.on')) if (over(e.getBoundingClientRect())) out.push(e.textContent);
      if (tag.left < 0 || tag.right > innerWidth) out.push('the edge of the screen'); return out;
    });
    for (const f of ['open', 'tilt', 'glass', 'lock', 'seal', 'grid']) for (const to of [0, 50]) {
      if (!to) await page.click(`[data-f="${f}"]`); else await page.$eval('#amount', (bar, to) => { bar.value = to; bar.dispatchEvent(new Event('input', { bubbles: true })); }, to);
      await page.waitForTimeout(350); assert.deepEqual(await behind(), [], `${f} at ${to}`);
    }
    for (const k of copy.answers.noise.keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await ready(page);
    const [top, bottom, wide, high] = await page.evaluate(() => [document.querySelector('.r-big').getBoundingClientRect().top, document.querySelector('#claim').getBoundingClientRect().bottom, document.querySelector('#card').scrollWidth - document.querySelector('#card').clientWidth, innerHeight]);
    assert.ok(top >= 0 && bottom <= high && wide <= 0, `the button ends at ${bottom} of ${high}, ${wide} too wide`); await close();
  })));
});

// with the real price and its terms, as a customer gets it
PHONES.big = { viewport: { width: 443, height: 771 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
test('both ways on from the card show without scrolling, and the last cards keep their pictures in their frames', { concurrency: 3 }, async t => {
  await Promise.all(['big', 'usual', 'short', 'mail', 'android', 'sideways', 'tablet', 'laptop'].map(phone => run(phone, t, async () => {
    const { page, trouble, close } = await visit({ words: 'approved', calm: true, phone, settings: { leadEndpoint: LIVE.leadEndpoint } }); await openBox(page); await answer(page, 'drafts');
    for (const k of copy.answers.drafts.keys) await earn(page, k.move); await page.waitForSelector('#reward:visible', { timeout: 9000 }); await ready(page);
    const at = await page.evaluate(() => { const b = id => document.querySelector(id).getBoundingClientRect(), claim = b('#claim'), later = b('#later'); return { apart: later.top - claim.bottom, ends: later.bottom, high: innerHeight, first: b('#card').top, next: document.querySelector('#claim').nextElementSibling.id }; });
    assert.ok(at.ends <= at.high && at.first >= 0, `the way back to the window ends at ${at.ends} of ${at.high}`); assert.ok(at.apart >= 6, 'and is not tapped by mistake'); assert.equal(at.next, 'later');
    await page.click('#claim'); await page.waitForSelector('#f-name:visible'); await page.waitForTimeout(700); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.waitForTimeout(700); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 15000 });
    const out = await page.$$eval('#th-more button', all => all.map(b => { const box = b.getBoundingClientRect(), frame = b.querySelector('.pic').getBoundingClientRect(), picture = b.querySelector('.pic img,.pic svg').getBoundingClientRect(), words = document.createRange(); words.selectNodeContents(b.querySelector('span')); const w = words.getBoundingClientRect(); return [picture.bottom - frame.bottom, picture.right - frame.right, picture.bottom - w.top, frame.top - box.top, w.bottom - box.bottom].map(Math.round); }));
    assert.equal(out.length, 3); for (const [low, right, over, gap, cut] of out) assert.ok(low <= 0 && right <= 0 && over < 0 && gap <= 0 && cut <= 0, out.join(' | ')); assert.deepEqual(trouble, []); await close();
  })));
});
