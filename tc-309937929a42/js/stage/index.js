// The 3D stage: loads the models, runs the opening, lets a hand move the parts, and draws only when something moves.
import {
  WebGLRenderer, Scene, Group, Mesh, Box3, Color, Vector2, Vector3, Raycaster, TextureLoader, SRGBColorSpace, NoColorSpace, NeutralToneMapping, PCFShadowMap,
  RepeatWrapping, PlaneGeometry, MeshBasicMaterial, GLTFLoader, MeshoptDecoder
} from '../../vendor/three.js';
import { clamp, lerp, part, smooth, ease, ring, fall, carry, Tracks } from './motion.js';
import { CameraRig, corners } from './camera.js';
import { Paper, paperCount } from './paper.js';
import { LABELS, listen, words } from './parts.js';
import * as look from './look.js';
import { cures } from '../cures.js';
import { makeOutlook, makeHouse, HOUSES } from './house.js';

const LEVELS = ['low', 'mid', 'high'];
const SETTINGS = {
  high: { ratio: 2, shadow: 2048, bias: .0025, cast: true },
  mid: { ratio: 1.5, shadow: 1024, bias: .004, cast: true },
  low: { ratio: 1.15, shadow: 0, cast: false }
};
const here = path => new URL('../../' + path, import.meta.url).href;
const HIT = 1.10, HOLD = .60, MAX_HOLDS = 4;

function guessLevel() {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory;      // iPhones do not say how much memory they have
  if (mem) return mem <= 3 ? 'low' : mem <= 4 ? 'mid' : 'high';
  return cores <= 6 && (window.devicePixelRatio || 1) < 2.6 ? 'mid' : 'high';
}

