// Makes every picture the page needs from the finished models, using the page's own stage:
// the box picture shown before 3D is ready, the picture version for phones without 3D, and the sharing image.
// Usage: node tools/gift-assets/make-pictures.cjs <site folder> [box|open|features|share ...]
// Needs Node with playwright and sharp available (set NODE_PATH to where they are).
const { chromium } = require('playwright'), sharp = require('sharp'), http = require('http'), fs = require('fs'), path = require('path');
const site = path.resolve(process.argv[2]), only = process.argv.slice(3), want = n => !only.length || only.includes(n);
const TYPES = { '.woff2': 'font/woff2', '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const PAGE = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:transparent}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id="c"></canvas><script type="module">import{createStage}from"./js/stage/index.js";const s=window.s=await createStage({canvas:document.getElementById("c"),quality:"high",manual:true});await s.loadBox();await s.loadWindow();window.ready=1</script>';
const server = http.createServer((q, a) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/make.html') { a.writeHead(200, { 'content-type': 'text/html' }); return a.end(PAGE); } const f = path.join(site, u); if (!f.startsWith(site) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { a.writeHead(404); return a.end(); } a.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(a); });
const FEATURES = { open: 11, tilt: 12, glass: 11, lock: 9, seal: 10, grid: 9 }, OPEN_STEPS = 20;      // how many pictures for each part's way

(async () => {
  await new Promise(r => server.listen(0, r)); const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  async function open(w, h, scale) { const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale }); p.on('pageerror', e => console.error(String(e))); await p.goto(base + '/make.html'); await p.waitForFunction('window.ready', null, { timeout: 60000 }); return p; }
  const run = (p, code) => p.evaluate(c => (0, eval)(`(async()=>{${c}})()`), code);
  const shot = (p, clear) => p.screenshot({ omitBackground: !!clear });
  const save = async (buf, name, width, quality) => { const f = path.join(site, 'img', name); fs.mkdirSync(path.dirname(f), { recursive: true }); let s = sharp(buf); if (width) s = s.resize({ width }); await s.webp({ quality, effort: 6, alphaQuality: 90 }).toFile(f); return fs.statSync(f).size; };
  let total = 0;

  if (want('box')) {
    // The box stands exactly where it will stand on a phone (390 x 844), drawn on a canvas 1.3 times larger so its shadow can fade out.
    // The page shows this picture 1.3 times larger than the space, which lands it on the live box.
    const K = 1.3, W = 390, H = 844, top = 88, bottom = 249, sx = W * (K - 1) / 2, sy = H * (K - 1) / 2, p = await open(Math.round(W * K), Math.round(H * K), 3);
    await run(p, `s._.rig.cam.fov=2*Math.atan(${K}*Math.tan(s._.rig.cam.fov*Math.PI/360))*180/Math.PI;s._.cutout(true);s.setInsets({left:${sx},right:${sx},top:${top + sy},bottom:${bottom + sy}});s.showGift();s._.advance(1/60,1);s._.gift.seam.group.visible=false;s._.draw()`);
    const r = await p.evaluate('(()=>{const g=s._.shots.gift(),q=g.points.map(a=>s._.rig.project({x:a[0],y:a[1],z:a[2]})),x=q.map(a=>a.x),y=q.map(a=>a.y),l=Math.min(...x),t=Math.min(...y),w=Math.max(...x)-l,h=Math.max(...y)-t;return{l,t,w,h,m:g.margin}})()');
    const w = r.w / r.m * K, h = r.h / r.m * K, left = Math.max(0, r.l + r.w / 2 - w / 2), cut = { left: Math.round(left * 3), top: Math.round((r.t + r.h / 2 - h / 2) * 3), width: Math.round(Math.min(W * K - left, w) * 3), height: Math.round(h * 3) };
    const soft = Buffer.from(`<svg width="${cut.width}" height="${cut.height}"><defs><filter id="b"><feGaussianBlur stdDeviation="26"/></filter></defs><rect x="56" y="20" width="${cut.width - 112}" height="${cut.height - 90}" rx="60" fill="#fff" filter="url(#b)"/></svg>`);
    console.log('box picture', cut, await save(await sharp(await sharp(await shot(p, true)).extract(cut).toBuffer()).composite([{ input: soft, blend: 'dest-in' }]).png().toBuffer(), 'box.webp', 1000, 80));
    await run(p, 's._.cutout(true);s.setInsets({});s.showWindow();s._.advance(1/60,2)'); console.log('window picture', await save(await sharp(await shot(p, true)).composite([{ input: Buffer.from('<svg width="1521" height="3291"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".13" stop-color="#fff"/><stop offset=".87" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>'), blend: 'dest-in' }]).png().toBuffer(), 'window-still.webp', 560, 72)); await p.close();
  }
  if (want('open') || want('features')) {
    const W = 390, H = 500, p = await open(W, H, 2), file = path.join(site, 'img/still/set.json'), set = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}; Object.assign(set, { w: W * 2, h: H * 2, open: OPEN_STEPS }); set.features ||= {}; delete set.spots; set.paths ||= {}; set.labels ||= {};
    // The box, the window and the features are cut out, so they stand in the page's own room. The opening has light in the air, so those keep their room and fade at the edges.
    const fade = Buffer.from(`<svg width="${W * 2}" height="${H * 2}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".14" stop-color="#fff"/><stop offset=".84" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
    const put = async (name, q = 66, clear = true) => { let b = await shot(p, true); if (!clear) b = await sharp(b).ensureAlpha().composite([{ input: fade, blend: 'dest-in' }]).png().toBuffer(); total += await save(b, `still/${name}.webp`, 640, q); };
    const cut = on => run(p, `s._.cutout(${on});s._.gift.seam.group.visible=${!on};s._.draw()`);
    if (want('open')) {
      await run(p, 's.setInsets({});s.showGift();s._.advance(1/60,2)'); await cut(true); await put('gift', 74); await cut(false);
      await run(p, 's.open();s._.advance(1/60,57)'); for (let i = 0; i < OPEN_STEPS; i++) { await put('gift-' + String(i).padStart(2, '0'), 52, false); await run(p, `s._.advance(${1.45 / OPEN_STEPS / 4},4)`); }
    }
    await run(p, 's._.cutout(true);s.setInsets({});s.showWindow();s._.advance(1/60,4)'); await put('window', 74);
    // every part as it stands while a hand moves it from one end to the other, and the way its handle takes over the picture
    if (want('features')) for (const [f, steps] of Object.entries(FEATURES)) {
      await run(p, `window.lab={};window.off&&off();window.off=s.on("label",l=>{if(l.show)lab[l.id]=[l.x/${W},l.y/${H}]});s.showWindow();s.hold("${f}",0);await 0;s._.advance(1/60,60)`);
      const way = await p.evaluate('s.path()');
      for (let i = 0; i < steps; i++) { await run(p, `s.drive(${i / (steps - 1)});s._.advance(1/60,45)`); await put(`${f}-${String(i).padStart(2, '0')}`, 60); }
      const lab = await p.evaluate('lab'), round = a => a.map(v => +v.toFixed(3)); set.features[f] = steps; set.paths[f] = way.map(q => round([q.x / W, q.y / H])); for (const k in lab) set.labels[k] = round(lab[k]);
    }
    fs.writeFileSync(file, JSON.stringify(set)); console.log('picture version, total', total); await p.close();
  }
  if (want('share')) {
    const p = await open(1200, 630, 2); await run(p, 's.setInsets({left:40,right:560,top:20,bottom:20});s.showGift();s._.advance(1/60,2)');
    await p.addStyleTag({ content: '@font-face{font-family:M;font-weight:700;src:url(fonts/montserrat-latin-700-normal.woff2)}#w{position:fixed;left:668px;top:206px;color:#fff;font:700 66px/1.12 M;letter-spacing:-.01em}#w span{display:inline-block;margin-top:30px;padding:16px 20px;border-radius:12px;background:#fff;line-height:0}#w img{width:300px}' });
    await p.evaluate('(async()=>{document.body.insertAdjacentHTML("beforeend","<div id=w>A gift for<br>your home<br><span><img src=img/logo-h.png></span></div>");await document.fonts.load("700 66px M");await document.querySelector("#w img").decode()})()');
    await sharp(await shot(p)).resize(1200, 630).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(site, 'img/share.jpg')); console.log('sharing image', fs.statSync(path.join(site, 'img/share.jpg')).size); await p.close();
  }
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
