// Make it yours: a grid and a color, offered once the gift is unlocked. That it never stands in the way, what it does, and where it goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { visit, openBox, answer, earn, shows, load, read, finish, slide, LIVE, FOLDER } from './site.mjs';
import { lead } from '../tc-309937929a42/js/lead.js';
test.after(finish);

const copy = (await load('js/copy.js')).default, plain = s => s.replace(/^TO BE CONFIRMED: /, ''), all = { words: 'approved', calm: true };
const approved = v => (typeof v === 'string' ? plain(v) : Array.isArray(v) ? v.map(approved) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, approved(x)])) : v);
// how many of the points in the middle of the window look different in two pictures of the screen, in percent
const differs = async (page, a, b) => page.evaluate(async list => {
  const [one, two] = await Promise.all(list.map(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; }));
  let n = 0; for (let i = 0; i < one.length; i += 4) if (Math.abs(one[i] - two[i]) + Math.abs(one[i + 1] - two[i + 1]) + Math.abs(one[i + 2] - two[i + 2]) > 60) n++; return n / (one.length / 400);
}, [a.toString('base64'), b.toString('base64')]);
const look = async page => { const r = await page.evaluate(() => { const top = document.querySelector('#top').getBoundingClientRect().bottom, low = document.querySelector('#dock .surface').getBoundingClientRect().top, price = document.querySelector('#offer').getBoundingClientRect(); return [top, Math.min(low, price.height ? price.top : low)]; }), wide = page.viewportSize().width; return page.screenshot({ clip: { x: wide * .3, y: r[0] + 4, width: wide * .4, height: r[1] - r[0] - 8 } }); };
// somebody who has unlocked the gift and comes back to the window
const unlocked = `if (!localStorage.getItem('tc-gift2')) localStorage.setItem('tc-gift2', JSON.stringify({ opened: true, keys: ['open', 'tilt', 'lock'], promises: ['comfort', 'peace'], unlocked: true }))`;
const back = async (more = {}) => { const v = await visit({ ...all, before: unlocked, ...more }); await v.page.waitForSelector('#claim2:visible', { timeout: 20000 }); return v; };
const offered = page => page.waitForSelector('#yours-offer:visible', { timeout: 10000 }), begin = async page => { await offered(page); await page.click('.y-go'); await page.waitForSelector('#yours:visible'); await page.waitForTimeout(700); };
const pick = (page, id) => page.click(`#yours label:has([value=${id}])`), picked = page => page.$$eval('#yours input:checked', l => l.map(i => i.value).join(' ')), color = (page, id) => page.click(`.dabs label:has([value=${id}])`);
const request = async page => { await page.click('#claim2'); await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 15000 }); };
const run = (name, t, body) => t.test(name, body);
const steps = `navigator.sendBeacon = (u, b) => { (window.counted ||= []).push(JSON.parse(b).step); return true; };`, counting = { settings: { ...LIVE, eventsEndpoint: 'https://leads.example/steps' }, before: unlocked + ';' + steps }, counted = page => page.evaluate(() => (window.counted || []).filter(s => /^yours/.test(s)));

