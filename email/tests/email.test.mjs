// Checks the email kit.   node --test email/tests/email.test.mjs
// Needs Node and Playwright. Pictures of every check are saved in email/tests/shots (not kept in the repository).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCopy, build, problems, markedLines, lines, APPROVED, PLACEHOLDERS, NEVER, MARK, DRAFT, LINK, USPS_LINK } from '../build.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'tests/shots');
mkdirSync(SHOTS, { recursive: true });
const copy = loadCopy();
const approveAll = c => JSON.parse(JSON.stringify(c).replaceAll(MARK, ''));
const final = build(approveAll(copy), { final: true });
const mails = ['first.html', 'reminder.html', 'first.txt', 'reminder.txt'];
const plain = h => h.replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const changed = (path, value) => { const c = structuredClone(copy); const [a, b] = path.split('.'); c[a][b] = value; return c; };

test('no line has a name, a permit or any other forbidden wording', () => {
  assert.deepEqual(problems(copy), []);
  for (const f of mails) for (const [why, pattern] of NEVER.slice(0, 5)) assert.doesNotMatch(plain(final[f]), pattern, `${f} ${why}`);
});

test('forbidden wording stops the build', () => {
  for (const bad of ['Hi there', 'Dear {{FIRST_NAME}}', 'We saw your permit', 'Hurry, only 3 left', 'Save on energy bills', 'Get a tax credit', 'It pays for itself',
    'RE: your estimate', 'Your package is here', 'Rated 5 stars', 'Call (301) 555-0100', 'From $299', 'You could win', 'See www.example.com', 'Hello {{NAME}}'])
    assert.throws(() => build(changed('first_email.text', MARK + bad)), /Nothing was made/, bad);
});

test('approved words are intact and in both emails', () => {
  assert.deepEqual(copy.approved, APPROVED);
  for (const f of mails) for (const [key, words] of Object.entries(APPROVED))
    if (!(key === 'heading' && f.startsWith('reminder'))) assert.ok(plain(final[f]).includes(words), `${f}: ${words}`);
  for (const key of Object.keys(APPROVED)) assert.throws(() => build(changed(`approved.${key}`, 'Something else')), /must stay exactly/);
});

test('every placeholder is present, and no unknown one', () => {
  for (const f of mails) {
    const used = new Set([...final[f].matchAll(/\{\{(.*?)\}\}/g)].map(m => m[1]));
    const wanted = PLACEHOLDERS.filter(p => (p !== 'IMAGE_ADDRESS' || f.endsWith('.html')) && (p !== 'OFFER_ENDS' || /OFFER_ENDS/.test(JSON.stringify(copy))));      // a last day only when the wording has one
    assert.deepEqual([...used].sort(), wanted.sort(), f);
  }
});

