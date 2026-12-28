// Walks through the page the way a homeowner would. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, load, finish } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, '');
const many = (name, list, run) => test(name, { concurrency: 4 }, async t => { await Promise.all(list.map(([what, ...a]) => t.test(what, () => run(...a)))); });

many('the question fits, and can be tapped', [['small'], ['usual'], ['android'], ['sideways'], ['tablet'], ['laptop']].map(([p]) => [p, p]), async phone => {
  const { page, trouble, close } = await visit({ phone, calm: true });
  await openBox(page); await page.waitForTimeout(500);
  const bad = await page.evaluate(() => {
    const out = [], roof = document.querySelector('#top .plate').getBoundingClientRect().bottom, H = innerHeight, W = innerWidth, buttons = [...document.querySelectorAll('#ask button,#shortcut')];
    if (buttons.length !== 8) out.push('buttons: ' + buttons.length);
    for (const b of buttons) {
      const r = b.getBoundingClientRect(), what = b.textContent.trim();
      if (r.height < 44 || r.width < 44) out.push(`${what}: ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (r.top < 0 || r.bottom > H + .5 || r.left < 0 || r.right > W + .5) out.push(`${what}: off the screen`);
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!at || at.closest('button') !== b) out.push(`${what}: covered`);
      if (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1) out.push(`${what}: words cut off`);
    }
    const h = document.querySelector('#ask h2').getBoundingClientRect(); if (h.top < roof - 1 && h.left < document.querySelector('#top .plate').getBoundingClientRect().right) out.push('heading under the logo');
    return out;
  });
  assert.deepEqual(bad, []); assert.deepEqual(trouble, []); await close();
});

many('no promise makes the panel jump or runs off it', [['small'], ['usual'], ['sideways'], ['tablet'], ['laptop']].map(([p]) => [p, p]), async phone => {
  const { page, close } = await visit({ phone, calm: true }); await openBox(page); await page.click('#ask [data-answer="looking"]'); await page.waitForSelector('#control input');
  const texts = Object.values(copy.answers).flatMap(a => a.keys.map((k, i) => [`Key ${i + 1} of 3: ${plain(copy.promises[k.promise])}`, plain(k.line)]));
  const bad = await page.evaluate(texts => {
    const dock = document.querySelector('#dock'), say = document.querySelector('#say'), h = dock.offsetHeight;
    return texts.filter(([a, b]) => { say.innerHTML = '<p><strong></strong><span> </span><span></span></p>'; say.querySelector('strong').textContent = a; say.querySelector('span:last-child').textContent = b; return dock.offsetHeight !== h; }).map(t => t.join(' '));
  }, texts);
  assert.deepEqual(bad, []); await close();
});