test('make it yours', { concurrency: 4 }, async t => {
  await Promise.all([
    run('the price comes first, as before, and the offer after it', t, async () => {
      const { page, trouble, close } = await visit(all); await openBox(page); await answer(page, 'looking'); await earn(page, 'open'); await earn(page, 'tilt'); assert.equal(await page.locator('#yours-offer:visible').count(), 0);
      await page.waitForTimeout(400); await page.click('[data-f=lock]'); await page.waitForTimeout(200); await slide(page); await page.waitForSelector('#claim:visible', { timeout: 20000 }); assert.equal(await shows(page, '#yours-offer'), false, 'nothing beside the price card');
      await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 10000 }); await page.click('#later'); await offered(page); assert.equal(await shows(page, '#claim2'), true); assert.equal(await page.locator('.go:visible').count(), 1, 'one green button'); assert.deepEqual(trouble, []); await close();
    }),
    run('one tap skips it, and it does not come back on this visit', t, async () => {
      const { page, trouble, close } = await back(counting); await offered(page); await page.click('.y-skip'); assert.equal(await shows(page, '#yours-offer'), false); assert.equal(await shows(page, '#claim2'), true); assert.deepEqual(await counted(page), ['yours_skipped']);
      await page.reload(); await page.waitForSelector('#claim2:visible'); await page.waitForTimeout(1200); assert.equal(await shows(page, '#yours-offer'), false); assert.deepEqual(trouble, []); await close();
    }),
    run('a grid and a color: picked, counted once, kept, and sent by name', t, async () => {
      const { page, sent, trouble, close } = await back(counting); await begin(page); assert.equal(await picked(page), '', 'nothing is picked for them'); assert.equal(await shows(page, '#claim2'), true, 'the green button stays');
      await pick(page, 'prairie'); assert.equal(await picked(page), 'prairie flat'); await pick(page, 'sdl'); await color(page, 'bronze'); assert.equal(await picked(page), 'prairie sdl'); assert.match(await page.textContent('.y-says'), /Simulated divided lite/); assert.deepEqual(await counted(page), ['yours_chosen']);
      assert.match(await page.getAttribute('#scene', 'aria-label'), /bronze outside, with a Prairie grid\./);
      await page.click('.y-done'); assert.match(await page.textContent('.y-go'), /Prairie, SDL, Bronze/); assert.equal(await shows(page, '.y-skip'), false);
      await page.reload(); await offered(page); assert.match(await page.textContent('.y-go'), /Prairie, SDL, Bronze/); assert.equal(await page.evaluate(() => /prairie|sdl/i.test(JSON.stringify(localStorage))), false, 'only until the tab is closed');
      await request(page); const l = sent[0]; assert.deepEqual([l.gridPattern, l.gridStyle, l.color], ['Prairie', 'SDL (simulated divided lite)', 'Bronze']); assert.equal(l.brief.filter(b => /Bronze/.test(b)).length, 1); assert.ok(l.brief.includes('Made it theirs: Prairie grid, SDL (simulated divided lite) style, Bronze outside.')); assert.deepEqual(trouble, []); await close();
    }),
    run('no grid is a choice, without a style. A style brings the last pattern back', t, async () => {
      const { page, sent, close } = await back({ settings: LIVE }); await begin(page); await pick(page, 'french'); await pick(page, 'contoured'); await pick(page, 'none'); assert.equal(await picked(page), 'none'); assert.equal(await page.textContent('.y-says'), '');
      await pick(page, 'flat'); assert.equal(await picked(page), 'french flat'); await pick(page, 'none'); await request(page); assert.deepEqual([sent[0].gridPattern, sent[0].gridStyle], ['No grid', '']); assert.ok(sent[0].brief.includes('Made it theirs: no grid.')); await close();
    }),
    run('looked, and picked nothing: nothing is written', t, async () => {
      const { page, sent, close } = await back(counting); await begin(page); await page.click('.y-done'); assert.deepEqual(await counted(page), ['yours_skipped']); await request(page); assert.deepEqual([sent[0].gridPattern, sent[0].gridStyle, sent[0].color], ['', '', '']); assert.doesNotMatch(sent[0].brief.join(' '), /theirs|grid/i); await close();
    }),
    run('a skip is counted only when nothing is picked, and a color alone counts as picked', t, async () => {
      const { page, close } = await back(counting); await begin(page); await color(page, 'cream'); await page.click('.y-done'); assert.match(await page.textContent('.y-go'), /Cream/); assert.equal(await shows(page, '.y-skip'), false); assert.deepEqual(await counted(page), ['yours_chosen']);
      await begin(page); await pick(page, 'prairie'); await page.click('.y-done'); await page.reload(); await begin(page); await page.click('.y-done'); assert.deepEqual(await counted(page), [], 'the grid from before is still on'); await close();
    }),
    run('a color from the game is already picked, and one picked here is on in the game', t, async () => {
      const { page, close } = await back(); await offered(page); await page.click('[data-f=color]'); await color(page, 'black'); await begin(page); assert.equal(await page.$eval('.dabs input:checked', i => i.value), 'black'); assert.equal(await page.locator('.dabs').count(), 1, 'one row of colors');
      await color(page, 'cream'); await page.click('.y-done'); await page.click('[data-f=open]'); await page.click('[data-f=color]'); assert.equal(await page.$eval('.dabs input:checked', i => i.value), 'cream'); await close();
    }),
    run('by keyboard, with names', t, async () => {
      const { page, close } = await back({ phone: 'laptop' }); await offered(page); await page.focus('.y-go'); await page.keyboard.press('Enter'); await page.waitForSelector('#yours:visible'); assert.equal(await page.evaluate(() => document.activeElement.textContent), plain(copy.yours.title));
      assert.deepEqual(await page.$$eval('#yours legend', l => l.map(e => e.textContent)), [plain(copy.yours.pattern), plain(copy.yours.style)]); assert.match(await page.getAttribute('#yours [value=contoured]', 'aria-description'), /between the panes/);
      await page.focus('#yours [value=colonial]'); await page.keyboard.press('Space'); await page.keyboard.press('ArrowRight'); assert.equal(await picked(page), 'prairie flat'); await page.keyboard.press('Escape'); assert.equal(await shows(page, '#yours'), false); assert.equal(await page.evaluate(() => document.activeElement.className), 'y-go'); await close();
    }),
    run('a fresh start takes it off', t, async () => {
      const { page, close } = await back(); await begin(page); await pick(page, 'colonial'); await page.click('.y-done'); await page.click('#again'); await page.waitForSelector('#open:visible'); assert.equal(await page.evaluate(() => sessionStorage.getItem('tc-gift2-grid')), null); assert.equal(await page.evaluate(() => document.documentElement.classList.contains('own-grid')), false); await close();
    }),
    run('one setting turns it off, and nothing of it is loaded', t, async () => {
      const { page, trouble, close } = await back({ settings: { yours: false } }); await page.waitForTimeout(4500); assert.equal(await page.locator('#yours-offer,#yours').count(), 0); assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => /yours\.(js|css)|grids\.js/.test(r.name))), false); assert.deepEqual(trouble, []); await close();
    }),
    run('live, while its words are not approved, it is not there and the page works', t, async () => {
      const { page, sent, trouble, close } = await back({ words: 'marked', settings: LIVE }); await page.waitForTimeout(1500); assert.equal(await page.locator('#yours-offer,#yours').count(), 0); await request(page); assert.equal(sent[0].gridPattern, ''); assert.deepEqual(trouble, []); await close();
    }),
    run('while the names of the colors are not approved, every part of the game still works', t, async () => {
      const { page, sent, trouble, close } = await visit({ words: 'marked', calm: true, settings: LIVE, copy: { yours: approved(copy.yours) } }); await openBox(page); await page.waitForSelector('#yours', { state: 'attached', timeout: 15000 });
      await page.waitForSelector('#amount:visible', { timeout: 5000 }); await earn(page); await page.waitForSelector('.tile.next'); await page.click('.tile.next'); await earn(page); await page.click('.tile.next'); await earn(page); await page.waitForFunction(() => document.activeElement.id === 'claim', null, { timeout: 15000 });
      await page.click('#later'); await begin(page); assert.equal(await page.locator('.dabs:visible,#amount:visible').count(), 0, 'no empty row and no slider beside the choices'); await pick(page, 'french'); await request(page); assert.equal(sent[0].gridPattern, 'French'); assert.deepEqual(trouble, []); await close();
    }),
    run('two quick taps on Done open nothing else', t, async () => {
      for (const phone of ['short', 'usual', 'laptop']) { const { page, close } = await back({ phone, settings: LIVE }); await begin(page); await pick(page, 'colonial'); const b = await page.locator('.y-done').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.click(x, y); await page.mouse.click(x, y); await page.waitForTimeout(500);
        assert.deepEqual([await shows(page, '#yours'), await shows(page, '#more'), await shows(page, '#sheet')], [false, false, false], phone); assert.equal(await page.evaluate(() => document.documentElement.classList.contains('rick-on') || !!document.querySelector('#dock.talking')), false); await close(); }
    }),
    run("the phone's Back button closes the choices and stays on the page", t, async () => {
      const { page, trouble, close } = await back({ settings: LIVE }); await begin(page); await pick(page, 'french'); await page.goBack(); await page.waitForSelector('#yours', { state: 'hidden' }); assert.match(await page.textContent('.y-go'), /French/);
      await begin(page); await page.click('#claim2'); await page.waitForSelector('#f-name:visible'); await page.goBack(); await page.waitForSelector('#f-name', { state: 'hidden' }); assert.equal(await shows(page, '#yours'), true, 'from the form back to the choices'); await page.click('.y-done'); await page.waitForTimeout(200);
      assert.deepEqual(await page.evaluate(() => [history.state && history.state.yours, history.state && history.state.form]), [null, null], 'no step is left behind'); await begin(page); await request(page); await page.waitForTimeout(900); await page.click('#th-back'); await page.waitForTimeout(500); assert.deepEqual(await page.evaluate(() => [history.state && history.state.yours, history.state && history.state.form]), [null, null], 'nor after the request'); assert.deepEqual(trouble, []); await close();
    }),
    run('the first view does not wait for it', t, async () => {
      const { page, close } = await visit(all); await page.waitForSelector('#open'); assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => /yours\.(js|css)|grids\.js|(bars|bare)-/.test(r.name))), false); await close();
    })
  ]);
});

