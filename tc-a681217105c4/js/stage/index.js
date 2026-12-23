// The 3D stage: loads the models, runs the opening and the six features, and draws only when something moves.
import {
  WebGLRenderer, Scene, Group, Mesh, Box3, Vector2, Vector3, Raycaster, TextureLoader, SRGBColorSpace, NoColorSpace, NeutralToneMapping, PCFShadowMap,
  RepeatWrapping, PlaneGeometry, MeshBasicMaterial, GLTFLoader, MeshoptDecoder
} from '../../vendor/three.js';
import { clamp, lerp, part, smooth, ease, ring, fall, Tracks } from './motion.js';
import { CameraRig, corners } from './camera.js';
import { Paper, paperCount } from './paper.js';
import * as look from './look.js';

const LEVELS = ['low', 'mid', 'high'];
const SETTINGS = {
  high: { ratio: 2, shadow: 2048, cast: true },
  mid: { ratio: 1.5, shadow: 1024, cast: true },
  low: { ratio: 1.15, shadow: 0, cast: false }
};
const here = path => new URL('../../' + path, import.meta.url).href;
const HIT = 1.10, HOLD = .60, MAX_HOLDS = 4;

function guessLevel() {
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (cores <= 4 && mem <= 3) return 'low';
  if (cores <= 6 && mem <= 4 && (window.devicePixelRatio || 1) < 2.6) return 'mid';
  return 'high';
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
  scene.add(room.wall, room.floor, room.cast, key, key.target, halo.mesh, beam.mesh, veil.mesh);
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
      if (clear) o.renderOrder = 5;
      o.material.name = name;
    });
    return nodes;
  }
  const keyOf = (mesh, name, i = 0) => {     // shape key -> setter
    const list = []; mesh?.traverse(o => { if (o.isMesh && o.morphTargetInfluences) { const k = o.morphTargetDictionary?.[name] ?? i; if (k < o.morphTargetInfluences.length) list.push([o.morphTargetInfluences, k]); } });
    return v => list.forEach(([a, k]) => (a[k] = v));
  };

  const gift = { ready: false, root: null }, win = { ready: false, root: null };
  let still = null;                                    // a picture of the window, for a slow connection
  const paper = new Paper(...paperCount(level)); paper.addTo(scene);

  const giftP = { p: null }, winP = { p: null };
  function loadBox() {
    return giftP.p ||= (async () => {
      const [gltf, ao, linen, rough, tag, weave] = await Promise.all([
        loader.loadAsync(here('models/gift.glb')), optional(picture('textures/gift-ao.webp')), optional(picture('textures/linen-n.webp', false, 1 / .18)),
        optional(picture('textures/linen-r.webp', false, 1 / .18)), optional(picture('textures/tag.webp', true)), optional(picture('textures/satin-n.webp', false, 1 / .056))
      ]);
      if (ao) ao.channel = 1;
      const mats = look.giftMaterials({ ao, paperNormal: linen, paperRough: rough, satinNormal: weave, tag });
      const n = dress(gltf.scene, mats);
      Object.assign(gift, { ready: true, root: new Group(), n, mats, box: new Box3() });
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
      pics.loadAsync(here('img/window-still.webp')).then(t => { t.colorSpace = SRGBColorSpace; const m = new Mesh(new PlaneGeometry(1, 1).translate(0, .5, 0), new MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); m.visible = false; m.scale.set(1.4 * t.image.width / t.image.height, 1.4, 1); still = m; scene.add(m); }, () => {});
      invalidate();
    })();
  }
  const seamHeight = () => { const b = new Box3(); gift.n.lid.children.concat(gift.n.lid.isMesh ? [] : []); b.setFromObject(gift.n.rib_lid || gift.n.lid); return clamp(b.min.y, .2, gift.tall); };
  function loadWindow() {
    return winP.p ||= (async () => {
      const [gltf, ao] = await Promise.all([loader.loadAsync(here('models/window.glb')), optional(picture('textures/window-ao.webp'))]);
      if (ao) ao.channel = 1;
      const mats = look.windowMaterials({ ao }), n = dress(gltf.scene, mats);
      const root = new Group(); root.add(gltf.scene); root.visible = false; scene.add(root);
      const box = o => new Box3().setFromObject(o);
      const low = box(n.sash_lower), up = box(n.sash_upper), all = box(gltf.scene);
      const rest = {}; for (const k of ['sash_lower', 'sash_upper', 'igu', 'latch_L', 'latch_R', 'lower_glass_outer', 'lower_lowe', 'lower_spacer', 'lower_glass_inner']) if (n[k]) rest[k] = n[k].position.clone();
      // how far each part may go: written on the model when it was built, so new dimensions need no change here
      const can = { openTravel: .364, leverOpen: 1.885, latchSlide: .0176, tiltMax: .8727, ...(n.win?.userData || {}) };
      Object.assign(win, { root, n, mats, low, up, all, rest, can, squash: keyOf(n.bulb_seal, 'squash'), travel: can.openTravel, lean: Math.min(.80, can.tiltMax - .06), line: look.makeLine((low.max.x - low.min.x) * 1.0) });
      win.line.mesh.position.set((low.min.x + low.max.x) / 2, low.min.y + .012, low.max.z + .004); root.add(win.line.mesh);
      lightRooms('day');
      if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(root, rig.cam, scene).catch(() => {}); else renderer.compile(root, rig.cam, scene);
      Object.values(mats).forEach(m => m.aoMap && renderer.initTexture(m.aoMap));
      warm = true; win.ready = true; emit('windowReady'); invalidate();
    })();
  }

  /* ---------- the window's parts ---------- */
  const T = new Tracks({
    lowY: 0, upY: 0, tilt: 0, lock: 0, latch: 0, e1: 0, e2: 0, e3: 0, e4: 0, wipe: 2, wipeGlow: 0, seal: 0, sealGlow: 0,
    day: 0, dim: 0, halo: 0, haloZ: 0, sun: 1, envLight: 1, keyLight: 1.5, rim: .16, veil: 0, turn: 0, bob: 0
  });
  const REST = { lowY: 0, upY: 0, tilt: 0, lock: 0, latch: 0, e1: 0, e2: 0, e3: 0, e4: 0, seal: 0, sealGlow: 0, wipeGlow: 0 };
  const PARTS = Object.keys(REST);
  function poseWindow() {
    const { n, rest } = win, v = T.v; if (!n) return;
    n.sash_lower.position.y = rest.sash_lower.y + v.lowY; n.sash_upper.position.y = rest.sash_upper.y - v.upY;
    n.sash_lower_tilt.rotation.x = v.tilt;
    if (n.lock_lever_L) n.lock_lever_L.rotation.y = -v.lock * win.can.leverOpen;
    if (n.lock_lever_R) n.lock_lever_R.rotation.y = v.lock * win.can.leverOpen;
    if (n.latch_L) n.latch_L.position.x = rest.latch_L.x + v.latch * win.can.latchSlide;
    if (n.latch_R) n.latch_R.position.x = rest.latch_R.x - v.latch * win.can.latchSlide;
    const put = (k, e, z) => { const o = n[k]; if (!o) return; o.position.z = rest[k].z + e * z; o.scale.setScalar(1 - .035 * clamp(e * 3)); };
    put('lower_glass_outer', v.e1, .13); put('lower_lowe', v.e2, .235); put('lower_spacer', v.e3, .34); put('lower_glass_inner', v.e4, .46);
    const g0 = win.mats.glass.userData.u; g0.uHaze.value = lerp(.05, .13, v.e1); g0.uShine.value = lerp(.8, 1.15, v.e1);
    if (n.lower_lowe) win.mats.lowe.userData.u.uShow.value = .12 + clamp(v.e2 * 2) * .88;
    win.squash(v.seal);
    win.mats.seal.emissiveIntensity = v.sealGlow;
    win.line.power.value = v.sealGlow * smooth(part(v.seal, .2, 1)) * smooth(part(v.lowY, .03, 0)); win.line.mesh.visible = win.line.power.value > .01;
    const g = win.mats.grid.userData.u; g.uWipe.value = v.wipe; g.uWipeGlow.value = v.wipeGlow;
    win.root.rotation.y = v.turn;
  }

  /* ---------- shots ---------- */
  const shots = {
    gift: () => { const b = gift.all; return { yaw: 27, pitch: 17, margin: .84, points: corners(-gift.half * 1.02, 0, -gift.half * 1.02, gift.half * 1.02, b.max.y, gift.half * 1.02) }; },
    home: () => ({ yaw: 24, pitch: 6, margin: .90, points: frame() }),
    open: () => ({ yaw: 24, pitch: 6, margin: .90, points: frame() }),
    tilt: () => { const h = win.low.max.y - win.low.min.y; return { yaw: 48, pitch: 14, margin: .93, points: [...frame(), [win.low.min.x, win.low.min.y + h * .72, h * .80], [win.low.max.x, win.low.min.y + h * .72, h * .80]] }; },
    glass: () => { const b = win.low, h = b.max.y - b.min.y; return { yaw: 58, pitch: 14, margin: .92, points: corners(b.min.x, b.min.y + h * .02, 0, b.max.x, b.max.y - h * .02, .50) }; },
    lock: () => { const y = win.low.max.y - .012; return { yaw: 47, pitch: 33, margin: .97, points: corners(-.20, y - .03, -.02, .20, y + .03, .05) }; },
    seal: () => ({ yaw: 38, pitch: 17, margin: .95, points: corners(win.all.min.x * .55, 0, 0, win.all.max.x, .27, .06) }),
    grid: () => { const b = win.up; return { yaw: 14, pitch: 4, margin: .95, points: corners(b.min.x, b.min.y, 0, b.max.x, b.max.y, .02) }; },
    unlock: () => ({ yaw: 13, pitch: 4, margin: .84, points: frame() })
  };
  const frame = () => { const b = win.all; return corners(b.min.x, 0, b.min.z, b.max.x, b.max.y, b.max.z); };
  const anchor = {
    open: () => new Vector3(0, win.low.max.y + T.v.lowY, .05),
    tilt: () => tiltTop(), glass: () => new Vector3(0, (win.low.min.y + win.low.max.y) / 2, .3),
    lock: () => new Vector3(win.low.max.x * .47, win.low.max.y + .02, .04), seal: () => new Vector3(win.all.max.x * .35, win.low.min.y, .06),
    grid: () => new Vector3(0, (win.up.min.y + win.up.max.y) / 2, 0)
  };
  const tiltTop = () => { const h = win.low.max.y - win.low.min.y, a = T.v.tilt; return new Vector3(0, win.low.min.y + T.v.lowY + h * Math.cos(a), h * Math.sin(a)); };

  /* ---------- the six features: times are seconds from the tap ---------- */
  let active = null, pending = null;
  const F = {
    open: { stop: 1.15, keep: ['lock'], run() { T.to('lock', 1, { at: 0, dur: .30, curve: ease.inOut2 }).to('lowY', win.travel, { at: .35, dur: .80, curve: ease.glide }); say(.04, 'lock_open'); say(.34, 'slide'); say(1.13, 'seat'); settle('lowY', 1.15, win.travel, .006); } },
    tilt: { stop: 1.50, keep: ['lock', 'lowY'], run() { T.to('lock', 1, { at: 0, dur: .26, curve: ease.inOut2 }).to('lowY', .055, { at: .10, dur: .38, curve: ease.inOut2 }).to('latch', 1, { at: .34, dur: .20, curve: ease.out3 }).to('tilt', win.lean + .04, { at: .55, dur: .95, curve: ease.swing }); say(.03, 'lock_open'); say(.36, 'unlatch'); say(.55, 'tilt'); settle('tilt', 1.50, win.lean, -.035); } },
    glass: { stop: 1.40, run() { ['e1', 'e2', 'e3', 'e4'].forEach((k, i) => { T.to(k, 1, { at: .40 + i * .20, dur: .42, curve: ease.out3 }); say(.42 + i * .20, 'glass' + (i + 1)); T.call(.52 + i * .20, () => (labels.shown = i + 1)); }); } },
    lock: { stop: .90, keep: ['lock'], run() { T.to('lock', 1, { at: .05, dur: .40, curve: ease.inOut3 }).to('lock', 0, { at: .50, dur: .40, curve: ease.snap }); say(.08, 'lock_open'); say(.80, 'lock_snap'); T.call(.83, () => { nudge.t = 0; nudge.s = .0035; }); } },
    seal: { stop: 1.20, keep: ['lock', 'lowY'], run() { T.to('lock', 1, { at: 0, dur: .22, curve: ease.inOut2 }).to('lowY', .20, { at: .10, dur: .45, curve: ease.inOut3 }).to('sealGlow', .55, { at: .30, dur: .35 }).to('lowY', .014, { at: .58, dur: .42, curve: ease.in2 }).to('lowY', 0, { at: 1.0, dur: .20, curve: ease.out3 }).to('seal', 1, { at: .98, dur: .22, curve: ease.out3 }).to('sealGlow', 1.5, { at: 1.0, dur: .20 }).to('sealGlow', .85, { at: 1.3, dur: .7 }); say(.10, 'slide', { gain: .5 }); say(1.0, 'seal'); T.call(.40, () => (labels.shown = 1)); } },
    grid: { stop: 1.05, run() { T.set({ wipe: 1.6, wipeGlow: 1 }); T.to('wipe', -.75, { at: 0, dur: .40, curve: ease.inOut2 }).to('wipe', 1.6, { at: .45, dur: .60, curve: ease.inOut2 }).to('wipeGlow', 0, { at: 1.05, dur: .4 }); say(.02, 'grid', { rate: .84 }); say(.45, 'grid'); } }
  };
  const say = (at, name, opts) => T.call(at, () => cue(name, opts));
  const settle = (name, at, to, size) => T.to(name, to + size, { at, dur: .09, curve: ease.out2 }).to(name, to, { at: at + .09, dur: .22, curve: ease.inOut2 });
  const nudge = { t: 9, s: 0 };
  const labels = { shown: 0, was: [] };
  const GLASS = [['outer', 'Outer pane', 'lower_glass_outer', .82], ['lowe', 'Low-E coating', 'lower_lowe', .60], ['space', 'Insulating space', 'lower_spacer', .38], ['inner', 'Inner pane', 'lower_glass_inner', .16]];
  function placeLabels() {
    const list = [];
    if (active === 'glass' && win.ready) GLASS.forEach(([id, text, node, up], i) => { const b = win.low, p = new Vector3(lerp(b.min.x, b.max.x, .5), lerp(b.min.y, b.max.y, up), win.n[node].position.z + (win.n.igu?.position.z || 0) + win.n.sash_lower.position.z + win.n.sash_lower_tilt.position.z); list.push({ id, text, ...rig.project(p), show: labels.shown > i }); });
    if (active === 'seal' && win.ready) list.push({ id: 'seal', text: 'Bulb seal', ...rig.project(new Vector3(win.all.max.x * .30, win.low.min.y + .01, .055)), show: labels.shown > 0 });
    const ids = list.map(l => l.id);
    labels.was.filter(l => !ids.includes(l.id)).forEach(l => emit('label', { ...l, show: false }));
    list.forEach(l => emit('label', l)); labels.was = list;
  }
  function home(dur, keep = []) { PARTS.forEach(k => { if (!keep.includes(k) && Math.abs(T.v[k] - REST[k]) > 1e-4) T.to(k, REST[k], { dur, curve: ease.inOut2 }); }); }
  function payUp() { if (pending) { const p = pending; pending = null; p.done(rig.project(anchor[p.name]())); } }
  async function play(name) {
    if (!win.ready) await loadWindow();
    if (mode !== 'window') showWindow({ instant: true });
    payUp(); T.clear(PARTS.concat('wipe')); T.calls = []; T.v.wipe = 2; labels.shown = 0;
    const same = active === name; active = name;
    const f = F[name];
    rig.release();
    if (reducedMotion) {
      await fade(.12, () => { T.set(REST); T.set(END[name]()); labels.shown = 9; rig.to(shots[name](), 0); });
      return rig.project(anchor[name]());
    }
    home(.35, f.keep); rig.to(shots[name](), same ? .3 : .62, ease.inOut3);     // the last part goes back while the camera travels
    f.run(); invalidate();
    return new Promise(done => { pending = { name, done }; T.call(f.stop, payUp); });
  }
  const END = {
    open: () => ({ lock: 1, lowY: win.travel }), tilt: () => ({ lock: 1, latch: 1, lowY: .055, tilt: win.lean }), glass: () => ({ e1: 1, e2: 1, e3: 1, e4: 1 }),
    lock: () => ({ lock: 0 }), seal: () => ({ seal: 1, sealGlow: .85 }), grid: () => ({ wipe: 2 })
  };
  // sliders and switches, once the gift is unlocked
  function setControl(name, x) {
    if (!win.ready || mode !== 'window') return;
    if (active !== name) { payUp(); T.clear(); T.v.wipe = 2; home(.3); active = name; rig.to(shots[name](), .6); }
    const go = (k, to, dur = .16) => { T.clear([k]); T.to(k, to, { dur, curve: ease.out2 }); };
    if (name === 'open') { go('lock', 1); go('lowY', x * win.travel); }
    if (name === 'tilt') { go('lock', x > 0 ? 1 : 0); go('latch', x > 0 ? 1 : 0); go('lowY', x > 0 ? .055 : 0); go('tilt', x * win.lean); }
    if (name === 'glass') { [1, 2, 3, 4].forEach(i => go('e' + i, clamp(x * 1.6 - (i - 1) * .2))); labels.shown = x > .12 ? 9 : 0; }
    if (name === 'lock') { T.clear(['lock']); T.to('lock', x > .5 ? 0 : 1, { dur: .4, curve: x > .5 ? ease.snap : ease.inOut3 }); if (x > .5) say(.32, 'lock_snap'); else say(.02, 'lock_open'); }
    if (name === 'seal') { go('lock', x < 1 ? 1 : 0); go('lowY', (1 - x) * .20); go('seal', smooth(part(x, .9, 1))); go('sealGlow', .6 + x * .3); labels.shown = 9; }
    if (name === 'grid') { T.clear(['wipe', 'wipeGlow']); T.v.wipeGlow = 1; T.v.wipe = Math.min(T.v.wipe, 1.6); T.to('wipe', x > .5 ? 1.6 : -.75, { dur: .5, curve: ease.inOut2 }).to('wipeGlow', 0, { at: .5, dur: .3 }); }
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
    mode = 'opening'; Object.assign(op, { on: true, t: 0, hit: null, holds: 0, said: 0, cues: 0, skip: 0, yaw0: gift.root.rotation.y, instead: false, seen: false });
    if (reducedMotion) return (async () => { if (!win.ready) await Promise.race([loadWindow(), new Promise(r => setTimeout(r, 2400))]); if (!win.ready) await loadWindow(); emit('windowInView'); await fade(.20, () => showWindow({ instant: true })); })();
    cue('crouch');
    return new Promise(done => { op.done = done; invalidate(); });
  }
  function skipOpen() {
    if (!op.on || op.skip || op.t < .60) return;
    if (op.hit === null) { if (win.ready) op.hit = op.t; else return; }   // a tap also ends the wait
    if (op.t - op.hit > .80 || op.t < .60) return;
    op.skip = op.t; fade(.15, () => { land(true); }, .30); setTimeout(finishOpen, manual ? 0 : 450);
  }
  function land(all) {              // the state everything reaches at the end of the opening
    mode = 'window'; op.on = false; active = null; paper.hide(); beam.mesh.visible = false; halo.mesh.visible = false;
    if (gift.ready) gift.root.visible = false;
    scene.environment = env.day.texture;
    T.clear(); T.set({ ...REST, wipe: 2, day: 1, dim: 0, halo: 0, sun: 1, envLight: 1, keyLight: DAYKEY, turn: 0, bob: 0, rim: .16 });
    if (win.ready) { shineUp(0); win.root.visible = true; win.root.position.y = 0; win.root.scale.setScalar(1); if (still) still.visible = false; }
    if (all) rig.to(shots.home(), 0);
    invalidate();
  }
  const DAYKEY = 2.3, GIFTKEY = 1.5;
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
    const u = part(h, 0, .62); n.lid.visible = u < 1;
    n.lid.position.set(gift.lidX - .95 * h - .5 * h * h, gift.lidY + 3.9 * h - 1.5 * h * h, gift.lidZ - 1.30 * h);
    n.lid.rotation.set(2.5 * h + 1.0 * h * h, 1.2 * h, 2.2 * h);      // the top turns toward the visitor, so the bow is seen coming undone
    const rel = ease.out3(part(h, 0, .22)); gift.release(rel); gift.tails.forEach(s => s(rel)); gift.sway.forEach((s, i) => s(Math.sin(h * 16 + i * 2) * .9));
    gift.seam.power.value = 1.1 * (1 - part(h, 0, .18)); gift.seam.group.visible = h < .18;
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
    const who = op.instead ? still : win.root;
    if (who) {
      who.visible = h > .05;
      if (op.instead) { who.position.set(0, float, 0); who.rotation.y = rig.at.yaw * Math.PI / 180; const s = 1.4 * Math.max(.03, grow); who.scale.y = s; }
      else { who.position.y = float + .02 * (1 - part(h, .9, 1.1)); who.scale.set(1, Math.max(.03, grow), lerp(.22, 1, ease.inOut2(part(h, .22, .70)))); shineUp(1 - smooth(part(h, .24, .62))); T.v.turn = turn + 24 * Math.PI / 180 * (1 - ease.inOut3(part(h, .25, 1.0))); T.v.bob = float; }
    }
    if (op.instead && win.ready && h > 1.2) { op.instead = false; land(false); }
    once(7, 1.10, h, () => { cue('land'); emit('buzz', { ms: 28 }); nudge.t = 0; nudge.s = .010; });
    // the box sinks through the floor
    const sink = ease.in2(part(h, 1.00, 1.30)); gift.root.position.y = -.10 * sink; if (h > 1.30) gift.root.visible = false;
    once(8, 1.30, h, finishOpen);
    if (h >= 1.95) { if (op.instead) { if (t > 8) emit('toolate'); } else { op.on = false; land(false); } }
  }
  function shineUp(k) { for (const m of ['vinyl', 'vinyl_bead', 'hardware', 'grid']) { const x = win.mats[m]; if (!x.userData.lit) { x.userData.lit = true; x.emissive.set('#f3ffd2'); } x.emissiveIntensity = k * 1.6; } }   // the window arrives as a line of light
  function strike() {
    cue('pop'); emit('buzz', { ms: 40 }); emit('hit');
    rig.kick.push = 1; if (win.ready) rig.to(shots.home(), 1.05, ease.inOut3);
    nudge.t = 0; nudge.s = .016; room.u.uRim.value = .16;
  }

  /* ---------- the unlock ---------- */
  function dim() {
    payUp(); T.clear(); labels.shown = 0; active = null; home(.42); T.v.wipe = 2; rig.release();
    T.to('dim', 1, { dur: .50, curve: ease.inOut2 }).to('envLight', .02, { dur: .28, curve: ease.inOut2 }).to('envLight', .95, { at: .29, dur: .34, curve: ease.out2 }).to('keyLight', 0, { dur: .28, curve: ease.inOut2 }).to('halo', .30, { at: .20, dur: .45 });
    T.call(.285, () => { scene.environment = env.night.texture; });      // the daylight studio gives way to the dark one while nothing can be seen
    if (!reducedMotion) rig.to(shots.unlock(), .62, ease.inOut3); else rig.to(shots.unlock(), 0);
    invalidate();
  }
  function burst() {
    T.to('halo', reducedMotion ? .5 : 1.7, { dur: .07, curve: ease.out2 }).to('halo', .52, { at: .08, dur: .9, curve: ease.out3 }).to('envLight', 2.6, { dur: .08 }).to('envLight', 1.15, { at: .1, dur: .9, curve: ease.out3 });
    invalidate();
  }
  function daylight() {
    T.clear(['dim', 'envLight', 'keyLight', 'halo']);
    T.calls = []; T.to('dim', 0, { at: .1, dur: .50, curve: ease.inOut2 }).to('envLight', .02, { dur: .18 }).to('envLight', 1, { at: .20, dur: .40 }).to('keyLight', DAYKEY, { at: .20, dur: .40 }).to('halo', 0, { dur: .3 });
    T.call(.19, () => { scene.environment = env.day.texture; });
    if (win.ready) rig.to(shots.home(), reducedMotion ? 0 : .7); invalidate();
  }

  // cross-fade through a soft veil: used by skip and by reduced motion
  let fading = null;
  function fade(down, middle, up = down) {
    return new Promise(done => { fading = { t: 0, down, up, middle, done, half: false }; veil.colour.value.set(.86, .91, .96); invalidate(); });
  }

  /* ---------- showing things ---------- */
  function showGift() {
    mode = 'gift'; active = null; Object.assign(op, { on: false, breath: false, froze: false, hit: null, done: null }); box.t = 0; T.clear();
    T.set({ ...REST, wipe: 2, day: 0, dim: 0, halo: 0, envLight: 1, keyLight: GIFTKEY, turn: 0 });
    scene.environment = env.gift.texture; if (win.root) win.root.visible = false; if (still) still.visible = false;
    if (gift.ready) { const n = gift.n; gift.root.visible = true; ['wall_front', 'wall_back', 'wall_left', 'wall_right'].forEach(k => n[k].rotation.set(0, 0, 0)); gift.release(0); gift.tails.forEach(s => s(0)); poseGift({}); rig.kick.push = 1; rig.release(true); rig.to(shots.gift(), 0); }
    paper.hide(); beam.mesh.visible = halo.mesh.visible = veil.mesh.visible = false; labels.shown = 0; placeLabels(); invalidate();
  }
  function showWindow() { if (env.day === null) lightRooms('day'); land(true); rig.release(true); }

  /* ---------- drawing ---------- */
  let raf = 0, last = 0, stopped = false, frames = [], slow = 0, sinceShift = 0;
  const invalidate = () => { if (!raf && !stopped && !manual && !document.hidden) { raf = requestAnimationFrame(tick); } };
  function busy() { return mode === 'opening' || op.on || (mode === 'gift' && gift.ready && !reducedMotion && box.t < 47) || T.busy || rig.busy || !!fading || nudge.t < .5 || warm; }
  function tick(now) {
    raf = 0; const real = last ? (now - last) / 1000 : 1 / 60; last = now;
    if (real < .5) watch(real);
    // a slow phone draws fewer pictures, but everything still happens on time
    let left = Math.min(.4, real); do { const dt = Math.min(.05, left); step(dt); left -= dt; } while (left > .001);
    draw();
    if (busy()) invalidate(); else last = 0;
  }
  function step(dt) {
    clock += dt; nudge.t += dt;
    const k = nudge.t < .5 ? nudge.s * Math.exp(-nudge.t * 9) : 0; rig.kick.y = k * rig.size[1] * Math.sin(nudge.t * 46); rig.kick.x = k * rig.size[1] * .5 * Math.sin(nudge.t * 37 + 1);
    T.step(dt);
    if (mode === 'gift' && gift.ready) idleGift(dt);
    if (op.on) stepOpen(dt);
    if (fading) { const f = fading; f.t += dt; veil.mesh.visible = true; if (f.t < f.down) veil.alpha.value = f.t / f.down; else { if (!f.half) { f.half = true; f.middle(); } veil.alpha.value = 1 - clamp((f.t - f.down) / f.up); if (f.t >= f.down + f.up) { veil.mesh.visible = false; veil.colour.value.set(1, 1, 1); fading = null; f.done(); } } }
    rig.step(dt);
    if (win.root?.visible) poseWindow();
    const v = T.v; room.cast.material.opacity = lerp(.05, .20, v.day) * (1 - v.dim * .7); room.u.uDay.value = v.day; room.u.uDim.value = v.dim; scene.environmentIntensity = v.envLight; key.intensity = v.keyLight;
    room.u.uGlow.value = op.on ? halo.power.value * .9 : v.halo;
    // contact shadows
    const f = room.u, spread = op.on && op.hit !== null ? smooth(part(op.t - op.hit, .34, .74)) : 0, sunk = op.on && op.hit !== null ? part(op.t - op.hit, 1.0, 1.3) : 0;
    if (mode === 'gift' || (op.on && sunk < 1)) {
      const a = gift.half || .41, r = gift.root?.rotation.y || 0; f.uFoot.value.set(a + spread * (gift.tall || .6), a, 0, 0); f.uTurn.value.set(Math.cos(r), Math.sin(r)); f.uLift.value = gift.root ? clamp(gift.root.position.y * 2, 0, .2) : 0; f.uShade.value = gift.ready ? (1 - spread * .45) * Math.max(0, 1 - sunk * 1.8) : 0;
      f.uFoot2.value.set(a, a + spread * (gift.tall || .6), 0, 0); f.uShade2.value = spread * .55 * Math.max(0, 1 - sunk * 1.8);
    } else {
      const b = win.all; if (b) { f.uFoot.value.set((b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2, 0, (b.max.z + b.min.z) / 2); }
      f.uTurn.value.set(Math.cos(v.turn), Math.sin(v.turn)); f.uLift.value = v.bob; f.uShade.value = win.root?.visible || still?.visible ? 1 : 0; f.uShade2.value = 0;
    }
    if (labels.was.length || active === 'glass' || active === 'seal') placeLabels();
  }
  const mid = new Vector3();
  function draw() {
    if (lost) return;
    const dpr = renderer.getPixelRatio(), p = rig.project(mid.set(0, mode === 'window' || op.hit !== null ? .62 : .38, 0));
    room.u.uFocus.value.set(p.x * dpr, (rig.size[1] - p.y) * dpr);
    if (warm) {   // draw the window once, unseen, so its first real frame does not stutter
      warm = false; const was = win.root.visible, e = scene.environment; win.root.visible = true; scene.environment = env.day.texture; paper.at(.2); veil.mesh.visible = true; renderer.render(scene, rig.cam);
      win.root.visible = was; scene.environment = e; if (!op.on) paper.hide(); veil.mesh.visible = !!fading;
    }
    renderer.render(scene, rig.cam);
  }
  function watch(dt) {   // step down if this phone cannot keep up
    frames.push(dt); if (frames.length > 90) frames.shift(); sinceShift += dt;
    if (quality !== 'auto' || sinceShift < 1.5) return;
    slow = dt > 1 / 45 ? slow + dt : Math.max(0, slow - dt * 1.5);
    if (slow > 1.1) { const i = LEVELS.indexOf(level); slow = 0; sinceShift = 0; if (i > 0) setLevel(LEVELS[i - 1]); else if (average() < 14) emit('tooslow', { fps: average() }); }
  }
  const average = () => (frames.length ? frames.length / frames.reduce((a, b) => a + b, 0) : 0);
  function setLevel(l) {
    level = l; const s = SETTINGS[l];
    renderer.shadowMap.enabled = s.shadow > 0; key.castShadow = s.shadow > 0; room.cast.visible = s.cast;
    if (s.shadow) { key.shadow.mapSize.set(s.shadow, s.shadow); key.shadow.map?.dispose(); key.shadow.map = null; }
    paper.sets.forEach((x, i) => (x.m.count = Math.min(x.bits.length, paperCount(l)[i])));
    resize(); emit('quality', { level: l });
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, SETTINGS[level].ratio)); renderer.setSize(w, h, false);
    const v = renderer.getDrawingBufferSize(new Vector2()); room.u.uRes.value.copy(v); rig.resize(w, h); rig.place();
    if (mode !== 'none' && !manual && !stopped) { step(0); draw(); } invalidate();
  }

  /* ---------- hands ---------- */
  const fingers = new Map(); let moved = 0, downAt = 0, apart = 0;
  const ray = new Raycaster();
  const spot = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onDown(e) { canvas.setPointerCapture?.(e.pointerId); fingers.set(e.pointerId, spot(e)); if (fingers.size === 1) { moved = 0; downAt = performance.now(); } apart = gap(); rig.held = mode === 'window'; }
  const gap = () => { const a = [...fingers.values()]; return a.length > 1 ? Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) : 0; };
  function onMove(e) {
    const p = fingers.get(e.pointerId); if (!p) return; const q = spot(e), dx = q[0] - p[0], dy = q[1] - p[1]; fingers.set(e.pointerId, q); moved += Math.abs(dx) + Math.abs(dy);
    if (mode !== 'window') return;
    if (fingers.size === 1) rig.drag(dx, dy); else { const g = gap(); if (apart && g) rig.zoom(apart / g); apart = g; }
    invalidate();
  }
  function onUp(e) {
    if (!fingers.delete(e.pointerId)) return; apart = gap(); if (fingers.size) return; rig.held = false; rig.idle = 0; invalidate();
    if (e.type === 'pointerup' && moved < 12 && performance.now() - downAt < 600) emit('tap', { mode, feature: mode === 'window' ? partAt(...spot(e)) : null });
  }
  const PART = { lock_: 'lock', keeper: 'lock', latch: 'tilt', upper_: 'grid', lower_g: 'glass', lower_l: 'glass', lower_s: 'glass', igu: 'glass', bulb: 'seal', lower_: 'open', lift: 'open', frame: null };
  function partAt(x, y) {
    if (!win.ready) return null; ray.setFromCamera(new Vector2(x / rig.size[0] * 2 - 1, 1 - y / rig.size[1] * 2), rig.cam);
    const hit = ray.intersectObject(win.root, true)[0]; let o = hit?.object;
    while (o) { for (const k in PART) if (o.name.startsWith(k)) return PART[k]; o = o.parent; }
    return null;
  }
  const onWheel = e => { if (mode !== 'window') return; e.preventDefault(); rig.zoom(1 + e.deltaY * .0012); invalidate(); };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('wheel', onWheel, { passive: false });

  /* ---------- losing and regaining the graphics chip, hidden tabs, turning the phone ---------- */
  let lost = false;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; const day = scene.environment === env.day?.texture; env.gift = null; const had = !!env.day; env.day = env.night = null; lightRooms(had ? 'both' : 'gift'); scene.environment = day ? env.day.texture : env.gift.texture; renderer.shadowMap.needsUpdate = true; resize(); invalidate(); });
  const onHide = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; } else invalidate(); };
  document.addEventListener('visibilitychange', onHide);
  const seen = new ResizeObserver(resize); seen.observe(canvas);
  setLevel(level);

  return {
    kind: '3d', loadBox, loadWindow, showGift, showWindow, open, skipOpen, play, setControl, dim, burst, daylight,
    setInsets(i, now = mode === 'none' || reducedMotion) { rig.setInsets(i, now); invalidate(); },
    nudge(dx, dy) { rig.drag(dx, dy); rig.idle = 0; invalidate(); },
    pause() { stopped = true; cancelAnimationFrame(raf); raf = 0; last = 0; }, resume() { stopped = false; invalidate(); },
    reset() { showGift(); },
    on(name, fn) { (listeners[name] ||= []).push(fn); return () => (listeners[name] = listeners[name].filter(x => x !== fn)); },
    stats: () => ({ fps: Math.round(average()), level, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio: renderer.getPixelRatio(), windowReady: win.ready }),
    dispose() { stopped = true; cancelAnimationFrame(raf); seen.disconnect(); document.removeEventListener('visibilitychange', onHide); renderer.dispose(); },
    // for tests and for making the picture version: move time by hand
    _: { cutout(on) { room.wall.visible = room.cast.visible = !on; room.u.uCut.value = on ? 1 : 0; renderer.setClearAlpha(on ? 0 : 1); }, advance(dt, n = 1) { for (let i = 0; i < n; i++) step(dt); draw(); }, draw, setLevel, rig, T, win, gift, scene, renderer, room, key, op, shots, get mode() { return mode; } }
  };
}
