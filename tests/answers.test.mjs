// Walks through the page the way a homeowner would. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { visit, openBox, answer, earn, say, keys, inHand, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, '');
const many = (name, list, run) => test(name, { concurrency: 4 }, async t => { await Promise.all(list.map(([what, ...a]) => t.test(what, () => run(...a)))); });

many('every answer, from the box to the offer', Object.keys(copy.answers).map(id => [id, id]), async id => {
  const { page, trouble, sent, close } = await visit({ phone: 'usual', words: 'approved', settings: LIVE, link: '?c=TEST' }), plan = copy.answers[id].keys;
  assert.equal(await shows(page, '#ask'), false, 'no question before the box is open');
  await openBox(page);
  assert.equal(await page.locator('#ask h2').textContent(), 'What would you fix first about your windows?');
  assert.equal(await shows(page, '#shortcut'), true, 'the way to the form stays');
  await answer(page, id);
  for (const [i, k] of plan.entries()) {
    if (i) await page.waitForSelector(`.tile.next[data-f="${k.move}"]`, { timeout: 8000 }); else assert.equal(await inHand(page), k.move);
    await earn(page, k.move);
    await page.waitForFunction(line => document.querySelector('#say').textContent.includes(line), plain(k.line), { timeout: 3000 });
    assert.ok((await say(page)).startsWith(`Key ${i + 1} of 3: ${plain(copy.promises[k.promise])}`), await say(page));
  }
  // the third promise can be read before the lights go down: a fifth of a second a word
  const from = Date.now(), need = plain(plan[2].line).split(' ').length * 200;
  await page.waitForFunction(() => document.querySelector('#dock').dataset.phase !== 'game', null, { timeout: 9000 });
  assert.ok(Date.now() - from > need, `${Date.now() - from} ms for a line that needs ${need}`);
  await page.waitForSelector('#reward:visible', { timeout: 9000 });
  assert.match(await page.locator('#card').innerText(), /Half price\s+per window/);
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'claim', null, { timeout: 5000 });
  await page.click('#claim'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '(410) 555-0123');
  await page.waitForTimeout(650); await page.click('#send');      // sooner, on the spot of the last tap, the form takes it for the second half of a double tap
  await page.waitForFunction(() => /Thank you/.test(document.querySelector('#say').textContent), null, { timeout: 5000 });
  assert.equal(sent.length, 1); assert.equal(sent[0].name, 'Test Person'); assert.equal(sent[0].phone, '4105550123'); assert.equal(sent[0].code, 'TEST');
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage)).then(s => /Test Person|555/.test(s)), false, 'nothing typed is kept');
  assert.deepEqual(trouble, []); await close();
});