test('on pictures', { concurrency: 3 }, async t => {
  const fetched = page => page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => /(bars|bare)-/.test(n)).map(n => n.split('/').pop()));
  await Promise.all([
    run('there is one for every pattern, style and color, and they are small', t, () => {
      let sum = 0; const size = f => { const n = fs.statSync(new URL(`../${FOLDER}/img/still/${f}.webp`, import.meta.url)).size; sum += n; return n; };
      for (const c of copy.color.list) { assert.ok(size(`bare-${c.id}`) < 40000); for (const p of copy.yours.patterns.filter(p => p.id !== 'none')) for (const s of copy.yours.styles) assert.ok(size(`bars-${p.id}-${s.id}-${c.id}`) < 9000, `${p.id} ${s.id} ${c.id}`); } assert.ok(sum < 450000, sum + ' bytes');
    }),
    run('the right one shows, and the parts that move say that they have another grid', t, async () => {
      const { page, trouble, close } = await back({ link: '?plain=1' }); await page.waitForFunction(() => document.documentElement.classList.contains('live')); await begin(page); await pick(page, 'french'); await pick(page, 'sdl'); await color(page, 'brown'); await page.waitForTimeout(800);
      assert.ok((await fetched(page)).includes('bars-french-sdl-brown.webp')); assert.ok((await fetched(page)).length <= 6, 'only what was asked for'); assert.equal(await shows(page, '#yours-other'), false);
      await page.click('.y-done'); await page.click('[data-f=tilt]'); await page.waitForTimeout(500); assert.equal(await shows(page, '#yours-other'), true); await page.click('[data-f=color]'); await page.waitForTimeout(500); assert.equal(await shows(page, '#yours-other'), false); assert.deepEqual(trouble, []); await close();
    }),
    run('the bars can be seen, each pattern in its own way', t, async () => {
      const { page, close } = await back({ link: '?plain=1' }); await page.waitForFunction(() => document.documentElement.classList.contains('live')); await begin(page); const seen = [];
      for (const id of ['none', 'colonial', 'prairie', 'french']) { await pick(page, id); await page.waitForTimeout(900); seen.push(await look(page)); }
      for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) assert.ok(await differs(page, seen[i], seen[j]) > .4, `${i} and ${j} look the same: ${await differs(page, seen[i], seen[j])}`); await close();
    }),
    run('the pictures they have tried do not pile up in memory', t, async () => {
      const { page, close } = await back({ link: '?plain=1', before: unlocked + `;const real = document.createElement.bind(document); window.drawn = []; document.createElement = (...a) => { const e = real(...a); if (/^canvas$/i.test(a[0])) window.drawn.push(new WeakRef(e)); return e; };` }); await page.waitForFunction(() => document.documentElement.classList.contains('live')); await begin(page);
      for (const id of ['colonial', 'prairie', 'french']) { await pick(page, id); for (const c of ['cream', 'brown', 'black']) { await color(page, c); await page.waitForTimeout(330); } } await page.waitForTimeout(600); const all = await page.evaluate(() => window.drawn.length); await page.requestGC(); const kept = await page.evaluate(() => window.drawn.filter(r => { const c = r.deref(); return c && c.width > 300 && !c.isConnected; }).length);
      assert.ok(all >= 9, `${all} were drawn`); assert.ok(kept <= 3, `${kept} of ${all} are still kept`); await close();
    }),
    run('one that does not come is never replaced in silence', t, async () => {
      const { page, close } = await back({ link: '?plain=1', files: { 'bars-colonial-flat-white.webp': null } }); await page.waitForFunction(() => document.documentElement.classList.contains('live')); await begin(page); await pick(page, 'colonial'); await page.waitForSelector('#yours-other:visible', { timeout: 5000 }); await pick(page, 'prairie'); await page.waitForSelector('#yours-other', { state: 'hidden', timeout: 5000 }); await close();
    })
  ]);
});