export async function createStage({ canvas, reducedMotion = false, quality = 'auto', manual = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: manual, stencil: false, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.setClearColor(0x002d61, 1);

  const listeners = {};
  const emit = (name, data = {}) => (listeners[name] || []).forEach(fn => fn(data));
  const cue = (name, opts = {}) => emit('cue', { name, ...opts });

  let level = quality === 'auto' ? guessLevel() : quality;
  const scene = new Scene(), rig = new CameraRig(), room = look.makeRoom(), key = look.makeKey();
  const halo = look.makeHalo(3.2), beam = look.makeBeam(), veil = look.makeVeil();
  rig.still = reducedMotion; scene.add(room.wall, room.floor, room.cast, key, key.target, halo.mesh, beam.mesh, veil.mesh);
  key.target.position.set(0, .5, 0);
  halo.mesh.visible = beam.mesh.visible = false;

  const env = { gift: null, day: null, night: null };
  const lightRooms = which => {
    if (which !== 'day') { env.gift?.dispose(); env.gift = look.bakeStudio(renderer, look.giftStudio(), .035); }
    if (which !== 'gift') { env.day?.dispose(); env.day = look.bakeStudio(renderer, look.daylightStudio(), .02); env.night?.dispose(); env.night = look.bakeStudio(renderer, look.nightStudio(), .02); }
  };
  lightRooms('gift');
  scene.environment = env.gift.texture;

  /* ---------- loading ---------- */
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const pics = new TextureLoader();
  const picture = async (path, colour = false, repeat = 0) => {
    const t = await pics.loadAsync(here(path)); t.colorSpace = colour ? SRGBColorSpace : NoColorSpace; t.flipY = false; t.anisotropy = 4;
    if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.setScalar(repeat); }
    return t;
  };
  const optional = p => p.catch(() => null);
  function dress(root, mats) {
    const nodes = {};
    root.traverse(o => {
      if (o.name && !nodes[o.name]) nodes[o.name] = o;
      if (!o.isMesh) return;
      const name = o.material.name; if (o.geometry.attributes.uv1 === undefined && o.geometry.attributes.uv2) o.geometry.setAttribute('uv1', o.geometry.attributes.uv2);
      if (mats[name]) o.material = mats[name];
      const clear = name === 'glass' || name === 'lowe';
      o.castShadow = !clear && name !== 'string'; o.receiveShadow = !clear;
      if (clear) { o.renderOrder = 5; look.markOutline(o.geometry); }
      o.material.name = name;
    });
    return nodes;
  }
  const keyOf = (mesh, name, i = 0) => {     // shape key -> setter
    const list = []; mesh?.traverse(o => { if (o.isMesh && o.morphTargetInfluences) { const k = o.morphTargetDictionary?.[name] ?? i; if (k < o.morphTargetInfluences.length) list.push([o.morphTargetInfluences, k]); } });
    return v => list.forEach(([a, k]) => (a[k] = v));
  };

  const gift = { ready: false, root: null }, win = { ready: false, root: null, all: new Box3(new Vector3(-.4, 0, -.12), new Vector3(.4, 1.224, .055)) };      // its size, until the model says so itself
  let still = null; const STILL = 2.46;                // a picture of the window, for a slow connection, and how tall it is: the window fills half of it and stands .319 up
  const paper = new Paper(...paperCount(level)); paper.addTo(scene);

  // a download that fails is tried once more after a second. If that fails too, the next call starts afresh
  const loads = {};
  const load = (name, work) => loads[name] ||= work().catch(() => new Promise(r => setTimeout(r, 1000)).then(work)).then(() => timed).catch(e => { loads[name] = null; throw e; });
  function loadBox() {
    return load('box', async () => {
      const [gltf, ao, linen, rough, tag, weave] = await Promise.all([
        loader.loadAsync(here('models/gift.glb')), optional(picture('textures/gift-ao.webp')), optional(picture('textures/linen-n.webp', false, 1 / .18)),
        optional(picture('textures/linen-r.webp', false, 1 / .18)), optional(picture('textures/tag.webp', true)), optional(picture('textures/satin-n.webp', false, 1 / .056))
      ]);
      if (ao) ao.channel = 1;
      const mats = look.giftMaterials({ ao, paperNormal: linen, paperRough: rough, satinNormal: weave, tag });
      const n = dress(gltf.scene, mats);
      Object.assign(gift, { ready: true, root: new Group(), n, mats, box: new Box3(), casts: [] }); gltf.scene.traverse(o => { if (o.castShadow) gift.casts.push(o); });
      gift.root.add(gltf.scene); scene.add(gift.root);
      // drawn in a fixed order: walls, then the light, then the lid, so the light never cuts a hard line across the lid as it flies
      Object.values(mats).forEach(m => (m.transparent = true)); gltf.scene.traverse(o => { if (o.isMesh) o.renderOrder = 1; }); n.lid.traverse(o => { if (o.isMesh) o.renderOrder = 17; });
      gift.base = new Box3().setFromObject(n.box_base || gltf.scene);
      gift.lidY = n.lid.position.y; gift.lidX = n.lid.position.x; gift.lidZ = n.lid.position.z;
      gift.all = new Box3().setFromObject(gltf.scene);
      const w = gift.base.max.x - gift.base.min.x, wallTop = new Box3().setFromObject(n.wall_front).max.y;
      gift.half = w / 2; gift.tall = wallTop; gift.bottom = new Box3().setFromObject(n.lid).min.y;
      gift.seam = look.makeSeam(w + .03, w + .03, gift.bottomSeam ?? seamHeight()); gift.root.add(gift.seam.group);
      gift.release = keyOf(n.bow, 'release'); gift.sway = [keyOf(n.tail_L, 'sway', 1), keyOf(n.tail_R, 'sway', 1)]; gift.tails = [keyOf(n.tail_L, 'release'), keyOf(n.tail_R, 'release')];
      gift.root.visible = false;
      pics.loadAsync(here('img/window-still.webp')).then(t => {
        t.colorSpace = SRGBColorSpace;
        const mat = new MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false });
        mat.onBeforeCompile = c => {      // the picture ends in the middle of its floor shadow: fade both sides
          c.fragmentShader = c.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= smoothstep(0.0, .13, vMapUv.x) * (1.0 - smoothstep(.87, 1.0, vMapUv.x));');
        };
        still = new Mesh(new PlaneGeometry(1, 1).translate(0, .5 - .319, 0), mat);
        still.visible = false; still.renderOrder = 2; still.scale.set(STILL * t.image.width / t.image.height, STILL, 1); scene.add(still);
        if (mode === 'window' && !win.ready) { standIn(); invalidate(); }      // it was needed before it came
      }, () => {});
      invalidate();
    });
  }
  const seamHeight = () => { const b = new Box3(); gift.n.lid.children.concat(gift.n.lid.isMesh ? [] : []); b.setFromObject(gift.n.rib_lid || gift.n.lid); return clamp(b.min.y, .2, gift.tall); };
  function loadWindow() {
    return load('window', async () => {
      const [gltf, ao] = await Promise.all([loader.loadAsync(here('models/window.glb')), optional(picture('textures/window-ao.webp'))]);
      if (ao) ao.channel = 1;
      const paint = look.coat(), mats = look.windowMaterials({ ao, paint }), n = dress(gltf.scene, mats);
      gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (['vinyl', 'vinyl_bead', 'grid'].includes(o.material?.name)) look.markRest(o, o.name.startsWith('lower') ? .008 : o.name.startsWith('upper') ? -.058 : -.025); });
      const root = new Group(); root.add(gltf.scene); root.visible = false; scene.add(root);
      win.outlook = makeOutlook(); win.outlook.mesh.raycast = () => {}; root.add(win.outlook.mesh); lookOut('summer', true); scenery('room').then(t => { win.outlook.u.uIn.value = t; invalidate(); });
      const box = o => new Box3().setFromObject(o);
      const low = box(n.sash_lower), up = box(n.sash_upper), all = box(gltf.scene);
      const rest = {}; for (const k of ['sash_lower', 'sash_upper', 'igu', 'latch_L', 'latch_R', 'lower_glass_outer', 'lower_lowe', 'lower_spacer', 'lower_glass_inner']) if (n[k]) rest[k] = n[k].position.clone();
      // how far each part may go: written on the model when it was built, so new dimensions need no change here
      const can = { openTravel: .364, leverOpen: 1.885, latchSlide: .0176, tiltMax: .8727, ...(n.win?.userData || {}) };
      // the band of light that wipes the grid travels just past both ends of the bars
      const sweep = [9, -9]; n.upper_grid?.traverse(o => { const p = o.geometry?.attributes.position; for (let i = 0; i < (p?.count || 0); i++) { const d = p.getX(i) * .8 + p.getY(i) * .6; sweep[0] = Math.min(sweep[0], d - .02); sweep[1] = Math.max(sweep[1], d + .08); } });
      Object.assign(win, { root, n, mats, paint, sweep, dusk: look.duskFor(mats), low, up, all, rest, can, squash: keyOf(n.bulb_seal, 'squash'), travel: can.openTravel, lean: Math.min(.80, can.tiltMax - .06), line: look.makeLine((low.max.x - low.min.x) * 1.0) });
      win.line.mesh.position.set((low.min.x + low.max.x) / 2, low.min.y + .012, low.max.z + .004); root.add(win.line.mesh);
      lightRooms('day');
      if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(root, rig.cam, scene).catch(() => {}); else renderer.compile(root, rig.cam, scene);
      Object.values(mats).forEach(m => m.aoMap && renderer.initTexture(m.aoMap));
      warm = true; win.ready = true; emit('windowReady'); if (mode === 'window') ail(); if (mode === 'window') showWindow(); invalidate();      // its picture was standing in for it
    });
  }

  /* ---------- around the window: the view, the wall of the house, and the trouble the visitor named ---------- */
  const views = {}, scenery = name => (views[name] ||= picture(`img/view/${name}.webp`).then(t => { t.flipY = true; t.needsUpdate = true; return t; }).catch(() => { views[name] = null; return null; }));
  let outside = '', house = 'gray', furnished = null;
  async function lookOut(name, now) {
    if (outside === name || !win.outlook) return; outside = name; const t = await scenery(name), u = win.outlook.u;      // no window yet: it asks again when it is there
    if (!t || !u || outside !== name) return;
    u.uFrom.value = u.uOut.value || t; u.uOut.value = t; if (now || reducedMotion || mode !== 'window') T.set({ change: 1 }); else { T.clear(['change']); T.set({ change: 0 }); T.to('change', 1, { dur: .8, curve: ease.inOut2 }); } invalidate();
  }
  // the wall and the effects are made once the opening is over, so that nothing is prepared while it runs
  function furnish() {
    return furnished ||= (async () => {
      const { makeTrouble } = await import('./trouble.js');      // nobody needs it for the first view
      const wall = makeHouse(), t = makeTrouble(), extra = new Group(), pin = (mesh, node, x, y, z) => { mesh.position.copy(node.worldToLocal(win.root.localToWorld(new Vector3(x, y, z)))); mesh.raycast = () => {}; node.add(mesh); return mesh.position.z; };
      wall.all.forEach(m => (m.name = 'house')); wall.build(house);
      const was = { ...T.v }; T.set(REST); poseWindow(); win.root.updateMatrixWorld(true);      // pinned while every part is at rest
      const glass = win.n.igu || win.n.sash_lower_tilt;
      t.fogZ = pin(t.lowFog, glass, 0, .378, .010); t.dirtZ = pin(t.lowDirt, glass, 0, .378, -.0125); pin(t.upFog, win.n.sash_upper, 0, .8895, -.058); pin(t.upDirt, win.n.sash_upper, 0, .8895, -.0785); pin(t.lowFrost, glass, 0, .378, .012); pin(t.upFrost, win.n.sash_upper, 0, .8895, -.056);
      T.set(was); extra.add(wall.group, t.group); t.group.traverse(m => (m.raycast = () => {})); win.root.add(extra);
      if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(extra, rig.cam, scene).catch(() => {}); win.house = wall; win.trouble = t; invalidate();
    })().catch(e => { furnished = null; throw e; });      // asked for again the next time
  }
  // what is wrong with the window they have now, shown on this one until the right part has been moved. '' is nothing
  const VIEW = { drafts: 'winter', noise: 'street' };
  const left = () => (ailing || named === 'noise' ? 1 : 0);      // a new window does not take all the noise away, and the picture does not say so
  let named = '', ailing = false, seeing = '', quietFor = 99;
  async function trouble(id = '', mended = false, see = '') {
    if (named === id && ailing === !mended) return;
    named = id; seeing = see; ailing = !!id && !mended; quietFor = 0; if (mode === 'window' && win.ready) await ail();      // still opening: once it is over
  }
  async function ail() {
    const id = named; lookOut(VIEW[id] || 'summer'); if (ailing) await furnish().catch(() => {}); if (named !== id) return;
    T.clear(['bad']); if (reducedMotion) T.set({ bad: left() }); else T.to('bad', left(), { dur: ailing ? .8 : .5, curve: ease.inOut2 }); invalidate();
  }
  function cure(name, now = reducedMotion) { if (!ailing || !cures(named, name)) return; ailing = false; T.clear(['bad']); if (now) T.set({ bad: left() }); else T.to('bad', left(), { dur: .5 }); }
  // paint the outside. Settles when the last of it is dry
  async function paint(hex) {
    if (!win.ready) await loadWindow(); const p = win.paint, now = reducedMotion || active !== 'color' || T.v.flip < .6; quietFor = 0; if (out) whole.paint(hex, now); p.uPaintWas.value.copy(p.uPaint.value); p.uPaint.value.set(hex); T.clear(['coat', 'coatGlow']);
    if (now) { T.set({ coat: 1, coatGlow: 0 }); invalidate(); return; }
    T.set({ coat: 0, coatGlow: 1 }); T.to('coat', 1, { dur: .95, curve: ease.inOut2 }).to('coatGlow', 0, { at: .75, dur: .2 }); cue('grid', { rate: .9 }); invalidate();
    await new Promise(done => T.call(.95, () => { cue('grid', { rate: 1.12 }); shineOver(); done(); }, true));
  }
  // the bars of the grid, in a pattern and a style of their choice (grids.js). A band of light brings them, and takes the last ones away
  async function grid(pattern = '', style = '') {
    const mine = grid.turn = (grid.turn || 0) + 1; if (!pattern && !win.grids) return; if (!win.ready) await loadWindow();
    // they come with a file of their own. If it does not arrive, the page says so (yours.other), and it is asked for once more
    const missing = yes => document.documentElement.classList.toggle('grid-missing', yes), get = (more = '') => import('./grids.js' + more).catch(() => null);
    let kit = await get(); if (!kit && mine === grid.turn) { missing(true); await new Promise(r => setTimeout(r, 1500)); if (mine === grid.turn) kit = await get('?' + mine); }
    if (mine !== grid.turn) return; missing(!kit); if (!kit) return;
    win.grids ||= kit.createGrids(win); const other = win.grids.choose(pattern, style); if (out) whole.grid(pattern, reducedMotion); if (!other) return;
    T.clear(['bars', 'barsGlow']); if (reducedMotion || mode !== 'window') { T.set({ bars: 1, barsGlow: 0 }); invalidate(); return; }
    T.set({ bars: 0, barsGlow: 1 }); T.to('bars', 1, { dur: .62, curve: ease.inOut2 }).to('barsGlow', 0, { at: .48, dur: .14 }); cue('grid', { rate: 1.06 }); invalidate();
  }
  /* ---------- the whole house around it (home.js) ---------- */
  // Made when somebody first goes out into the yard, so that it is ready. It shows only when they ask for it, and stays until they go back
  let whole = null, asked = null, out = false, given = {};
  const yard = () => asked ||= import('./home.js').then(m => (whole = m.createWhole({ renderer, scene, rig, key, room, manual, invalidate, picture: scenery, shadows: () => SETTINGS[level] }))).then(async w => { await w.make(house); return w; }).catch(e => { asked = null; throw e; });
  const BACK = 2.70, FORM = .62, back = x => ease.inOut2(lerp(x, ease.inOut2(x), .35)), hue = c => '#' + c.getHexString();
  async function see(yes) {
    const mine = turn; if (!yes) { if (active !== 'color') return; goBack(); return; }
    if (out || active !== 'color') return; try { await furnish(); await (await yard()).make(house); } catch (e) { console.warn(e); if (mine === turn && active === 'color' && !out) emit('nohouse', { id: house }); return; } if (mine !== turn || active !== 'color' || out || mode !== 'window') return;
    quietFor = 0; win.house.build(house); whole.show(house); out = true; rig.release(); emit('whole', { on: true });
    // the wall forms around the window first, then the camera goes back and the house stands behind it. The color runs over the other windows on the way
    const go = still => { whole.paint(hue(win.paint.uPaint.value), still, .95); whole.grid(win.grids?.pattern || '', still, .95); whole.lights(true, still); rig.setInsets(whole.space(given), still); T.clear(['whole', 'wall']); if (still) T.set({ whole: 1, wall: 1 }); else T.to('wall', 1, { dur: FORM, curve: ease.inOut2 }).to('whole', 1, { at: FORM * .72, dur: BACK - FORM * .72, curve: back }); rig.to(whole.shot(), still ? 0 : BACK, back); };
    if (reducedMotion) fade(.14, () => { if (mine === turn && out) go(true); }); else go(false); invalidate();
    setTimeout(() => { if (out) whole.make(HOUSES[(HOUSES.findIndex(h => h.id === house) + 1) % HOUSES.length].id).catch(() => {}); }, manual ? 0 : 4500);      // the next one, before anybody asks
  }
  function goIn() { if (!out) return false; out = false; rig.setInsets(given); emit('whole', { on: false }); return true; }
  const inFirst = () => { goIn(); return T.v.whole > .15 && !reducedMotion ? IN : 0; };      // how long the camera takes to come close, also when it was on its way
  function goBack() { const lead = inFirst(); T.drop(['whole', 'wall']); rig.release(); if (reducedMotion) { fade(.12, () => { if (active === 'color' && !out) { T.set({ whole: 0, wall: 0 }); rig.to(shots.color(), 0); } }); return; } home(.4, POSE.color(), lead); rig.to(shots.color(), .55 + lead, inward); invalidate(); }
  async function build(id) { const was = house; house = id; if (!out) return; try { await whole.change(id, reducedMotion); } catch (e) { console.warn(e); if (house === id) { house = was; if (out) emit('nohouse', { id }); } return; } if (house !== id || !out) return; win.house.build(id); if (reducedMotion) await fade(.12, () => {}); rig.setInsets(whole.space(given), reducedMotion); rig.to(whole.shot(), reducedMotion ? 0 : 1.05, ease.inOut2); quietFor = 0; invalidate(); }

  /* ---------- the window's parts ---------- */
  const T = new Tracks({
    lowY: 0, upY: 0, tilt: 0, lock: 0, late: 0, latch: 0, e1: 0, e2: 0, e3: 0, e4: 0, wipe: 2, wipeGlow: 0, seal: 0, sealShow: 0, line: 0,
    day: 0, dim: 0, dusk: 0, halo: 0, haloZ: 0, sun: 1, envLight: 1, keyLight: 1.5, rim: .16, veil: 0, turn: 0, bob: 0, flip: 0, wall: 0, whole: 0, view: 0, change: 1, bad: 0, coat: 1, coatGlow: 0, bars: 1, barsGlow: 0, gleam: 1
  });
  const REST = { lowY: 0, upY: 0, tilt: 0, lock: 0, late: 0, latch: 0, e1: 0, e2: 0, e3: 0, e4: 0, seal: 0, sealShow: 0, line: 0, wipeGlow: 0, flip: 0, wall: 0, whole: 0 };
  const PARTS = Object.keys(REST);
  function poseWindow() {
    const { n, rest } = win, v = T.v; if (!n) return;
    n.sash_lower.position.y = rest.sash_lower.y + v.lowY; n.sash_upper.position.y = rest.sash_upper.y - v.upY;
    n.sash_lower_tilt.rotation.x = v.tilt;
    if (n.lock_lever_L) n.lock_lever_L.rotation.y = -v.lock * win.can.leverOpen;
    if (n.lock_lever_R) n.lock_lever_R.rotation.y = Math.max(v.lock, v.late) * win.can.leverOpen;
    if (n.latch_L) n.latch_L.position.x = rest.latch_L.x + v.latch * win.can.latchSlide;
    if (n.latch_R) n.latch_R.position.x = rest.latch_R.x - v.latch * win.can.latchSlide;
    const put = (k, e, z) => { const o = n[k]; if (!o) return; o.position.z = rest[k].z + e * z; o.scale.setScalar(1 - .035 * clamp(e * 3)); };
    put('lower_glass_outer', v.e1, .13); put('lower_lowe', v.e2, .235); put('lower_spacer', v.e3, .34); put('lower_glass_inner', v.e4, .46);
    const g0 = win.mats.glass.userData.u; g0.uHaze.value = lerp(.05, .13, v.e1); g0.uShine.value = lerp(.8, 1.15, v.e1);
    if (n.lower_lowe) win.mats.lowe.userData.u.uShow.value = .12 + clamp(v.e2 * 2) * .88;
    win.squash(v.seal);
    win.mats.seal.userData.show(v.sealShow);
    win.line.power.value = v.line * smooth(part(v.seal, .2, 1)) * smooth(part(v.lowY, .03, 0)); win.line.mesh.visible = win.line.power.value > .01;
    const g = win.mats.grid.userData.u; g.uWipe.value = v.wipe; g.uWipeGlow.value = v.wipeGlow; win.grids?.pose(v, active);
    for (const m of [win.mats.vinyl, win.mats.vinyl_bead]) m.userData.near.set(lerp(.84, .22, v.dim), lerp(1.02, 2.6, v.dim));      // in the dark, one soft light from the upper left shapes the frame
    win.dusk(v.dusk); win.root.rotation.y = v.turn + v.flip * Math.PI;
    const o = win.outlook, away = Math.cos(win.root.rotation.y - (rig.at.yaw + rig.orbit.yaw) * Math.PI / 180) < 0;      // on which side of it the visitor is
    o.side(away); o.u.uShow.value = v.view; o.u.uDim.value = v.dim; o.u.uMix.value = v.change; o.u.uSnow.value = outside === 'winter' ? v.change : 0; o.mesh.visible = v.view > .003 && !!(away ? o.u.uIn.value : o.u.uOut.value);
    look.mirror.uYard.value = o.u.uOut.value; look.mirror.uMirror.value = v.view * (1 - v.dim);      // what the glass mirrors
    look.gleam(v.gleam);
    const p = win.paint; p.uSweep.value = v.coat >= 1 ? 9 : lerp(-.36, 1.10, v.coat); p.uSweepGlow.value = v.coatGlow;
    room.floor.material.depthWrite = v.wall < .003;
    if (!win.house) return;
    win.house.grow(v.wall, 1 - smooth(part(v.whole, .02, .16)));
    const t = win.trouble; t.pose({ v: v.whole > 0 ? { ...v, bad: v.bad * (1 - clamp(v.whole * 6)) } : v, id: named, lean: win.lean, active, curtains: ['seal', 'open'].includes(active) || !active && ailing, still: reducedMotion }); n.sash_lower.position.x = rest.sash_lower.x + t.shake;
  }

  /* ---------- shots ---------- */
  const shots = {
    gift: () => { const b = gift.all; return { yaw: 27, pitch: 17, margin: .84, points: corners(-gift.half * 1.02, 0, -gift.half * 1.02, gift.half * 1.02, b.max.y, gift.half * 1.02) }; },
    home: () => ({ yaw: 24, pitch: 6, margin: .90, points: frame() }),
    open: () => ({ yaw: 24, pitch: 6, margin: .90, points: frame() }),
    tilt: () => { const h = win.low.max.y - win.low.min.y, tall = lerp(.70, win.all.max.y, part(rig.free().fh, 250, 340)), b = win.all;      // on a low screen the top of the window gives way, so that the sash is not small
      return { yaw: 48, pitch: 14, margin: .93, points: [...corners(b.min.x, 0, b.min.z, b.max.x, tall, b.max.z), [win.low.min.x, win.low.min.y + h * .72, h * .80], [win.low.max.x, win.low.min.y + h * .72, h * .80]] }; },
    glass: () => { const b = win.low, h = b.max.y - b.min.y; return { yaw: 58, pitch: 14, margin: .92, points: corners(b.min.x, b.min.y + h * .02, 0, b.max.x, b.max.y - h * .02, .50) }; },
    lock: () => { const y = win.low.max.y - .012; return { yaw: 47, pitch: 33, margin: .87, points: [...corners(-.20, y - .03, -.02, .20, y + .03, .05), ...reach('lock')] }; },
    seal: () => ({ yaw: 38, pitch: 17, margin: .95, points: [...corners(win.all.min.x * .55, 0, 0, win.all.max.x, .36, .06), ...(named === 'drafts' ? [[.62, .20, .10]] : [])] }),      // with room for the curtain in the wind
    color: () => ({ yaw: -21, pitch: 5, margin: .90, turn: [-24, 58], points: corners(-.50, -.05, -.05, .50, 1.33, .14) }),      // from the yard
    grid: () => { const b = win.up; return { yaw: 14, pitch: 4, margin: .95, points: corners(b.min.x, b.min.y, 0, b.max.x, b.max.y, .02) }; },
    unlock: () => ({ yaw: 13, pitch: 4, margin: .84, points: frame() })
  };
  const reach = name => [0, 1].map(x => { const g = GRIP[name](x); return [g.x, g.y, g.z, 44]; });      // the round handle keeps away from the edge, where a drag would leave the page
  const frame = () => { const b = win.all; return corners(b.min.x, 0, b.min.z, b.max.x, b.max.y, b.max.z); };
  /* ---------- the parts, moved by hand: x goes from 0, where the part waits, to 1, all the way ---------- */
  let active = null, hand = null, turn = 0;
  const RAISED = .20, SIDE = .47;
  const POSE = {
    open: x => ({ lock: 1, lowY: x * win.travel }),
    tilt: x => ({ lock: 1, latch: 1, lowY: .055, tilt: x * win.lean }),
    glass: x => ({ e1: x, e2: x, e3: x, e4: x }),
    lock: x => ({ lock: 1 - ease.snap(part(x, .04, .38)), late: 1 - ease.snap(part(x, .60, .94)) }),      // one lock, then the other
    seal: x => ({ lock: 1, lowY: RAISED * (1 - part(x, 0, .9)), sealShow: 1, seal: smooth(part(x, .84, 1)), line: .45 }),
    grid: x => ({ wipe: lerp(win.sweep[0], win.sweep[1], x), wipeGlow: 1 - part(x, .97, 1) }),
    color: () => ({ flip: 1, wall: out ? 1 : 0, whole: out ? 1 : 0 })
  };
  // where the round handle sits on the part
  const GRIP = {
    open: x => new Vector3(0, win.low.min.y + .05 + x * win.travel, win.low.max.z + .01),
    tilt: x => { const h = win.low.max.y - win.low.min.y, a = x * win.lean; return new Vector3(0, win.low.min.y + .055 + h * .95 * Math.cos(a), h * .95 * Math.sin(a) + .02); },
    glass: x => new Vector3((win.low.min.x + win.low.max.x) / 2, win.low.min.y - .015, paneAt('lower_glass_inner') + .03 + x * .43),      // under the words on the glass
    lock: x => new Vector3(win.low.max.x * lerp(-SIDE, SIDE, x) * 1.12, win.low.max.y + .075, .02),      // above the levers, so that they can be seen as they turn
    seal: x => new Vector3(0, win.low.min.y + .05 + RAISED * (1 - part(x, 0, .9)), win.low.max.z + .01),
    grid: x => new Vector3(lerp(win.up.min.x, win.up.max.x, lerp(.17, .83, x)), (win.up.min.y + win.up.max.y) / 2, win.up.max.z)
  };
  const paneAt = k => win.rest[k].z + (win.n.igu?.position.z || 0) + win.n.sash_lower.position.z + win.n.sash_lower_tilt.position.z;
  const heard = listen(cue), say = (at, name) => T.call(at, () => cue(name));
  const nudge = { t: 9, s: 0 };
  const labels = { shown: 0, was: [] };
  const SEEN = { drafts: [.10, .13, .06], noise: [.10, .13, .06], clean: [.12, .44, .03], fogged: [.12, .44, .03] };
  const GLASS = { outer: ['lower_glass_outer', .5, .82], lowe: ['lower_lowe', .72, .60], space: ['lower_spacer', .70, .38], inner: ['lower_glass_inner', .22, .14] };
  function placeLabels() {
    const list = win.ready ? (LABELS[active] || []).map(([id, text], i) => {
      const b = win.low, g = GLASS[id], at = g ? new Vector3(lerp(b.min.x, b.max.x, g[1]), lerp(b.min.y, b.max.y, g[2]), win.n[g[0]].position.z + paneAt(g[0]) - win.rest[g[0]].z) : new Vector3(win.all.max.x * .30, b.min.y + .01, .055);
      return { id, text, ...rig.project(at), show: labels.shown > i };
    }) : [];
    // what they told us, beside the place where it shows
    if (win.ready && hand && ailing && seeing && T.v.bad > .5) {
      const h = active === hand.name ? hand.x : 0, hidden = ['drafts', 'noise', 'fogged'].includes(named) && T.v.flip > .3, [x, y, z] = SEEN[named] || SEEN.clean; list.push({ id: 'trouble', text: seeing, ...rig.project(win.root.localToWorld(new Vector3(x, y, z))), show: h < .02 && !hidden && !(hand.wait > 0) && T.v.dim < .1 });
    }
    const ids = list.map(l => l.id);
    labels.was.filter(l => !ids.includes(l.id)).forEach(l => emit('label', { ...l, show: false }));
    list.forEach(l => emit('label', l)); labels.was = list;
  }
  // it turns round for the outside, and the wall grows once it stands. On the way back the wall goes first
  const TURN = { flip: [[0, .72], [.10, .66]], wall: [[0, .62], [0, .32]], whole: [[0, 1], [0, 1]] }, IN = .92;      // IN: from the yard the camera comes close first, in one move with what follows
  function home(dur, keep = REST, wait = 0) { PARTS.forEach(k => { const to = keep[k] ?? REST[k]; if (Math.abs(T.v[k] - to) > 1e-4) { const w = TURN[k]?.[to ? 0 : 1]; const at = k === 'whole' ? 0 : wait; T.to(k, to, w ? { at: at + w[0], dur: w[1], curve: ease.inOut3 } : { at, dur, curve: ease.inOut2 }); } }); }
  // take hold of a part: the last one goes back, the camera comes close, and this one waits at x
  async function hold(name, x = 0) {
    const mine = ++turn, h = hand = { name, x, aim: x, wait: .42, ready: false, still: reducedMotion };
    if (!win.ready) await loadWindow(); if (name === 'color') { cue('whoosh', { gain: .35 }); await furnish().catch(() => {}); } quietFor = 0;
    if (mine !== turn) return;
    if (mode !== 'window' && !(op.on && op.hit !== null && !op.instead)) showWindow();      // the window has just come up: its last steps go on
    T.drop(PARTS.concat('wipe')); labels.shown = 0; active = name; rig.release(); if (name === 'color') yard().catch(() => {}); const lead = name !== 'color' ? inFirst() : 0;
    if (name === 'grid') T.set({ wipe: win.sweep[1], wipeGlow: 1 }); else T.v.wipe = 2;
    const goal = { ...REST, ...POSE[name](h.x) };
    if (reducedMotion) { h.wait = 0; await fade(.12, () => { if (hand === h) { T.set(goal); h.ready = true; labels.shown = words(name, h.x); rig.to(shots[name](), 0); } }); return; }
    if (goal.lock > T.v.lock + .5) say(.03, 'lock_open'); if (goal.latch) say(.22, 'unlatch');
    home(.40, goal, lead); if (name === 'grid') T.to('wipe', goal.wipe, { at: lead, dur: .40, curve: ease.inOut2 });
    h.ready = true; rig.to(name === 'color' && out ? whole.shot() : shots[name](), .70 + lead, lead ? inward : ease.glide); invalidate();
  }
  const inward = x => ease.glide(lerp(x, ease.inOut2(x), .5));      // soon close to the window, then slowly to the part
  const shineOver = () => { T.clear(['gleam']); T.set({ gleam: 0 }); T.to('gleam', 1, { dur: .95, curve: ease.inOut2 }); };
  function drive(x) { quietFor = 0; if (hand) { hand.aim = clamp(x); if (!hand.ready) hand.x = hand.aim; invalidate(); } }
  const moving = () => !!hand && hand.ready && (hand.wait > 0 || hand.x !== hand.aim || !!hand.speed);
  function follow(dt) {      // the part comes after the finger with a little weight
    const h = hand; if (!h || !h.ready) return;
    if (h.wait > 0) { h.wait -= dt; if (h.wait <= 0) labels.shown = words(h.name, h.x); return; }
    if (h.x === h.aim && !h.speed) return;
    const from = h.x; carry(h, dt); const force = clamp(.5 + (h.struck || h.speed || 0) * .07, .5, 1.1); cue('rub', { part: h.name, speed: Math.abs(h.x - from) / dt });
    T.set(POSE[h.name](h.x)); labels.shown = words(h.name, h.x); heard(h.name, from, h.x, force);
    if (from < .985 && h.x >= .985) cure(h.name);
    if (h.x < .8) h.home = false;
    if (h.x >= .985 && !h.home && !reducedMotion) { h.home = true; if (h.name !== 'glass' && h.name !== 'grid') { nudge.t = 0; nudge.s = .0035 * force; } shineOver(); h.struck = 0; }      // it seats, and the light catches the glass
  }
  // the handle's way over the screen, from x = 0 to 1; nothing while the camera is still coming
  function path() { return hand && hand.name !== 'color' && hand.ready && active === hand.name && !rig.move && !fading ? Array.from({ length: 11 }, (_, i) => { const p = rig.project(GRIP[active](i / 10)); return { x: p.x, y: p.y }; }) : null; }
  const letGo = () => { turn++; hand = active = null; labels.shown = 0; };
  function rest() { quietFor = 99;
    letGo(); if (!win.ready || mode !== 'window') return;
    T.drop(PARTS.concat('wipe')); T.v.wipe = 2; rig.release(); const lead = inFirst();
    if (reducedMotion) fade(.12, () => { if (!hand) { T.set(REST); rig.to(shots.home(), 0); } }); else { home(.40, REST, lead); rig.to(shots.home(), .70 + lead, lead ? inward : ease.glide); }
    invalidate();
  }

  /* ---------- the gift: at rest, then the opening ---------- */
  let mode = 'none', clock = 0, warm = false;
  const box = { t: 0, spin: 0, seam: 0 };
  const op = { on: false, t: 0, hit: null, holds: 0, said: 0, done: null, skip: 0 };
  const KNOCKS = [[.25, .45], [.43, .55], [.58, .66], [.70, .78], [.795, .9], [.875, 1]];

  function knockPose(list, t) {       // sum of the knocks still ringing
    let lift = 0, roll = 0, hop = 0;
    list.forEach(([at, s], i) => { const d = t - at; if (d <= 0 || d > .5) return; const side = i % 2 ? 1 : -1; lift += s * .034 * Math.sin(Math.PI * part(d, 0, .13)); roll += side * s * .030 * ring(d, 30, 11); hop += s * .016 * Math.sin(Math.PI * part(d, 0, .12)); });
    return { lift, roll, hop };
  }
  function poseGift({ lift = 0, roll = 0, hop = 0, squash = 0, seam = 0, yaw = 0 }) {
    const { n, root } = gift;
    root.rotation.set(0, yaw, roll); root.position.set(0, hop, 0); root.scale.set(1 + squash * .5, 1 - squash, 1 + squash * .5);
    n.lid.position.set(gift.lidX, gift.lidY + lift, gift.lidZ); n.lid.rotation.set(0, 0, roll * .8); n.lid.scale.setScalar(1); n.lid.visible = true;
    gift.seam.group.position.y = lift * .5; gift.seam.power.value = seam; gift.seam.group.visible = seam > .004;
  }
  function idleGift(dt) {
    box.t += dt; const t = box.t, rest = 1 - smooth(part(t, 45, 47));
    const breath = Math.sin(t * 1.35) * .0045 * rest, yaw = Math.sin(t * .42) * .17 * rest;
    const cycle = t < .5 ? -1 : (t - .5) % 7, k = cycle < 0 ? { lift: 0, roll: 0, hop: 0 } : knockPose([[0, .34], [.24, .28]], cycle);
    if (reducedMotion) { poseGift({ seam: .30 }); return; }
    const seam = (.10 + .05 * Math.sin(t * 1.9) + (cycle >= 0 ? .60 * Math.exp(-cycle * 2.6) : 0)) * lerp(.7, 1, rest);
    poseGift({ ...k, squash: breath, seam, yaw });
    gift.sway.forEach((s, i) => s(Math.sin(t * 1.15 + i * 1.3) * .55 * rest + k.roll * 8));
    if (gift.n.tag) gift.n.tag.rotation.z = (Math.sin(t * 1.35 + .6) * .022 + k.roll * 2.2) * rest;
    const g = (t + 2.2) % 5; gift.mats.ribbon.userData.u.uGlint.value = lerp(-.75, 1.5, part(g, 0, 1.15)); gift.mats.ribbon.userData.u.uGlintPower.value = g < 1.15 ? .55 * rest : 0;
  }

  function open() {
    if (mode !== 'gift') return Promise.resolve();
    mode = 'opening'; Object.assign(op, { on: !reducedMotion, t: 0, hit: null, holds: 0, said: 0, cues: 0, skip: 0, yaw0: gift.root.rotation.y, instead: false, seen: false, space: null, at: performance.now() });
    if (reducedMotion) return (async () => {      // no knocks, flash or paper: the lit box waits a moment for the window, then fades into it, or into its picture
      await Promise.race([loadWindow().catch(() => {}), new Promise(r => setTimeout(r, 2400))]);
      emit('windowInView'); await fade(.20, () => { if (op.space) rig.setInsets(op.space, true); showWindow(); });      // the box stays where it is until it is out of sight
    })();
    cue('crouch');
    return new Promise(done => { op.done = done; invalidate(); });
  }
  function skipOpen() {
    if (!op.on || op.skip || op.t < .60) return;
    if (op.hit === null) { if (win.ready) op.hit = op.t; else return; }   // a tap also ends the wait
    if (op.t - op.hit > .80 || op.t < .60) return;
    op.skip = op.t; op.said = 99;      // no more sounds of an opening that is over
    fade(.15, () => { land(true); }, .30); setTimeout(finishOpen, manual ? 0 : 450);
  }
  function land(all) {              // the state everything reaches at the end of the opening
    mode = 'window'; op.on = false; paper.hide(); goIn(); const kept = win.ready && hand?.ready ? POSE[hand.name](hand.x) : null; if (!kept) active = null; beam.mesh.visible = false; halo.mesh.visible = false; setShadows();
    if (gift.ready) gift.root.visible = false;
    if (env.day) scene.environment = env.day.texture;
    T.clear(); T.set({ ...REST, wipe: 2, day: 1, dim: 0, dusk: 0, halo: 0, sun: 1, envLight: 1, keyLight: DAYKEY, turn: 0, bob: 0, rim: .16, ...kept });
    if (win.ready) { shineUp(0); win.root.visible = true; win.root.position.y = 0; win.root.scale.setScalar(1); if (still) still.visible = false; }
    if (all) rig.to(shots.home(), 0);
    T.set({ change: 1, coat: 1, coatGlow: 0, bars: 1, barsGlow: 0, gleam: 1 }); if (win.ready) ail();
    if (reducedMotion) T.set({ view: 1 }); else T.to('view', 1, { dur: .7, curve: ease.inOut2 });
    if (win.ready && !manual) setTimeout(() => furnish().catch(() => {}), 900);
    if (!win.ready) { standIn(); setTimeout(() => win.ready || emit('toolate'), 8000 - (performance.now() - op.at)); }
    invalidate();
  }
  function standIn(up = 1, lift = 0, inBox = false) {      // the picture of the window, facing the visitor
    if (!still) return; still.visible = up > 0; still.position.set(0, lift, 0); still.rotation.y = rig.at.yaw * Math.PI / 180; still.scale.y = STILL * Math.max(.03, up); still.material.depthTest = inBox;
  }
  const DAYKEY = 2.3, GIFTKEY = 1.5, WHITE = new Color(1, 1, 1);
  function finishOpen() { if (op.done) { const d = op.done; op.done = null; d(); } }
  const once = (n, at, t, fn) => { if (t >= at && op.said < n) { op.said = n; fn(); } };

  function stepOpen(dt) {
    op.t += dt; const t = op.t;
    /* the build */
    if (op.hit === null) {
      if (!op.cued) op.cued = 0;
      const extra = []; for (let i = 0; i < op.holds; i++) extra.push([HIT + i * HOLD + .10, .8 + i * .1], [HIT + i * HOLD + .34, .9 + i * .1]);
      const list = KNOCKS.concat(extra); while (op.cues < list.length && t >= list[op.cues][0]) { cue('knock', { gain: list[op.cues][1], rate: .94 + op.cues * .025 }); emit('buzz', { ms: 12 }); op.cues++; }
      if (t >= .25 && !op.breath) { op.breath = true; cue('breath'); }
      if (t >= .95 && !op.froze) { op.froze = true; cue('freeze'); }
      const k = knockPose(list, t), frozen = t > .95 && t < HIT;
      const crouch = .055 * Math.sin(Math.PI * .5 * part(t, 0, .16)) * (1 - ease.out3(part(t, .18, .40))) + .02 * part(t, .3, .95);
      const seam = lerp(.12, .62, ease.in2(part(t, .2, .95))) + (t > .95 ? .20 : 0) + op.holds * .10;
      poseGift({ ...(frozen ? { lift: .012 } : { ...k, lift: k.lift + .010 * part(t, .25, .95) }), squash: crouch, seam, yaw: lerp(op.yaw0, 0, ease.inOut2(part(t, 0, .95))) });
      gift.sway.forEach((s, i) => s(k.roll * 14 * (i ? 1 : -1)));
      gift.mats.ribbon.userData.u.uGlintPower.value = 0;
      rig.kick.push = 1 + .055 * ease.inOut2(part(t, 0, .30)) - .10 * ease.in2(part(t, .30, .95));
      const next = HIT + op.holds * HOLD;
      if (t >= next) {
        if (win.ready || op.holds >= MAX_HOLDS) { op.hit = t; op.instead = !win.ready; op.said = 0; strike(); }
        else { op.holds++; emit('hold', { ms: Math.round((t - HIT) * 1000 + HIT * 1000), n: op.holds }); }
      }
      return;
    }
    /* after the hit */
    const h = t - op.hit, n = gift.n;
    veil.mesh.visible = h < .25; veil.colour.value.set(1, 1, .96); veil.alpha.value = h < .035 ? .92 * h / .035 : .92 * Math.pow(1 - part(h, .035, .25), 4);
    once(1, .04, h, () => { cue('whoosh'); cue('rustle'); });
    once(2, .05, h, () => { cue('swell'); emit('windowInView'); });
    // lid
    n.lid.visible = h < .52;      // out of the picture by now, and its shadow with it
    n.lid.position.set(gift.lidX - .95 * h - .5 * h * h, gift.lidY + 3.9 * h - 1.5 * h * h, gift.lidZ - 1.30 * h);
    n.lid.rotation.set(2.5 * h + 1.0 * h * h, 1.2 * h, 2.2 * h);      // the top turns toward the visitor, so the bow is seen coming undone
    const rel = ease.out3(part(h, 0, .22)); gift.release(rel); gift.tails.forEach(s => s(rel)); gift.sway.forEach((s, i) => s(Math.sin(h * 16 + i * 2) * .9));
    gift.seam.power.value = 1.1 * (1 - part(h, 0, .05)); gift.seam.group.visible = h < .05;
    gift.root.scale.set(1, 1, 1); gift.root.rotation.set(0, 0, 0); gift.root.position.y = 0;
    // walls: front, right, left, back, a moment apart
    [['wall_front', 1, 0, .05], ['wall_right', 0, -1, .09], ['wall_left', 0, 1, .13], ['wall_back', -1, 0, .16]].forEach(([w, rx, rz, at], i) => {
      const k = fall(part(h, at, at + .66)); n[w].rotation.x = rx * k * Math.PI / 2; n[w].rotation.z = rz * k * Math.PI / 2;
      once(3 + i, at + .41, h, () => cue('pat', { rate: .94 + i * .05 }));
    });
    // light from inside
    beam.mesh.visible = h < .9; beam.power.value = .55 * smooth(part(h, 0, .08)) * (1 - ease.out2(part(h, .15, .9))); beam.mesh.position.y = .03; beam.mesh.quaternion.copy(rig.cam.quaternion); beam.mesh.rotation.x = 0; beam.mesh.rotation.z = 0;
    halo.mesh.visible = h < .8; halo.power.value = .55 * (1 - ease.out2(part(h, .02, .8))); halo.mesh.position.set(0, .5, -.2); halo.mesh.quaternion.copy(rig.cam.quaternion);
    paper.at(h);
    // the room warms to daylight while the window comes up
    if (h > .03 && scene.environment !== env.day?.texture && env.day) { scene.environment = env.day.texture; T.v.keyLight = DAYKEY; }
    T.v.day = ease.inOut2(part(h, .05, 1.20)); T.v.envLight = lerp(.75, 1, part(h, .05, 1.0));
    // the rise: a thin bright line, a quarter turn, a touch too high, then down
    const grow = ease.out3(part(h, .05, .62)), turn = Math.PI / 2 * (1 - ease.inOut3(part(h, .25, 1.00)));
    const float = .062 * ease.out2(part(h, .30, .85)) * (1 - ease.in3(part(h, 1.00, 1.12)));
    if (op.instead) standIn(grow, float, h < .45);      // it rises from inside the box, then stands on its own shadow
    else { const who = win.root; who.visible = h > .05; who.position.y = float + .02 * (1 - part(h, .9, 1.1)); who.scale.set(1, Math.max(.03, grow), lerp(.22, 1, ease.inOut2(part(h, .22, .70)))); shineUp(1 - smooth(part(h, .24, .62)) * (1 - .16 * (1 - smooth(part(h, .66, .98)))), smooth(part(h, .36, .66))); T.v.turn = turn + 24 * Math.PI / 180 * (1 - ease.inOut3(part(h, .25, 1.0))); T.v.bob = float; }
    if (op.instead && win.ready && h > 1.2) { op.instead = false; land(false); finishOpen(); }
    once(7, 1.10, h, () => { cue('land'); emit('buzz', { ms: 28 }); nudge.t = 0; nudge.s = .010; });
    // the open box melts into the floor just before the window comes down on it
    if (h > .86) { fadeBox(1 - part(h, .86, 1.12)); if (h > 1.12) gift.root.visible = false; }
    once(8, 1.30, h, finishOpen);
    if (h >= 1.95) { if (op.instead) { if (t > 8) emit('toolate'); } else { op.on = false; land(false); } }
  }
  const fadeBox = k => { Object.values(gift.mats).forEach(m => (m.opacity = k)); gift.casts.forEach(o => (o.castShadow = k === 1)); };
  function shineUp(k, white = 0) { for (const m of ['vinyl', 'vinyl_bead', 'hardware', 'grid']) { const x = win.mats[m]; x.emissive.set('#f3ffd2').lerp(WHITE, white); x.emissiveIntensity = k * 1.6; } }   // the window arrives as a line of light
  function strike() {
    cue('pop'); emit('buzz', { ms: 40 }); emit('hit');
    rig.kick.push = 1; rig.to(shots.home(), 1.05, ease.inOut3);
    nudge.t = 0; nudge.s = .016; room.u.uRim.value = .16;
  }

  /* ---------- the unlock ---------- */
  // The two studios change places at the darkest moment, at strengths that make the frame equally bright in both.
  const DUSK = .10, NIGHTFALL = .40;
  function studio(which) {
    if (!env[which] || scene.environment === env[which].texture) return;
    scene.environment = env[which].texture; T.set(which === 'night' ? { envLight: NIGHTFALL, dusk: 0, keyLight: 0 } : { envLight: DUSK, dusk: 1 });
  }
  function dim() {
    const far = inFirst() > 0; letGo(); T.clear(); T.set({ change: 1, coat: 1, coatGlow: 0, bars: 1, barsGlow: 0, bad: 0, gleam: 1 }); ailing = false; if (reducedMotion) T.set(REST); else home(.42); T.v.wipe = 2; rig.release();
    T.to('dim', 1, { dur: .50, curve: ease.inOut2 }).to('dusk', 1, { at: .08, dur: .30 }).to('envLight', DUSK, { at: .08, dur: .32, curve: ease.inOut2 }).to('keyLight', 0, { at: .08, dur: .32, curve: ease.inOut2 }).to('halo', .66, { at: .20, dur: .45 });
    T.call(.42, () => { studio('night'); T.to('envLight', .95, { dur: .30, curve: ease.out2 }); }, true);
    if (far) { T.clear(['flip', 'wall', 'whole']); T.call(.43, homeward, true); }      // from the yard the camera flies in while it gets dark. The house goes, and the window faces the room, when nothing can be seen
    if (!reducedMotion) rig.to(shots.unlock(), .62, ease.inOut3); else rig.to(shots.unlock(), 0);
    invalidate();
  }
  const homeward = () => { if (T.v.whole > 0) T.set({ flip: 0, wall: 0, whole: 0 }); };
  function burst() {
    homeward();    T.clear(['halo', 'envLight', 'keyLight', 'dusk']); T.calls = []; studio('night');      // a tap may have cut the stillness short
    T.to('halo', reducedMotion ? .9 : 1.7, { dur: .07, curve: ease.out2 }).to('halo', .80, { at: .08, dur: .9, curve: ease.out3 }).to('envLight', 2.6, { dur: .08 }).to('envLight', 1.15, { at: .1, dur: .9, curve: ease.out3 });
    if (!reducedMotion) shineOver(); invalidate();
  }
  function daylight() {
    T.clear(['dim', 'dusk', 'envLight', 'keyLight', 'halo']);
    T.calls = []; T.to('dim', 0, { at: .16, dur: .46, curve: ease.inOut2 }).to('envLight', NIGHTFALL, { dur: .12 }).to('halo', 0, { dur: .3 });
    T.call(.13, () => { studio('day'); T.to('envLight', 1, { dur: .46, curve: ease.inOut2 }).to('keyLight', DAYKEY, { dur: .46, curve: ease.inOut2 }).to('dusk', 0, { at: .02, dur: .36 }); }, true);
    if (win.ready) rig.to(shots.home(), reducedMotion ? 0 : .7); invalidate();
  }

  // cross-fade through a soft veil: used by skip and by reduced motion
  let fading = null;
  function fade(down, middle, up = down) {
    if (fading) { const f = fading; if (!f.half) f.middle(); f.done(); }      // a second one ends the first
    return new Promise(done => { fading = { t: 0, down, up, middle, done, half: false }; veil.colour.value.set(.86, .91, .96); invalidate(); });
  }

  /* ---------- showing things ---------- */
  function showGift() {
    mode = 'gift'; letGo(); goIn(); if (whole) { whole.lights(false); whole.paint('#f2f1ed', true); whole.grid('', true); } if (fading) { const f = fading; fading = null; veil.colour.value.set(1, 1, 1); f.done(); }      // a fade on its way would still move the camera to the window
    Object.assign(op, { on: false, breath: false, froze: false, hit: null, done: null }); box.t = 0; T.clear();
    T.set({ ...REST, wipe: 2, day: 0, dim: 0, dusk: 0, halo: 0, envLight: 1, keyLight: GIFTKEY, turn: 0, view: 0, bad: 0 }); named = seeing = ''; ailing = false; lookOut('summer', true);
    scene.environment = env.gift.texture; if (win.root) win.root.visible = false; if (still) still.visible = false;
    if (gift.ready) { const n = gift.n; gift.root.visible = true; ['wall_front', 'wall_back', 'wall_left', 'wall_right'].forEach(k => n[k].rotation.set(0, 0, 0)); fadeBox(1); gift.release(0); gift.tails.forEach(s => s(0)); poseGift({}); rig.kick.push = 1; rig.release(true); rig.to(shots.gift(), 0); }
    setShadows(); paper.hide(); beam.mesh.visible = halo.mesh.visible = veil.mesh.visible = false; labels.shown = 0; placeLabels(); invalidate();
  }
  function showWindow() { land(true); rig.release(true); }

  /* ---------- drawing ---------- */
  let raf = 0, last = 0, stopped = false, frames = [], slow = 0, sinceShift = 0;
  const invalidate = () => { if (!raf && !stopped && !manual && !document.hidden) { raf = requestAnimationFrame(tick); } };
  function busy() { return op.on || (mode === 'gift' && gift.ready && !reducedMotion && box.t < 47) || T.busy || rig.busy || !!fading || nudge.t < .5 || warm || moving() || alive() || !!whole?.busy; }
  // cold air, noise and snow move for as long as somebody is doing something, and for a while after
  const alive = () => mode === 'window' && !reducedMotion && !manual && quietFor < 40 && (out || T.v.flip < .5) && (out || T.v.bad > .01 && ['drafts', 'noise', 'fogged'].includes(named) || outside === 'winter') && T.v.dim < .9;
  function tick(now) {
    raf = 0; const real = last ? (now - last) / 1000 : 1 / 60; last = now;
    if (real < .5) watch(real);
    // a slow phone draws fewer pictures, but everything still happens on time
    let left = Math.min(.4, real); do { const dt = Math.min(.05, left); step(dt); left -= dt; } while (left > .001);
    draw();
    if (busy()) invalidate(); else last = 0;
  }
  function step(dt) {
    clock += dt; nudge.t += dt; quietFor += dt; if (win.outlook && (alive() || manual)) { win.outlook.u.uTime.value += dt; win.trouble?.time(win.outlook.u.uTime.value, dt); }
    const k = nudge.t < .5 ? nudge.s * Math.exp(-nudge.t * 9) : 0; rig.kick.y = k * rig.size[1] * Math.sin(nudge.t * 46); rig.kick.x = k * rig.size[1] * .5 * Math.sin(nudge.t * 37 + 1);
    T.step(dt); follow(dt);
    if (mode === 'gift' && gift.ready) idleGift(dt);
    if (op.on) stepOpen(dt);
    if (fading) { const f = fading; f.t += dt; veil.mesh.visible = true; if (f.t < f.down) veil.alpha.value = f.t / f.down; else { if (!f.half) { f.half = true; f.middle(); } veil.alpha.value = 1 - clamp((f.t - f.down) / f.up); if (f.t >= f.down + f.up) { veil.mesh.visible = false; veil.colour.value.set(1, 1, 1); fading = null; f.done(); } } }
    rig.step(dt);
    if (win.root?.visible) poseWindow(); whole?.step(dt, T.v.whole, T.v.dim, !reducedMotion && (manual || quietFor < 40));
    const v = T.v; room.cast.material.opacity = lerp(.05, .20, v.day) * (1 - v.dim * .7); room.u.uDay.value = v.day; room.u.uDim.value = v.dim; scene.environmentIntensity = v.envLight; key.intensity = v.keyLight; look.sunlight(key, v.day); look.mood(scene, key, room, win.trouble); whole?.sun(v.whole);
    room.u.uGlow.value = op.on ? halo.power.value * .9 : v.halo;
    // contact shadows
    const f = room.u, h = op.on && op.hit !== null ? op.t - op.hit : 0, spread = smooth(part(h, .34, .74)), left = 1 - part(h, .80, .98);
    if (gift.root?.visible && h < .98) {
      const a = gift.half || .41, r = gift.root?.rotation.y || 0; f.uFoot.value.set(a + spread * (gift.tall || .6), a, 0, 0); f.uTurn.value.set(Math.cos(r), Math.sin(r)); f.uLift.value = gift.root ? clamp(gift.root.position.y * 2, 0, .2) : 0; f.uShade.value = gift.ready ? (1 - spread * .45) * left : 0;
      f.uFoot2.value.set(a, a + spread * (gift.tall || .6), 0, 0); f.uShade2.value = spread * .55 * left;
    } else {
      const b = win.all; f.uFoot.value.set((b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2, 0, (b.max.z + b.min.z) / 2);
      f.uTurn.value.set(Math.cos(v.turn), Math.sin(v.turn)); f.uLift.value = v.bob; f.uShade.value = win.root?.visible ? (h ? part(h, .98, 1.06) : 1) : 0; f.uShade2.value = 0;      // the window's picture brings its own shadow
    }
    if (labels.was.length || ailing && seeing || active === 'glass' || active === 'seal') placeLabels();
  }
  const mid = new Vector3();
  function draw() {
    if (lost) return;
    const dpr = renderer.getPixelRatio(), p = rig.project(mid.set(0, mode === 'window' || op.hit !== null ? .62 : .38, 0));
    room.u.uFocus.value.set(p.x * dpr, (rig.size[1] - p.y) * dpr);
    if (warm) {   // draw the window once, unseen, so its first real frame does not stutter
      warm = false; const all = [win.root, beam.mesh, halo.mesh, veil.mesh], was = all.map(o => o.visible), e = scene.environment;
      all.forEach(o => (o.visible = true)); scene.environment = env.day.texture; paper.at(.2); renderer.render(scene, rig.cam);
      all.forEach((o, i) => (o.visible = was[i])); scene.environment = e; if (!op.on) paper.hide();
    }
    if (whole && !warm && T.v.whole > 0) { const far = whole.far(T.v.whole); if (far) win.root.visible = false; whole.draw(() => renderer.render(scene, rig.cam), !!given.covered && T.v.whole === 1 && !rig.move && !rig.shifting && !fading); win.root.visible = true; } else renderer.render(scene, rig.cam); emit('view');
  }
  // Low Power Mode shows 30 pictures a second however little there is to draw, so fewer details would gain nothing.
  // The phone's own pace is timed before the stage draws anything: held back means that even its quickest gaps are long.
  let held = false, began = null;
  const neverQuick = gaps => gaps.length > 7 && [...gaps].sort((a, b) => a - b)[gaps.length >> 2] > .028;
  const timed = manual ? null : new Promise(enough => {
    const beats = []; let was = 0; setTimeout(enough, 400);
    requestAnimationFrame(function beat(now) {
      if (mode !== 'none') return;
      if (was) { beats.push((now - was) / 1000); held = neverQuick(beats); } was = now;
      if (beats.length > 7) enough();
      if (beats.length < 20) requestAnimationFrame(beat);
    });
  });
  function watch(dt) {   // step down if this phone cannot keep up
    frames.push(dt); if (frames.length > 90) frames.shift(); sinceShift += dt;
    if (quality !== 'auto' || sinceShift < 1.5) return;
    slow = dt > (held ? 1 / 22 : 1 / 45) ? slow + dt : Math.max(0, slow - dt * 1.5);
    if (slow <= 1.1) return;
    const i = LEVELS.indexOf(level), recent = frames.slice(-30), rate = average(recent); slow = 0; sinceShift = 0;
    if (i > 0) { began ||= { level, rate }; setLevel(LEVELS[i - 1]); }
    else if (average() < 14) emit('tooslow', { fps: average() });
    else if (began && !held && rate > 22 && rate < began.rate * 1.15 && neverQuick(recent)) { held = true; setLevel(began.level); }      // held back since it began: the lowest level is no quicker, so back to the best
  }
  const average = (list = frames) => (list.length ? list.length / list.reduce((a, b) => a + b, 0) : 0);
  let shaded = null;
  function setShadows() {      // this rebuilds every material, so it waits until the opening is over
    if (op.on || shaded === level) return; shaded = level; const s = SETTINGS[level];
    renderer.shadowMap.enabled = s.shadow > 0; key.castShadow = s.shadow > 0; room.cast.visible = s.cast;
    if (s.shadow) { key.shadow.mapSize.set(s.shadow, s.shadow); key.shadow.normalBias = s.bias; key.shadow.map?.dispose(); key.shadow.map = null; } whole?.renew();
  }
  function setLevel(l) {
    level = l; setShadows();
    paper.sets.forEach((x, i) => (x.m.count = Math.min(x.bits.length, paperCount(l)[i])));
    resize(); emit('quality', { level: l });
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SETTINGS[level].ratio)); renderer.setSize(w, h, false);
    const v = renderer.getDrawingBufferSize(new Vector2()); room.u.uRes.value.copy(v); rig.resize(w, h); rig.place();
    if (mode !== 'none' && !manual) { step(0); draw(); } invalidate();
  }

  /* ---------- hands ---------- */
  const fingers = new Map(); let moved = 0, downAt = 0, apart = 0;
  const ray = new Raycaster();
  const spot = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onDown(e) { canvas.setPointerCapture?.(e.pointerId); fingers.set(e.pointerId, spot(e)); if (fingers.size === 1) { moved = 0; downAt = performance.now(); } apart = gap(); rig.held = mode === 'window'; quietFor = out ? 0 : quietFor; }
  const gap = () => { const a = [...fingers.values()]; return a.length > 1 ? Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) : 0; };
  function onMove(e) {
    const p = fingers.get(e.pointerId); if (!p) return; const q = spot(e), dx = q[0] - p[0], dy = q[1] - p[1]; fingers.set(e.pointerId, q); moved += Math.abs(dx) + Math.abs(dy);
    if (mode !== 'window' || !win.ready) return;
    if (fingers.size === 1) rig.drag(dx, dy); else { const g = gap(); if (apart && g) rig.zoom(apart / g); apart = g; }
    invalidate();
  }
  function onUp(e) {
    if (!fingers.delete(e.pointerId)) return; apart = gap(); if (fingers.size) return; rig.held = false; rig.idle = 0; invalidate();
    if (e.type === 'pointerup' && moved < 12 && performance.now() - downAt < 600) emit('tap', { mode, feature: mode === 'window' ? partAt(...spot(e)) : null });
  }
  const PART = { lock_: 'lock', keeper: 'lock', latch: 'tilt', upper_: 'grid', lower_g: 'glass', lower_l: 'glass', lower_s: 'glass', igu: 'glass', bulb: 'seal', lower_: 'open', lift: 'open', frame: null };
  function partAt(x, y) {
    if (!win.ready) return null; if (out) return whole.touches(x, y) ? 'house' : null; const back = T.v.flip > .5; ray.setFromCamera(new Vector2(x / rig.size[0] * 2 - 1, 1 - y / rig.size[1] * 2), rig.cam);
    const hit = ray.intersectObject(win.root, true)[0]; let o = hit?.object;
    if (back) return o?.name === 'house' ? 'house' : null;
    while (o) { for (const k in PART) if (o.name.startsWith(k)) return PART[k]; o = o.parent; }
    return null;
  }
  const onWheel = e => { if (mode !== 'window' || !win.ready) return; e.preventDefault(); rig.zoom(1 + e.deltaY * .0012); invalidate(); };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('wheel', onWheel, { passive: false });

  /* ---------- losing and regaining the graphics chip, hidden tabs, turning the phone ---------- */
  let lost = false, giveUp = 0;
  const waitForChip = () => { clearTimeout(giveUp); if (lost && !document.hidden) giveUp = setTimeout(() => emit('toolate'), 3000); };      // only while someone is looking: many phones hand it back on return
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; waitForChip(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; waitForChip(); const day = scene.environment === env.day?.texture; env.gift = null; const had = !!env.day; env.day = env.night = null; lightRooms(had ? 'both' : 'gift'); scene.environment = day ? env.day.texture : env.gift.texture; renderer.shadowMap.needsUpdate = true; whole?.renew(); resize(); invalidate(); });
  const onHide = () => { waitForChip(); if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; } else invalidate(); };
  document.addEventListener('visibilitychange', onHide);
  const seen = new ResizeObserver(resize); seen.observe(canvas);
  setLevel(level);

  return {
    kind: '3d', loadBox, loadWindow, showGift, showWindow, open, skipOpen, hold, drive, rest, path, partAt, trouble, paint, grid, build, see, dim, burst, daylight,
    setInsets(i, now = mode === 'none' || reducedMotion) { given = i; if (reducedMotion && mode === 'opening') op.space = i; else rig.setInsets(out ? whole.space(i) : i, now); invalidate(); },
    nudge(dx, dy) { rig.drag(dx, dy); rig.idle = 0; invalidate(); },
    pause() { stopped = true; cancelAnimationFrame(raf); raf = 0; last = 0; }, resume() { stopped = false; invalidate(); },
    reset() { showGift(); },
    on(name, fn) { (listeners[name] ||= []).push(fn); return () => (listeners[name] = listeners[name].filter(x => x !== fn)); },
    stats: () => ({ fps: Math.round(average()), level, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio: renderer.getPixelRatio(), windowReady: win.ready }),
    dispose() { stopped = true; cancelAnimationFrame(raf); clearTimeout(giveUp); seen.disconnect(); document.removeEventListener('visibilitychange', onHide); renderer.dispose(); },
    // for tests and for making the picture version: move time by hand
    _: { get whole() { return whole; }, cutout(on) { room.wall.visible = room.cast.visible = !on; room.u.uCut.value = on ? 1 : 0; renderer.setClearAlpha(on ? 0 : 1); }, advance(dt, n = 1) { for (let i = 0; i < n; i++) step(dt); draw(); }, draw, setLevel, rig, T, win, gift, scene, renderer, room, key, op, shots, get mode() { return mode; } }
  };
}
