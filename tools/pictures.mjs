// Makes the pictures for phones without 3D from the page's own 3D window: node tools/pictures.mjs [folder] [name ...]
// Run it again when a color, a shade, a scene or the window itself changes, then look at the pictures in img/still/.
// With names (window, opening, open, drafts-seal, color, yours, homes ...) it makes only those. The closed box, gift.webp, is not made here.
// Needs Playwright, as the tests do, and Python with Pillow.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADDRESS, FOLDER, load, finish } from '../tests/site.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const { default: copy } = await load('js/copy.js'), { cures } = await load('js/cures.js'), { flow } = await load('js/stage/trouble.js'), W = 390, H = 500, WIDE = 600, only = process.argv.slice(2);
const folder = fileURLToPath(new URL(`../${FOLDER}/img/still/`, import.meta.url)), raw = fs.mkdtempSync(path.join(os.tmpdir(), 'stills-'));

// Each is taken 1.25 seconds after its part arrives, once the light that then passes over the glass is gone.
// how many pictures for the way of each part, and what a visitor sees in addition to the plain window: their trouble, or their weather
const STEPS = { open: 11, tilt: 12, glass: 11, lock: 9, seal: 10, grid: 9 };
const SEES = { drafts: ['seal', 'lock'], noise: ['seal', 'glass'], clean: ['tilt'], fogged: ['glass'] };
// the opening has light in the air, so it keeps its room. SPREAD times as much of it as of the window, and it fades out far from the box
const OPENING = 20, SPREAD = 1.4, FILM = 820;
const jobs = [['window'], ...Object.keys(STEPS).map(f => [f, f]), ...Object.entries(SEES).flatMap(([id, parts]) => parts.map(f => [`${id}-${f}`, f, id])), ['color', 'color'], ['yours', 'color']].filter(([name]) => !only.length || only.includes(name));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const file = path.join(folder, 'set.json'), set = JSON.parse(fs.readFileSync(file, 'utf8')); set.sees ||= {}; set.tags ||= {};
async function make(list) {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 }); page.setDefaultTimeout(120000);
  page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
  await page.route('**/make.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><style>html,body{margin:0;height:100%;background:transparent}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas>' }));
  await page.goto(ADDRESS + 'make.html');
  await page.evaluate(async folder => {
    const { createStage } = await import(folder + 'js/stage/index.js'), s = window.stage = await createStage({ canvas: document.getElementById('c'), quality: 'high', manual: true }); s._.stay = true;      // these are of the window alone
    window.tags = {}; s.on('label', l => { if (l.show) tags[l.id] = [l.x / innerWidth, l.y / innerHeight]; }); window.go = (dt, n) => s._.advance(dt, n);
    await s.loadWindow(); s.setInsets({}, true); s.showWindow(); go(.03, 30); await s.trouble('', true); s.hold('color'); await new Promise(r => setTimeout(r, 700)); await s.rest(); go(.03, 60);
    s._.win.trouble.baked = true;      // what moves is drawn over the pictures by js/stage/weather.js
  }, ADDRESS);
  const shot = async name => { fs.writeFileSync(path.join(raw, name + '.png'), await page.screenshot({ omitBackground: true })); };
  for (const [name, part, id = ''] of list) {
    const yard = part === 'color';
    await page.evaluate(async ({ part, id, yard, well }) => {
      const s = window.stage; s.setInsets(yard ? { left: 26, right: 26, top: 34, bottom: 34 } : {}, true); s._.cutout(!yard); s.showWindow(); await s.trouble(id, well, id && 'x');      // a part that does not put it right comes after the one that does: only the weather is left
      await new Promise(r => setTimeout(r, 500));
      if (part) s.hold(part, 0); await new Promise(r => setTimeout(r, 60)); go(.03, 80); window.tags = {}; go(.03, 1);
    }, { part, id, yard, well: !!id && !cures(id, part) });
    if (id && cures(id, part) && await page.evaluate(() => !!tags.trouble)) set.tags[id] = (await page.evaluate(() => tags.trouble)).map(v => +v.toFixed(3));
    // the way of the air through the gap, as places on this picture
    if (part === 'seal' && ['drafts', 'noise'].includes(id)) {
      const points = [0, 1].map(high => [-1, 0, 1].map(across => Array.from({ length: 9 }, (_, i) => flow(across, i / 8, high, 1))));
      (set.way ||= {})[id] = await page.evaluate(p => p.map(a => a.map(b => b.map(([x, y, z]) => { const q = stage._.rig.project({ x, y, z }); return [+(q.x / innerWidth).toFixed(3), +(q.y / innerHeight).toFixed(3)]; }))), points);
    }
    if (!part) await shot(name);
    // Make it yours: for each color the window without bars, and every grid by itself. A grid is what is different from the window without one
    else if (name === 'yours') for (const c of copy.color.list) {
      for (const [p, s] of [['none', ''], ...copy.yours.patterns.filter(p => p.id !== 'none').flatMap(p => copy.yours.styles.map(s => [p.id, s.id]))]) {
        await page.evaluate(async ([shade, p, s]) => { stage.paint(shade); stage.grid(p, s); await new Promise(r => setTimeout(r, 60)); go(.03, 40); }, [c.shade, p, s]); await shot(p === 'none' ? `bare-${c.id}` : `bars-${p}-${s}-${c.id}`);
      }
      await page.evaluate(() => stage.grid());
    }
    else if (yard) for (const c of copy.color.list) { await page.evaluate(shade => { stage.paint(shade); go(.03, 60); }, c.shade); await shot(`color-${c.id}`); }
    else {
      for (let i = 0; i < STEPS[part]; i++) { await page.evaluate(x => { stage.drive(x); go(1 / 60, 75); }, i / (STEPS[part] - 1)); await shot(`${name}-${String(i).padStart(2, '0')}`); }
      if (id) set.sees[id] = { ...set.sees[id], [part]: STEPS[part] }; else set.features[part] = STEPS[part];
    }
    console.log(name);
  }
  await page.close();
}
async function opening() {
  const page = await browser.newPage({ viewport: { width: W * SPREAD, height: H * SPREAD }, deviceScaleFactor: 2 }); page.setDefaultTimeout(120000);
  await page.route('**/make.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><style>html,body{margin:0;height:100%}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas>' })); await page.goto(ADDRESS + 'make.html');
  await page.evaluate(async ([folder, k, x, y]) => {
    const { createStage } = await import(folder + 'js/stage/index.js'), s = window.stage = await createStage({ canvas: document.getElementById('c'), quality: 'high', manual: true }), cam = s._.rig.cam; window.go = (dt, n) => s._.advance(dt, n);
    cam.fov = 2 * Math.atan(k * Math.tan(cam.fov * Math.PI / 360)) * 180 / Math.PI; cam.updateProjectionMatrix();      // the box keeps its size, with more room around it
    await s.loadBox(); await s.loadWindow(); s.setInsets({ left: x, right: x, top: y, bottom: y }); s.showGift(); go(1 / 60, 2); s.open(); go(1 / 60, 57);
  }, [ADDRESS, SPREAD, W * (SPREAD - 1) / 2, H * (SPREAD - 1) / 2]);
  for (let i = 0; i < OPENING; i++) { fs.writeFileSync(path.join(raw, `gift-${String(i).padStart(2, '0')}.png`), await page.screenshot()); await page.evaluate(n => go(1.45 / n / 4, 4), OPENING); }
  set.open = OPENING; set.spread = SPREAD; await page.close(); console.log('opening');
}
// The whole house: for each home one picture with white windows without bars, and thin layers that say where the frames and the bars are. The
// page paints those in their color (js/stage/pictures.js). What is paint is found by comparing white windows with dark ones
async function homes() {
  const page = await browser.newPage({ viewport: { width: 640, height: 520 }, deviceScaleFactor: 2 }); page.setDefaultTimeout(120000); page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
  await page.route('**/make.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><style>html,body{margin:0;height:100%;background:#4a5438}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas>' })); await page.goto(ADDRESS + 'make.html');
  await page.evaluate(async folder => {
    const { createStage } = await import(folder + 'js/stage/index.js'), s = window.stage = await createStage({ canvas: document.getElementById('c'), quality: 'high', manual: true }); window.nap = ms => new Promise(r => setTimeout(r, ms)); window.go = (dt, n) => s._.advance(dt, n);
    await s.loadWindow(); s.setInsets({ left: 58, right: 58, top: 62, bottom: 58 }, true); s.showWindow(); go(.03, 30); s.hold('color'); while (!s._.whole?.ready('gray')) await nap(100); s.paint('#f2f1ed'); go(.05, 20); await nap(200); go(.05, 90);
  }, ADDRESS);
  set.homes = {};
  for (const id of Object.keys(copy.color.houses)) {
    set.homes[id] = await page.evaluate(async id => { const s = window.stage, w = s._.whole; await w.make(id); s.build(id); await nap(300); go(.05, 60); w.lights(true, true); const all = w.shot().points.map(([x, y, z]) => s._.rig.project({ x, y, z })), xs = all.map(p => p.x / innerWidth), ys = all.map(p => p.y / innerHeight); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => +v.toFixed(3)); }, id);
    for (const p of ['none', '', 'colonial', 'prairie', 'french']) for (const shade of ['#f2f1ed', '#161616']) { await page.evaluate(([p, shade]) => { const w = window.stage._.whole; w.paint(shade, true); w.grid(p, true); w.u.uTime.value = 0; go(.01, 1); }, [p, shade]); fs.writeFileSync(path.join(raw, `home_${id}_${p || 'own'}_${shade === '#161616' ? 'dark' : 'white'}.png`), await page.screenshot()); }
    console.log('home ' + id);
  }
  await page.close();
}
// two at a time: more would only wait for each other
const half = jobs.filter((_, i) => i % 2), rest = jobs.filter((_, i) => i % 2 === 0); await Promise.all([rest.length && make(rest), Promise.all([half.length && make(half)]).then(() => (!only.length || only.includes('opening')) && opening())]); if (!only.length || only.includes('homes')) await homes();
await browser.close(); await finish();
execFileSync('python3', ['-I', '-c', `
import sys, os
from PIL import Image, ImageChops, ImageFilter, ImageStat
raw, out, wide, film = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
def paint(name):      # how much of each point is paint: all of it, where dark paint makes it as dark as it can
    white, dark = [Image.open(os.path.join(raw, name + k + '.png')).convert('RGB') for k in ('_white', '_dark')]; w, d = white.convert('L'), dark.convert('L'); far = ImageChops.subtract(w, d)
    return white, Image.merge('L', [Image.frombytes('L', w.size, bytes(0 if f < 6 else min(255, int(f * 255 / (max(1, v) * .80))) for f, v in zip(far.tobytes(), w.tobytes())))])
def layer(white, mask, name):
    im = Image.new('RGB', white.size, tuple(int(v) for v in ImageStat.Stat(white, mask).mean)); mask = mask.point(lambda v: 0 if v < 16 else v); im.putalpha(mask)      # one color, as light as white paint is there on the whole
    im.resize((920, round(920 * im.height / im.width)), Image.LANCZOS).save(os.path.join(out, '..', 'home', name + '.webp'), quality=20, alpha_quality=45, method=6)
os.makedirs(os.path.join(out, '..', 'home'), exist_ok=True)
for f in sorted(os.listdir(raw)):
    if not f.startswith('home_') or not f.endswith('_none_white.png'): continue
    id = f.split('_')[1]; white, frames = paint(f'home_{id}_none'); white.resize((920, round(920 * white.height / white.width)), Image.LANCZOS).save(os.path.join(out, '..', 'home', id + '.webp'), quality=36, method=6); layer(white, frames, id + '-frames')
    for p in ('own', 'colonial', 'prairie', 'french'): im, mask = paint(f'home_{id}_{p}'); layer(im, ImageChops.subtract(mask, frames), f'{id}-{p}')
for f in sorted(os.listdir(raw)):
    if f.startswith('home_'): continue
    im = Image.open(os.path.join(raw, f)).convert('RGBA')
    if f.startswith('gift-'):
        im.convert('RGB').resize((film, round(film * im.height / im.width)), Image.LANCZOS).save(os.path.join(out, f[:-4] + '.webp'), quality=44, method=6); continue
    if f.startswith('bars-'):      # only the bars and their shadow, a pixel wider than they are. The rest is clear
        bare = Image.open(os.path.join(raw, 'bare-' + f.rsplit('-', 1)[1])).convert('RGB'); far = ImageChops.difference(im.convert('RGB'), bare); r, g, b = far.split()
        im.putalpha(ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 255 if v > 5 else 0).filter(ImageFilter.MaxFilter(3)))
    im = im.resize((wide, round(wide * im.height / im.width)), Image.LANCZOS)
    if '-color' in f or f.startswith(('color-', 'bare-')):      # the wall fades out into the room on all sides
        w, h = im.size; stops = [(0, 0), (.04, .08), (.17, 1), (.83, 1), (.96, .08), (1, 0)]
        def fade(n):
            row = []
            for i in range(n):
                t = i / (n - 1)
                for (a, x), (b, y) in zip(stops, stops[1:]):
                    if a <= t <= b: row.append(round(255 * (x + (y - x) * (t - a) / (b - a)))); break
            return row
        across = Image.new('L', (w, 1)); across.putdata(fade(w)); down = Image.new('L', (1, h)); down.putdata(fade(h))
        im.putalpha(ImageChops.multiply(im.getchannel('A'), ImageChops.multiply(across.resize((w, h)), down.resize((w, h)))))
    im.save(os.path.join(out, f[:-4] + '.webp'), quality=50 if f.startswith('bars-') else 40 if f.startswith('drafts-') else 53, alpha_quality=60 if f.startswith('bars-') else 86, method=6)
`, raw, folder, String(WIDE), String(FILM)]);
fs.rmSync(raw, { recursive: true }); fs.writeFileSync(file, JSON.stringify(set));
console.log('all pictures', fs.readdirSync(folder).filter(f => f.endsWith('.webp')).reduce((n, f) => n + fs.statSync(path.join(folder, f)).size, 0), 'bytes');