test('it fits every screen, each choice can be tapped, and nothing jumps', { concurrency: 4 }, async t => {
  await Promise.all(['small', 'short', 'usual', 'mail', 'sideways', 'tablet', 'laptop'].map(phone => run(phone, t, async () => {
    const { page, trouble, close } = await back({ phone, words: 'real' }); await offered(page); await page.waitForTimeout(500);
    const bad = () => page.evaluate(() => {
      const out = [], here = [...document.querySelectorAll('#dock :is(button,label)')].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && e.closest('#yours,#yours-offer,.dabs,#claim2'));
      for (const el of here) {
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, name = el.textContent.trim();
        for (const [dx, dy] of [[-21, 0], [21, 0], [0, -21], [0, 21]]) { const at = document.elementFromPoint(x + dx, y + dy); if (!at || !el.contains(at)) out.push(`${name} at ${dx},${dy}`); }
        if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push(name + ' is off the screen'); for (const s of el.querySelectorAll('span')) if (s.getBoundingClientRect().right > r.right + 1) out.push(name + ' is cut off');
      }
      const top = document.querySelector('#top').getBoundingClientRect().bottom, dock = document.querySelector('#dock').getBoundingClientRect(), beside = dock.left > innerWidth * .3; const room = beside ? innerHeight - top : dock.top - top; if (room < 100) out.push(`only ${Math.round(room)} px for the window`);
      const tag = document.querySelector('#offer'), bar = document.querySelector('#banner'); if (tag.offsetParent && tag.getBoundingClientRect().top < (bar.hidden ? 0 : bar.getBoundingClientRect().bottom)) out.push('the price is cut off'); if (!document.querySelector('#yours').offsetParent && !tag.offsetParent) out.push('no price');
      if (document.documentElement.scrollWidth > innerWidth) out.push('wider than the screen'); return out;
    });
    assert.deepEqual(await bad(), [], 'the offer'); await begin(page); assert.deepEqual(await bad(), [], 'the choices');
    const at = () => page.evaluate(() => Math.round(document.querySelector('#yours').getBoundingClientRect().top)), was = await at(); await pick(page, 'colonial'); await pick(page, 'sdl'); await page.waitForTimeout(200); assert.equal(await at(), was, 'the panel stays where it is');
    assert.deepEqual(trouble, []); await close();
  })));
});

