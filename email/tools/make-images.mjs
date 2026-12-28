#!/usr/bin/env node
// Makes the pictures in email/images from the gift page's own pictures.
// You only need this if the box, the logo or the approved words change.
//   node email/tools/make-images.mjs      (needs Playwright and ffmpeg)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const here = dirname(fileURLToPath(import.meta.url));
const page = join(here, '../../tc-309937929a42');
const out = join(here, '../images');
const approved = JSON.parse(readFileSync(join(here, '../copy.json'), 'utf8')).approved;
const data = (file, type) => `data:${type};base64,${readFileSync(join(page, file)).toString('base64')}`;
const box = data('img/box.webp', 'image/webp');
const logo = data('img/logo-h.png', 'image/png');
const font = w => `@font-face{font-family:Montserrat;font-weight:${w};src:url(${data(`fonts/montserrat-latin-${w}-normal.woff2`, 'font/woff2')})}`;
const base = `<style>${font(600)}${font(700)}*{box-sizing:border-box;margin:0}body{font-family:Montserrat;overflow:hidden}</style>`;

// the room behind the box on the gift page, fading at the bottom into the navy panel of the email
const gift = `${base}<style>
#room{position:relative;width:600px;height:420px;overflow:hidden;background:
 linear-gradient(180deg,rgba(0,45,97,0) 74%,#002d61 99%),
 radial-gradient(330px 90px at 50% 82%,rgba(36,128,214,.42),transparent),
 radial-gradient(560px 460px at 50% 52%,#1261ae 0,#14599a 24%,#0a3f78 52%,#002d61 86%)}
#box{position:absolute;left:66px;top:-103px;width:468px;transform-origin:50% 80%}
</style><div id="room"><img id="box" src="${box}"></div>`;

const usps = `${base}<style>
#ad{position:relative;width:300px;height:200px;overflow:hidden;background:radial-gradient(230px 200px at 24% 58%,#1261ae 0,#0a3f78 55%,#002d61 100%)}
#ad .box{position:absolute;left:-29px;top:-22px;width:212px}
#ad .logo{position:absolute;right:10px;top:12px;width:142px;padding:7px 9px;border-radius:6px;background:#fff}
#ad .logo img{display:block;width:100%}
#ad p{position:absolute;left:150px;width:142px;top:68px;color:#fff;text-wrap:balance;font:700 20px/1.15 Montserrat}
#ad b{position:absolute;right:10px;bottom:16px;width:142px;height:44px;border-radius:8px;background:#8dc640;color:#002d61;font:700 15px/44px Montserrat;text-align:center}
</style><div id="ad"><img class="box" src="${box}"><div class="logo"><img src="${logo}"></div><p>${approved.line}</p><b>${approved.button}</b></div>`;

const plate = `${base}<style>body{background:transparent}#plate{width:236px;padding:13px 16px;border-radius:8px;background:#fff}#plate img{display:block;width:100%}</style><div id="plate"><img src="${logo}"></div>`;

// the box gives a small knock, like the one on the page when it is tapped: [picture change, how long it shows in ms]
const rest = 'none';
const FRAMES = [
  [rest, 900],
  ['rotate(-1.6deg)', 110], ['rotate(1.5deg)', 110], ['rotate(-.8deg)', 110],
  [rest, 1000]
];

const tmp = mkdtempSync(join(tmpdir(), 'gift-'));
const browser = await chromium.launch();
async function shoot(html, selector, file, scale, options = {}) {
  const p = await browser.newPage({ viewport: { width: 700, height: 500 }, deviceScaleFactor: scale });
  await p.setContent(html);
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); });
  if (options.transform) await p.locator('#box').evaluate((e, t) => { e.style.transform = t; }, options.transform);
  await p.locator(selector).screenshot({ path: file, ...options.shot });
  await p.close();
}
const jpeg = quality => ({ shot: { type: 'jpeg', quality } });
await shoot(gift, '#room', join(out, 'gift.jpg'), 2, jpeg(84));
await shoot(plate, '#plate', join(out, 'logo.png'), 2, { shot: { omitBackground: true } });
await shoot(usps, '#ad', join(out, 'informed-delivery.jpg'), 1, jpeg(95));

let list = '';
for (const [i, [transform, ms]] of FRAMES.entries()) {
  const file = join(tmp, `${i}.png`);
  await shoot(gift, '#room', file, 1, { transform });
  list += `file '${file}'\nduration ${ms / 1000}\n`;
}
await browser.close();
writeFileSync(join(tmp, 'list.txt'), list + `file '${join(tmp, FRAMES.length - 1 + '.png')}'\n`);
// -loop 1 plays it twice, under 5 seconds in all, and then it rests on the closed box
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(tmp, 'list.txt'),
  '-vf', 'split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  '-fps_mode', 'vfr', '-loop', '1', join(out, 'gift.gif')]);
rmSync(tmp, { recursive: true });
for (const f of ['gift.jpg', 'gift.gif', 'logo.png', 'informed-delivery.jpg']) console.log(f, Math.round(statSync(join(out, f)).size / 1024) + ' KB');
