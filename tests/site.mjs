// What the page tests share: a small web server, a phone, and a way to try the page with other settings.
// Nothing here touches the page's own files.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

export const FOLDER = 'tc-309937929a42';      // the page being tested
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const read = file => fs.readFileSync(path.join(ROOT, FOLDER, file), 'utf8');
export const load = file => import(path.join(ROOT, FOLDER, file));

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', glb: 'model/gltf-binary', m4a: 'audio/mp4', mp4: 'video/mp4', vtt: 'text/vtt' };
const server = http.createServer((ask, answer) => {
  let file = path.join(ROOT, decodeURIComponent(new URL(ask.url, 'http://x').pathname));
  if (file.endsWith(path.sep)) file += 'index.html';
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { answer.writeHead(404); return answer.end(); }
  const head = { 'Content-Type': TYPES[file.split('.').pop()] || 'application/octet-stream', 'Accept-Ranges': 'bytes' }, size = fs.statSync(file).size;
  const part = /bytes=(\d+)-(\d*)/.exec(ask.headers.range || '');      // films are read in parts
  if (part) { const a = +part[1], z = Math.min(part[2] ? +part[2] : size - 1, size - 1); answer.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${z}/${size}`, 'Content-Length': z - a + 1 }); return fs.createReadStream(file, { start: a, end: z }).pipe(answer); }
  answer.writeHead(200, { ...head, 'Content-Length': size }); fs.createReadStream(file).pipe(answer);
});
await new Promise(ready => server.listen(0, '127.0.0.1', ready));
export const ADDRESS = `http://127.0.0.1:${server.address().port}/${FOLDER}/`;

// Without a graphics chip live 3D runs at a few pictures a second, so most tests use the page's still pictures
const flat = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis'] });
let deep = null;
const withDepth = async () => (deep ||= await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }));
export async function finish() { await flat.close(); if (deep) await deep.close(); server.close(); server.closeAllConnections(); }

export const PHONES = {
  small: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  usual: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  short: { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },      // the same phone with Safari's own bars on it
  android: devices['Pixel 7'],
  sideways: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  mail: { viewport: { width: 390, height: 612 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },      // the same phone inside a mail app: its bar at the top and its buttons at the bottom
  tablet: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  wide: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  laptop: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 }
};

// the five that turn the form on. The address goes nowhere: every test catches what is sent
export const LIVE = { leadEndpoint: 'https://leads.example/new', consentText: 'Consent words for the test.', offerTerms: 'Terms for the test.', offerExpires: '2090-01-31', privacyUrl: 'https://example.com/privacy', price: {}, offerDays: 0, callPromise: '', callHours: null };      // the offer in words: the price has its own tests

// Opens the page. settings: changes to config.js. copy: changes to copy.js.
// words: 'approved' takes the "TO BE CONFIRMED" marker off every line, 'marked' puts it on every line,
// so that the tests give the same answer however many lines have been approved in the real files.
export async function visit({ phone = 'usual', settings = {}, copy = {}, words = 'marked', link = '', depth = false, calm = false, context: given, files = {}, answer = 200, before = null } = {}) {
  const { defaultBrowserType, ...device } = PHONES[phone];
  const context = given || await (depth ? await withDepth() : flat).newContext({ ...device, reducedMotion: calm ? 'reduce' : 'no-preference' });
  const page = await context.newPage(), trouble = [], sent = [];
  page.on('pageerror', e => trouble.push('error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/WebGL|favicon/.test(m.text())) trouble.push('console: ' + m.text()); });
  for (const [file, change] of [['config', settings], ['copy', copy]]) await page.route(`**/js/${file}.js`, r => r.fulfill({ contentType: 'text/javascript', body: `
    import base from './${file}.js?real';
    const mark = ${JSON.stringify(words === 'marked' && file === 'copy' ? 'TO BE CONFIRMED: ' : '')}, asItIs = ${words === 'marked' && file === 'config'};
    const go = (v, k) => typeof v === 'string' ? (asItIs || !v || ['move', 'promise', 'about', 'id', 'shade', 'anytime'].includes(k) ? v : mark + v.replace(/^to be confirmed:\\s*/i, '')) : Array.isArray(v) ? v.map(x => go(x, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, go(x, k)])) : v;
    export default { ...go(base), ...${JSON.stringify(change)} };` }));
  await page.route('https://leads.example/**', r => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    sent.push(JSON.parse(r.request().postData())); return r.fulfill({ status: answer, headers: cors, body: '' });
  });
  for (const [name, body] of Object.entries(files)) await page.route('**/' + name, r => (body === null ? r.abort() : r.fulfill({ contentType: TYPES[name.split('.').pop()], body })));
  if (before) await page.addInitScript(before);      // runs in the page before anything of ours
  await page.goto(ADDRESS + link);
  return { page, context, trouble, sent, close: () => context.close() };
}

/* ---- what a visitor does ---- */
export const shows = (page, where) => page.locator(where).first().isVisible();
export async function openBox(page) { await page.click('#open'); await page.waitForSelector('#ask:visible, #control input', { timeout: 20000 }); await page.waitForTimeout(750); }   // the tag takes no taps while it falls
export async function answer(page, id) { await page.click(`#ask [data-answer="${id}"]`); await page.waitForSelector('#control input', { timeout: 10000 }); await page.waitForTimeout(600); }   // for half a second a second tap on the same spot counts as a double tap
// all the way: the slider to its end, or for the color a tap on one
export const slide = async page => { if (await page.$('#amount')) await page.$eval('#amount', bar => { bar.value = 100; bar.dispatchEvent(new Event('input', { bubbles: true })); }); else await page.$eval('.dabs input[value=bronze]', dab => dab.click()); };
export const say = page => page.$eval('#say', el => el.textContent.trim().replace(/\s+/g, ' '));
export const inHand = page => page.$eval('.tile[aria-pressed=true]', el => el.dataset.f);
export const keys = page => page.locator('#rail .slot.has').count();
export async function earn(page, move) {      // moves a part all the way and waits for its key
  const had = await keys(page);
  if (move && await inHand(page) !== move) await page.click(`[data-f="${move}"]`);
  await page.waitForTimeout(120); await slide(page);
  await page.waitForFunction(n => document.querySelectorAll('#rail .slot.has').length > n, had, { timeout: 8000 });
}