test('live 3D: every pattern and style, on both sashes, without errors', { timeout: 90000 }, async () => {
  const { page, trouble, close } = await back({ depth: true }); page.setDefaultTimeout(40000); await page.waitForFunction(() => document.documentElement.classList.contains('live')); await begin(page);
  for (const p of ['colonial', 'prairie', 'french']) await pick(page, p); for (const s of ['contoured', 'sdl', 'flat']) await pick(page, s); await color(page, 'black'); await pick(page, 'none'); await pick(page, 'sdl'); await page.waitForTimeout(1500);
  await page.click('.y-done'); await page.click('[data-f=glass]'); await page.waitForTimeout(1500); assert.deepEqual(trouble, []); await close();
});

test('live 3D: each pattern can be seen, and one that does not come is never replaced in silence', { timeout: 90000 }, async () => {
  const { page, close } = await back({ depth: true }); page.setDefaultTimeout(40000); await page.waitForFunction(() => document.documentElement.classList.contains('live')); await page.route(/grids\.js/, r => r.abort()); await begin(page);
  await pick(page, 'colonial'); await page.waitForSelector('#yours-other:visible', { timeout: 15000 }); await page.unroute(/grids\.js/); await pick(page, 'prairie'); await page.waitForSelector('#yours-other', { state: 'hidden', timeout: 15000 });
  const seen = []; for (const id of ['none', 'colonial', 'prairie', 'french']) { await pick(page, id); await page.waitForTimeout(2200); seen.push(await look(page)); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) assert.ok(await differs(page, seen[i], seen[j]) > .4, `${i} and ${j} look the same: ${await differs(page, seen[i], seen[j])}`); await close();
});

test('the request: the names of what they picked, and one line for the caller', () => {
  const base = { typed: { name: 'Sample Person', phone: '4105550123', bestTime: '', suspect: [] }, link: { code: '', channel: 'mail', drop: '', variant: 'a', test: false }, shown: { version: '1', consent: '', offer: 'X.', terms: '' } }, sent = seen => lead({ ...base, seen: { concern: '', tried: [], promises: [], ...seen } });
  const both = sent({ color: 'Cream', grid: { pattern: 'Colonial', style: 'Flat', none: false } }); assert.equal(both.brief[1], 'Made it theirs: Colonial grid, Flat style, Cream outside.'); assert.doesNotMatch(both.brief[0], /Cream/);
  assert.match(sent({ color: 'Cream', grid: null }).brief[0], /Liked the outside in Cream\./); assert.equal(sent({ grid: null }).brief.length, 3); assert.equal(sent({ grid: null }).gridStyle, '');
});
test('its words: marked, no price, warranty or availability, and the names are the real ones', () => {
  const { patterns, styles, ...rest } = copy.yours; assert.deepEqual(patterns.map(p => plain(p.name)), ['Colonial', 'Prairie', 'French', 'No grid']); assert.deepEqual(styles.map(s => plain(s.name)), ['Flat', 'Contoured', 'SDL']);
  for (const l of [...Object.values(rest), ...styles.map(s => s.says)]) assert.doesNotMatch(l, /\$|price|free|includ|warrant|cover|availab|extra|cost/i, l); assert.match(copy.color.note, /approximate.*match/i); assert.match(read('js/config.js'), /^  yours: true,$/m);
});
