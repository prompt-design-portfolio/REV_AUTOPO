// Reads the wording itself: length, promises we must not make, and whether every answer is complete.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, read, finish } from './site.mjs';
test.after(finish);

const copy = (await load('js/copy.js')).default;
const MOVES = ['open', 'tilt', 'lock', 'glass', 'seal', 'grid'], MARK = 'TO BE CONFIRMED: ';
const every = (v, where = '', out = []) => { if (typeof v === 'string') out.push([where, v]); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) every(x, where ? `${where}.${k}` : k, out); return out; };
const plain = s => s.replace(MARK, '');

test('six answers and "Just looking", each with three moves and three different promises', () => {
  assert.deepEqual(Object.keys(copy.answers), ['drafts', 'noise', 'looks', 'clean', 'old', 'fogged', 'looking']);
  for (const [id, a] of Object.entries(copy.answers)) {
    assert.equal(a.keys.length, 3, id);
    assert.equal(new Set(a.keys.map(k => k.move)).size, 3, `${id}: moves`);
    assert.deepEqual(a.keys.map(k => k.promise).sort(), ['beauty', 'comfort', 'peace'], `${id}: promises`);
    for (const k of a.keys) { assert.ok(MOVES.includes(k.move), k.move); assert.ok(k.line, `${id}: a line for each key`); }
  }
});
test('every promise line is 14 words or fewer', () => {
  for (const [id, a] of Object.entries(copy.answers)) for (const k of a.keys) { const n = plain(k.line).split(/\s+/).length; assert.ok(n <= 14, `${id}: ${n} words: ${k.line}`); }
});
test('a line is either approved or marked exactly, so nothing half-marked slips through', t => {
  const lines = every(copy).filter(([where]) => !/\.(move|promise)$/.test(where)), approved = lines.filter(([, text]) => !text.startsWith(MARK));
  for (const [where, text] of approved) assert.doesNotMatch(text, /confirmed/i, `${where}: ${text}`);
  t.diagnostic(`${lines.length - approved.length} lines to confirm. Approved: ${approved.map(([where]) => where).join(', ') || 'none'}`);
});
test('a promise fits whichever part was moved, so it names no movement', () => {
  for (const a of Object.values(copy.answers)) for (const k of a.keys) assert.doesNotMatch(plain(k.line), /\b(lift|slide|tilt|pull|push|swipe|close|shut|wipe)(s|d|ed|ing)?\b/i, k.line);
});
test('no savings figure, tax credit, urgency, chance or part names in the promises', () => {
  const never = [/%|percent|\$|\bsave \d/i, /tax|credit|rebate/i, /pays? for (itself|themselves)/i, /hurry|only \d|last chance|act now|limited time|countdown/i, /\b(win|winner|prize|lucky|draw|spin|scratch)\b/i];
  const parts = /\b(sash|sill|bulb|seal|low-e|argon|cam|lock|latch|balance|pane coating|spacer|vinyl|grid|muntin)\b/i;
  for (const [where, text] of every(copy)) for (const n of never) assert.doesNotMatch(/^monthly/.test(where) ? plain(text).replace('{apr}% APR', '').replace('with approved credit', '') : plain(text), n, where);      // the rate of the plan is the only percentage, and its credit the only credit
  for (const a of Object.values(copy.answers)) for (const k of a.keys) assert.doesNotMatch(plain(k.line), parts, k.line);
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