test('links: the page, unsubscribe and privacy only', () => {
  for (const f of ['first.html', 'reminder.html']) {
    const links = [...final[f].matchAll(/href="([^"]*)"/g)].map(m => m[1].replaceAll('&amp;', '&'));
    assert.deepEqual(links, [LINK, LINK, LINK, '{{UNSUBSCRIBE_LINK}}', '{{PRIVACY_LINK}}'], f);   // picture, Outlook button, button
    const outside = final[f].replace(/xmlns(:\w)?="[^"]*"/g, '');
    assert.doesNotMatch(outside, /https?:\/\/|<script|<link|@import|@font-face|url\(/i, f);
    for (const [, src] of outside.matchAll(/(?:src|srcset)="([^"]*)"/g)) assert.match(src, /^\{\{IMAGE_ADDRESS\}\}\/[\w-]+\.(gif|jpg|png)$/);
  }
  assert.equal(LINK, '{{PAGE_ADDRESS}}?c={{CODE}}&ch=email&d={{DROP}}');
  assert.match(USPS_LINK, /ch=id/);
  const without = approveAll(changed('settings.privacy_link', 'no'));
  for (const f of mails) assert.doesNotMatch(build(without, { final: true })[f], /PRIVACY_LINK/);
});

test('a marked line blocks the final version, by name', () => {
  assert.equal(markedLines(approveAll(copy)).length, 0);
  for (const [where] of lines(copy).filter(([w, t]) => t && !w.startsWith('approved'))) {
    const one = approveAll(copy);
    const [part, key] = where.split(' > ');
    for (const mark of [MARK, 'to be confirmed ']) {
      one[part][key] = mark + copy[part][key].replace(MARK, '');
      assert.throws(() => build(one, { final: true }), e => e.message.includes(where) && e.message.includes('NOT made'), where);
    }
  }
  if (markedLines(copy).length) {
    const run = spawnSync('node', [join(ROOT, 'build.mjs'), '--final'], { encoding: 'utf8' });
    assert.equal(run.status, 1);
    for (const where of markedLines(copy)) assert.ok(run.stderr.includes(where));
    assert.ok(!existsSync(join(ROOT, 'final')), 'email/final must not exist while lines are marked');
  }
});

test('draft shows its bar and no marker, final has neither', () => {
  const draft = build(copy);
  for (const f of mails) {
    assert.ok(draft[f].includes(DRAFT), f);
    assert.doesNotMatch(draft[f] + final[f], /to be confirmed/i);
    assert.ok(!final[f].includes(DRAFT));
  }
});

test('the preview folder matches copy.json', () => {
  for (const [f, content] of Object.entries(build(copy)))
    assert.equal(readFileSync(join(ROOT, 'preview', f), 'utf8'), f.endsWith('.html') ? content.replaceAll('{{IMAGE_ADDRESS}}', 'images') : content, `${f}: run node email/build.mjs`);
});

const probe = (file, entries) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-of', 'json', '-show_entries', entries, join(ROOT, 'images', file)], { encoding: 'utf8' }));
test('weights and sizes, USPS rules included', () => {
  for (const f of ['first.html', 'reminder.html']) assert.ok(Buffer.byteLength(final[f]) < 100 * 1024, f);
  assert.ok(readFileSync(join(ROOT, 'images/gift.gif')).length < 300 * 1024, 'GIF under 300 KB');
  const jpg = readFileSync(join(ROOT, 'images/informed-delivery.jpg'));
  const { width, height, pix_fmt } = probe('informed-delivery.jpg', 'stream=width,height,pix_fmt').streams[0];
  assert.deepEqual([width, height], [300, 200]);
  assert.ok(jpg.length <= 200 * 1000, 'USPS: 200 KB or smaller');
  assert.equal(jpg.readUInt16BE(0), 0xffd8);
  assert.match(pix_fmt, /^yuvj/, 'USPS: RGB color, not CMYK');                  // how an ordinary RGB JPEG is stored
});

test('the GIF does not flash, and stops within 5 seconds', () => {
  const gif = join(ROOT, 'images/gift.gif');
  const bytes = readFileSync(gif), at = bytes.indexOf('NETSCAPE2.0');
  const plays = 1 + bytes.readUInt16LE(at + 13);
  assert.equal(plays, 2);
  const frames = probe('gift.gif', 'packet=duration_time').packets;
  const seconds = frames.reduce((s, p) => s + Number(p.duration_time), 0) * plays;
  assert.ok(seconds <= 5, `${seconds} s`);
  // Every little square of the picture, frame by frame: how much of it swings between light and dark
  const [w, h] = [60, 42];
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', gif, '-vf', `scale=${w}:${h}:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']);
  for (let i = w * h; i < raw.length; i += w * h) {
    let swung = 0;
    for (let k = 0; k < w * h; k++) if (Math.abs(raw[i + k] - raw[i + k - w * h]) > 25) swung++;
    assert.ok(swung / (w * h) < 0.1, `frame ${i / (w * h)}: ${swung} squares`);
  }
});

const browser = await chromium.launch();
after(() => browser.close());

