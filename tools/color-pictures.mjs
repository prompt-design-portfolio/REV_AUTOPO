// Makes the pictures of the colored outside for phones without 3D: node tools/color-pictures.mjs
// One picture for each color in js/copy.js, drawn by the page's own 3D window. Run it again when a color is added or its shade
// changes, then look at them in img/still/color-….webp. Needs Playwright, as the tests do.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { ADDRESS, FOLDER, load, finish } from '../tests/site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const { default: copy } = await load('js/copy.js'), W = 390, H = 500, folder = new URL(`../${FOLDER}/img/still/`, import.meta.url);

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
await page.route('**/make.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><style>html,body{margin:0;height:100%}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas>' }));
await page.goto(ADDRESS + 'make.html');
await page.evaluate(async folder => {
  const { createStage } = await import(folder + 'js/stage/index.js'), s = window.stage = await createStage({ canvas: document.getElementById('c'), quality: 'high', manual: true });
  await s.loadWindow(); s.setInsets({ left: 26, right: 26, top: 34, bottom: 34 }, true); s.showWindow(); s._.advance(.03, 30); s.hold('color'); await new Promise(r => setTimeout(r, 600)); s._.advance(.03, 60); await new Promise(r => setTimeout(r, 400));
}, ADDRESS);
for (const { id, shade } of copy.color.list) {
  const data = await page.evaluate(async shade => {
    const s = window.stage; s.paint(shade); s._.advance(.03, 60);
    const from = document.getElementById('c'), to = document.createElement('canvas'), g = to.getContext('2d'); to.width = 640; to.height = Math.round(640 * from.height / from.width);
    g.drawImage(from, 0, 0, to.width, to.height); g.globalCompositeOperation = 'destination-in';      // the wall fades out into the room on all sides
    for (const [x, y] of [[1, 0], [0, 1]]) { const fade = g.createLinearGradient(0, 0, x * to.width, y * to.height); for (const [at, a] of [[0, 0], [.04, .08], [.17, 1], [.83, 1], [.96, .08], [1, 0]]) fade.addColorStop(at, `rgba(0,0,0,${a})`); g.fillStyle = fade; g.fillRect(0, 0, to.width, to.height); }
    return to.toDataURL('image/webp', .72);
  }, shade);
  const bytes = Buffer.from(data.split(',')[1], 'base64'); fs.writeFileSync(new URL(`color-${id}.webp`, folder), bytes); console.log(id, bytes.length);
}
await browser.close(); await finish();
