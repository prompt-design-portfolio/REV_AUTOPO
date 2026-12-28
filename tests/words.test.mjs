// Reads the wording itself: length, promises we must not make, and whether every answer is complete.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, read, finish } from './site.mjs';
const { CURES } = await load('js/cures.js');
test.after(finish);

const copy = (await load('js/copy.js')).default;
const MOVES = ['open', 'color', 'tilt', 'glass', 'lock', 'seal', 'grid'], MARK = 'TO BE CONFIRMED: ';
const every = (v, where = '', out = []) => { if (typeof v === 'string') out.push([where, v]); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) every(x, where ? `${where}.${k}` : k, out); return out; };
const plain = s => s.replace(MARK, '');

test('six answers and "Just looking", each with three moves and three different promises', () => {
  assert.deepEqual(Object.keys(copy.answers), ['drafts', 'noise', 'looks', 'clean', 'old', 'fogged', 'looking']);
  for (const [id, a] of Object.entries(copy.answers)) {
    assert.equal(a.keys.length, 3, id);
    assert.equal(new Set(a.keys.map(k => k.move)).size, 3, `${id}: moves`);
    assert.deepEqual(a.keys.map(k => k.promise).sort(), ['beauty', 'comfort', 'peace'], `${id}: promises`);
    for (const k of a.keys) { assert.ok(MOVES.includes(k.move), k.move); assert.ok(k.ask && k.line, `${id}: a line before and after each move`); }
    // a move out of turn has something to say to them too
    assert.deepEqual([...a.keys.map(k => k.move), ...Object.keys(a.also)].sort(), [...MOVES].sort(), `${id}: every move is covered once`); assert.ok(Object.values(a.also).every(Boolean), id);
    assert.equal(!!a.see, id in CURES, `${id}: words for the trouble on the window, and only if it has one`);
  }
});
const said = a => [...a.keys.flatMap(k => [k.ask, k.line]), ...Object.values(a.also)];
test('every line about a move is 14 words or fewer', () => {
  for (const [id, a] of Object.entries(copy.answers)) for (const l of said(a)) { const n = plain(l).split(/\s+/).length; assert.ok(n <= 14, `${id}: ${n} words: ${l}`); }
});
test('a line is either approved or marked exactly, so nothing half-marked slips through', t => {
  const lines = every(copy).filter(([where]) => !/\.(move|promise|id|shade)$/.test(where)), approved = lines.filter(([, text]) => !text.startsWith(MARK));
  for (const [where, text] of approved) assert.doesNotMatch(text, /confirmed/i, `${where}: ${text}`);
  t.diagnostic(`${lines.length - approved.length} lines to confirm. Approved: ${approved.map(([where]) => where).join(', ') || 'none'}`);
});
test('the colors: a name, a shade and no two alike', () => {
  const list = copy.color.list; assert.deepEqual(list.map(c => plain(c.name)), ['White', 'Cream', 'Wicker', 'Brown', 'Bronze', 'Black']); assert.equal(new Set(list.map(c => c.shade)).size, list.length);
  for (const c of list) { assert.match(c.shade, /^#[0-9a-f]{6}$/); assert.match(c.id, /^[a-z]+$/); assert.ok(read(`img/still/color-${c.id}.webp`).length > 1000, `${c.id}: a picture for phones without 3D`); }
  assert.match(copy.color.note, /approximate/i); assert.ok(Object.keys(copy.color.houses).length > 1);
});
test('no savings figure, tax credit, urgency or chance in any line', () => {
  const never = [/%|percent|\$|\bsave \d/i, /tax|credit|rebate/i, /pays? for (itself|themselves)/i, /hurry|only \d|last chance|act now|limited time|countdown/i, /\b(win|winner|prize|lucky|draw|spin|scratch)\b/i];
  const parts = /\b(sill|bulb|low-e|argon|cam|balance|pane coating|spacer|vinyl|muntin)s?\b/i;      // trade words: nobody at home says them
  for (const [where, text] of every(copy)) for (const n of never) assert.doesNotMatch(/^monthly/.test(where) ? plain(text).replace('{apr}% APR', '').replace('with approved credit', '') : plain(text), n, where);      // the rate of the plan is the only percentage, and its credit the only credit
  for (const a of Object.values(copy.answers)) for (const l of said(a)) assert.doesNotMatch(plain(l), parts, l);
});
test('nothing says the windows cut noise until there is an approved line for it', () => {
  for (const [where, text] of every(copy)) assert.doesNotMatch(plain(text), /quiet|silen|block(s|ing)? (out )?(the )?(noise|sound)|less noise|soundproof/i, where);
});
test('50 years is only ever said about one window', () => {
  assert.match(copy.card.onceNote, /7900 double-hung/); assert.match(copy.warranty.text, /this window/);      // the two headings below are shown only with these
  for (const [where, text] of every(copy)) if (/50/.test(text) && !['card.once', 'card.onceNote', 'warranty.head'].includes(where)) assert.match(text, /this window/i, `${where}: ${text}`);
});
test('the old offer is nowhere: not on the page, the first page, the postcard page or in the notes for IT', () => {
  for (const f of ['index.html', 'js/main.js', 'js/copy.js', 'js/config.js', 'js/lead.js', '../docs/lead-receiver.md', '../tc-a681217105c4/index.html', '../tc-a681217105c4/js/main.js', '../tc-2f06d237f3ee/index.html', '../tc-2f06d237f3ee/demo/index.html']) assert.doesNotMatch(read(f), /40\s?% off|buy one|get one/i, f);
});
test('the approved words are still on the page, unchanged', () => {
  const html = read('index.html').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const w of ['Improving your home this year?', "This one's on us.", 'Open your gift', 'Half price per window', 'Claim my gift', 'Get my free estimate']) assert.ok(html.includes(w), w);
});