async function open(file, { width, dark, images = true, big, outlook }) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
  const strangers = [];
  page.on('request', r => { if (!r.url().startsWith('file:')) strangers.push(r.url()); });
  if (!images) await page.route(/\.(gif|jpg|png)$/, r => r.abort());
  await page.goto(pathToFileURL(join(ROOT, 'preview', file)).href);
  if (big) await page.evaluate(() => { for (const e of document.querySelectorAll('body *')) { const s = getComputedStyle(e), size = parseFloat(s.fontSize); e.dataset.big = size * 2; } for (const e of document.querySelectorAll('[data-big]')) { e.style.setProperty('font-size', e.dataset.big + 'px', 'important'); e.style.lineHeight = '1.3'; } });
  if (outlook) await page.evaluate(() => { document.documentElement.setAttribute('data-ogsc', ''); document.documentElement.setAttribute('data-ogsb', ''); });
  const name = [file.replace('.html', ''), width, dark && 'dark', !images && 'no-images', big && 'large-text', outlook && 'outlook-dark'].filter(Boolean).join('-');
  await page.screenshot({ path: join(SHOTS, name + '.png'), fullPage: true });
  return { page, strangers, name };
}

const inspect = () => {
  const rgb = c => c.match(/[\d.]+/g).map(Number);
  const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const behind = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] === 1) return c; } return [255, 255, 255]; };
  const low = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const elements = new Set([...document.images].filter(i => !i.naturalWidth));      // alt text counts as text
  while (walk.nextNode()) if (walk.currentNode.data.trim() && walk.currentNode.parentElement.offsetParent !== null) elements.add(walk.currentNode.parentElement);
  for (const e of elements) {
    if (e.closest('div[style*="display:none"]')) continue;
    const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(behind(e))].sort((x, y) => y - x);
    const ratio = (a + .05) / (b + .05);
    if (ratio < 4.5) low.push(`${ratio.toFixed(2)} ${(e.innerText || e.alt).slice(0, 40)}`);
  }
  const button = document.querySelector('.button').getBoundingClientRect();
  return { low, checked: elements.size, wide: document.documentElement.scrollWidth, button: { w: button.width, h: button.height },
    pictures: [...document.images].map(i => ({ alt: i.alt, ok: i.naturalWidth > 0 })),
    links: [...document.querySelectorAll('.foot a')].map(a => a.getBoundingClientRect().height), buttons: document.querySelectorAll('.button').length };
};

for (const file of ['first.html', 'reminder.html'])
  for (const view of [{}, { dark: true }, { images: false }, { images: false, dark: true }, { big: true }, { outlook: true }])
    for (const width of [320, 600]) test(`${file} at ${width} ${JSON.stringify(view)}`, async () => {
      const { page, strangers } = await open(file, { width, ...view });
      const r = await page.evaluate(inspect);
      assert.ok(r.checked >= 10);
      assert.deepEqual(r.low, [], 'contrast under 4.5:1');
      assert.ok(r.wide <= width, `scrolls sideways: ${r.wide}`);
      assert.ok(r.button.h >= 44 && r.button.w >= 200, JSON.stringify(r.button));
      assert.equal(r.buttons, 1);
      assert.ok(r.links.every(h => h >= 44), `small links ${r.links}`);
      for (const p of r.pictures) { assert.ok(p.alt.length > 10); assert.equal(p.ok, view.images !== false); }
      assert.deepEqual(strangers, []);
      await page.close();
    });

test('Outlook gets its own button', () => {
  for (const f of ['first.html', 'reminder.html']) {
    const vml = final[f].match(/<!--\[if mso\]>\s*<v:roundrect[\s\S]*?<!\[endif\]-->/)?.[0];
    assert.ok(vml?.includes(APPROVED.button) && vml.includes('fillcolor="#8dc640"') && vml.includes('color:#002d61'));
    assert.equal((final[f].match(/<!--\[if/g) || []).length, (final[f].match(/<!\[endif\]-->/g) || []).length);
  }
});
