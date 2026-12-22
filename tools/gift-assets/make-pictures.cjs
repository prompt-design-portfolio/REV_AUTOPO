// Makes every picture the page needs from the finished models, using the page's own stage:
// the box picture shown before 3D is ready, the picture version for phones without 3D, and the sharing image.
// Usage: node tools/gift-assets/make-pictures.cjs <site folder> [box|open|features|share ...]
// Needs Node with playwright and sharp available (set NODE_PATH to where they are).
const { chromium } = require('playwright'), sharp = require('sharp'), http = require('http'), fs = require('fs'), path = require('path');
const site = path.resolve(process.argv[2]), only = process.argv.slice(3), want = n => !only.length || only.includes(n);
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const PAGE = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:transparent}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas><script type="module">import{createStage}from"./js/stage/index.js";const s=window.s=await createStage({canvas:document.getElementById("c"),quality:"high",manual:true});await s.loadBox();await s.loadWindow();window.ready=1</script>';
const server = http.createServer((q, a) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/make.html') { a.writeHead(200, { 'content-type': 'text/html' }); return a.end(PAGE); } const f = path.join(site, u); if (!f.startsWith(site) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(a); });
const FEATURES = { open: 1.4, tilt: 1.8, glass: 1.6, lock: 1.0, seal: 1.35, grid: 1.2 }, STEPS = 8, OPEN_STEPS = 20;

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  async function open(w, h, scale) { const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale }); p.on('pageerror', e => console.error(String(e))); await p.goto(base + '/make.html'); await p.waitForFunction('window.ready', null, { timeout: 60000 }); return p; }
  const run = (p, code) => p.evaluate(c => (0, eval)(`(async()=>{${c}})()`), code);
  const shot = (p, clear) => p.screenshot({ omitBackground: !!clear });
  const save = async (buf, name, width, quality) => { const f = path.join(site, 'img', name); fs.mkdirSync(path.dirname(f), { recursive: true }); let s = sharp(buf); if (width) s = s.resize({ width }); await s.webp({ quality, effort: 6, alphaQuality: 90 }).toFile(f); return fs.statSync(f).size; };
  let total = 0;

  if (want('box')) {
    const p = await open(720, 760, 2); await run(p, 's._.cutout(true);s.setInsets({});s.showGift();s._.advance(1/60,2)');
    console.log('box picture', await save(await shot(p, true), 'box.webp', 900, 80));
    await run(p, 's.showWindow();s._.advance(1/60,2)'); console.log('window picture', await save(await shot(p, true), 'window-still.webp', 560, 72)); await p.close();
  }
  if (want('open') || want('features')) {
    const W = 390, H = 500, p = await open(W, H, 2), file = path.join(site, 'img/still/set.json'), set = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}; Object.assign(set, { w: W * 2, h: H * 2, open: OPEN_STEPS }); set.features ||= {}; set.spots ||= {}; set.labels ||= {};
    const put = async (name, q = 66) => (total += await save(await shot(p), `still/${name}.webp`, 640, q));
    await run(p, 's.setInsets({});s.showGift();s._.advance(1/60,2)'); await put('gift', 76);
    if (want('open')) { await run(p, 's.open();s._.advance(1/60,57)'); for (let i = 0; i < OPEN_STEPS; i++) { await put('open-' + String(i).padStart(2, '0'), 56); await run(p, `s._.advance(${1.45 / OPEN_STEPS / 4},4)`); } }
    await run(p, 's.showWindow();s._.advance(1/60,4)'); await put('window', 76);
    if (want('features')) for (const [f, dur] of Object.entries(FEATURES)) {
      await run(p, `window.lab={};window.off&&off();window.off=s.on("label",l=>{if(l.show)lab[l.id]=[l.x/${W},l.y/${H}]});window.spot=null;s.showWindow();s.play("${f}").then(q=>spot=[q.x/${W},q.y/${H}]);await 0;s._.advance(1/60,Math.round(.45*60))`);
      for (let i = 0; i < STEPS; i++) { await put(`${f}-${String(i).padStart(2, '0')}`); await run(p, `s._.advance(${(dur - .45) / (STEPS - 1) / 6},6)`); }
      await run(p, 's._.advance(1/60,20)'); const r = await p.evaluate('({spot,lab})'), round = a => a.map(v => +v.toFixed(3)); set.features[f] = STEPS; if (r.spot) set.spots[f] = round(r.spot); for (const k in r.lab) set.labels[k] = round(r.lab[k]);
    }
    fs.writeFileSync(file, JSON.stringify(set)); console.log('picture version, total', total); await p.close();
  }
  if (want('share')) {
    const p = await open(1200, 630, 2); await run(p, 's.setInsets({left:40,right:560,top:20,bottom:20});s.showGift();s._.advance(1/60,2)'); const back = await shot(p);
    const words = Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg"><g font-family="Montserrat" font-weight="700" fill="#fff"><text x="668" y="286" font-size="58">A gift for</text><text x="668" y="354" font-size="58">your home</text></g></svg>`);
    const logo = path.join(site, 'img/logo-h.png'), layers = [{ input: await sharp(words).png().toBuffer() }];
    if (fs.existsSync(logo)) { const l = await sharp(logo).resize({ width: 300 }).toBuffer({ resolveWithObject: true }), pw = l.info.width + 40, ph = l.info.height + 32; layers.push({ input: Buffer.from(`<svg width="${pw}" height="${ph}"><rect width="${pw}" height="${ph}" rx="12" fill="#fff"/></svg>`), left: 668, top: 400 }, { input: l.data, left: 688, top: 416 }); }
    await sharp(await sharp(back).resize(1200, 630).toBuffer()).composite(layers).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(site, 'img/share.jpg')); console.log('sharing image', fs.statSync(path.join(site, 'img/share.jpg')).size); await p.close();
  }
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
