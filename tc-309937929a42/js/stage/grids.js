// The bars of a window grid, built to the size of the glass in both sashes: three patterns in three styles.
// Loaded only when somebody makes the window their own (js/yours.js). Every measure is in meters.
import { BufferGeometry, Float32BufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, Vector3, Vector4 } from '../../vendor/three.js';
import { windowMaterials, duskFor } from './look.js';

// WHERE THE BARS RUN, in each sash: [across, up] are the places of the upright and of the level bars.
// w and h are half the glass that can be seen, from its middle. EDGE is how far a bar near the side stands from it.
//   Colonial: six equal panes in each sash
//   Prairie:  four long bars near the edges of each sash, with a small square in every corner
//   French:   a bar on the left and on the right, and one across the middle
const EDGE = .088;
const PATTERNS = {
  colonial: (w, h) => [[-w / 3, w / 3], [0]],
  prairie: (w, h) => [[EDGE - w, w - EDGE], [EDGE - h, h - EDGE]],
  french: (w, h) => [[EDGE - w, w - EDGE], [0]]
};

// THE SHAPE OF A BAR, cut across: half of its face from the middle outward, as [from the middle, forward].
// flat and contoured lie between the panes and have the same face on both sides. sdl stands on the glass, inside and out.
const SHAPES = {
  flat: { both: true, face: [[0, .0028], [.0076, .0028], [.0083, .0021]] },
  // a raised middle, a hollow on each side of it and a rounded edge
  contoured: { both: true, face: [[0, .0068], [.0030, .0068], [.0038, .0063], [.0047, .0051], [.0057, .0043], [.0070, .0040], [.0085, .0037], [.0098, .0030], [.0107, .0019], [.0110, .0008]] },
  // steep putty-like sides and a narrow flat front
  sdl: { both: false, face: [[0, .0118], [.0036, .0118], [.0046, .0113], [.0058, .0098], [.0072, .0075], [.0088, .0056], [.0102, .0046], [.0110, .0040]] }
};

// the whole outline, once around. A bar on the glass begins at the glass
function outline({ both, face }) {
  const right = face.slice(1), left = face.slice(1).reverse().map(([u, z]) => [-u, z]), front = [...left, ...right];
  const last = face[face.length - 1][0];
  return both ? [...front, ...front.map(([u, z]) => [-u, -z])] : [[-last, .0003], ...front, [last, .0003]];
}

// one bar for each line, as triangles. What lies farther out than split takes the color of the outside. Where two cross they run through each other, which makes a clean joint
function build(lines, shape, half, middle, facing, rest, split) {
  const ring = outline(shape), n = ring.length, position = [], normal = [], at = [];
  const edge = ring.map(([u, z], i) => { const [u2, z2] = ring[(i + 1) % n], l = Math.hypot(u2 - u, z2 - z); return [(z - z2) / l, (u2 - u) / l]; });      // which way each side looks
  const soft = (i, k) => { const a = edge[i], b = edge[(k + n) % n]; if (a[0] * b[0] + a[1] * b[1] < .72) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };      // rounded where the outline bends a little, sharp where it turns
  const put = (upright, along, off, [u, z], [nu, nz]) => {
    const x = upright ? off + u : along, y = upright ? along : off + u, p = [middle.x + x, middle.y + y, middle.z + z * facing];
    position.push(...p); normal.push(...(upright ? [nu, 0, nz * facing] : [0, nu, nz * facing])); at.push(p[0] + rest.x, p[1] + rest.y, p[2] + rest.z, split);
  };
  lines.forEach((list, k) => list.forEach(off => {
    const upright = k === 0, reach = upright ? half.h : half.w, turned = upright !== facing > 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = soft(i, i - 1), b = soft(i, i + 1), A = [-reach, ring[i], a], B = [-reach, ring[j], b], C = [reach, ring[j], b], D = [reach, ring[i], a];
      for (const [along, p, dir] of turned ? [A, C, B, A, D, C] : [A, B, C, A, C, D]) put(upright, along, off, p, dir);
    }
  }));
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3)); g.setAttribute('normal', new Float32BufferAttribute(normal, 3)); g.setAttribute('rest', new Float32BufferAttribute(at, 4));
  return g;
}

// the shadow that the bars on the glass throw on it. It is worked out here, so that phones without real shadows have it too
const shadow = (bars, offset, uniforms, goes) => new ShaderMaterial({
  uniforms: { uBars: { value: bars }, uOff: { value: offset }, uWipe: uniforms.uWipe }, transparent: true, depthWrite: false, toneMapped: false,
  vertexShader: 'varying vec2 vAt; void main(){ vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vAt; uniform vec4 uBars[${bars.length}]; uniform vec2 uOff; uniform float uWipe;
    float box(vec2 p, vec4 b, float s){ vec2 d = abs(p - b.xy) - b.zw; return (1.0 - smoothstep(-s, s, d.x)) * (1.0 - smoothstep(-s, s, d.y)); }
    void main(){
      if ((vAt.x * .8 + vAt.y * .6 - uWipe) * ${goes ? '-1.0' : '1.0'} > 0.0) discard;
      float k = 0.0;
      for (int i = 0; i < ${bars.length}; i++) k = max(k, max(box(vAt - uOff, uBars[i], .0065) * .34, box(vAt, uBars[i], .0045) * .42));
      gl_FragColor = vec4(.02, .045, .085, k);
    }`
});

export function createGrids(win) {
  const { n, rest } = win;
  // Two of everything: the bars that come and the bars that go. The same band of light does both in one pass
  const fresh = () => { const m = windowMaterials({ paint: win.paint }).grid; m.name = 'grid'; return m; };
  const leaving = m => { const was = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { was.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('if (wipeD > 0.0) discard;', 'if (wipeD < 0.0) discard;'); }; m.customProgramCacheKey = () => 'grid going'; return m; };
  // the bars on the inside of the glass have their own two: seen from the yard they stand in the shade of the room
  const coming = fresh(), going = leaving(fresh()), roomIn = fresh(), roomOut = leaving(fresh());
  const wipe = coming.userData.u; for (const m of [going, roomIn, roomOut]) { m.userData.u.uWipe = wipe.uWipe; m.userData.u.uWipeGlow = wipe.uWipeGlow; }
  const dusk = duskFor({ coming, going, roomIn, roomOut }), INDOORS = [.30, .29, .28];

  // where a part stands while nothing has moved
  const home = node => { const v = new Vector3(); for (let o = node; o && o !== win.root; o = o.parent) v.add(rest[o.name] || o.position); return v; };
  // the glass of one sash: its size, its middle, and the parts that carry the bars
  function sash(outer, inner, spacer) {
    const box = m => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox; }, a = box(outer), b = box(inner);
    const w = (a.max.x - a.min.x) / 2 - .001, h = (a.max.y - a.min.y) / 2 - .0012, x = (a.max.x + a.min.x) / 2, y = (a.max.y + a.min.y) / 2;
    const place = (node, z, facing) => ({ node, facing, middle: new Vector3(x, y, z), rest: home(node) });
    const gap = (a.max.z + home(outer).z + b.min.z + home(inner).z) / 2;
    return { w, h, gap, between: place(spacer, gap - home(spacer).z, 1), out: place(outer, a.min.z, -1), in: place(inner, b.max.z, 1) };
  }
  const sashes = [sash(n.lower_glass_outer, n.lower_glass_inner, n.lower_spacer), sash(n.upper_glass_outer, n.upper_glass_inner, n.upper_spacer)];
  const FRAME = .0078;      // bars between the panes end at the metal frame around the space

  const sets = new Map();
  function make(pattern, style) {
    const id = pattern + ' ' + style; if (sets.has(id)) return sets.get(id);
    const shape = SHAPES[style], list = [];
    for (const s of sashes) {
      const lines = PATTERNS[pattern](s.w, s.h);
      for (const p of shape.both ? [s.between] : [s.out, s.in]) {
        const half = shape.both ? { w: s.w - FRAME, h: s.h - FRAME } : s, bar = new Mesh(build(lines, shape, half, p.middle, p.facing, p.rest, s.gap + (shape.both ? shape.face[shape.face.length - 1][1] - .0002 : 0)), coming), room = p === s.in;
        bar.castShadow = bar.receiveShadow = true; list.push({ mesh: bar, node: p.node, come: room ? roomIn : coming, go: room ? roomOut : going });
        // the band of light passes both sashes at once, so its way is measured from the middle of each
        if (shape.both) continue;
        const wide = shape.face[shape.face.length - 1][0], tall = shape.face[0][1], bars = [...lines[0].map(v => new Vector4(v, 0, wide, s.h)), ...lines[1].map(v => new Vector4(0, v, s.w, wide))];
        const off = { x: tall * .75 * p.facing, y: -tall * 1.05 }, plane = new PlaneGeometry(s.w * 2, s.h * 2), looks = [false, true].map(goes => shadow(bars, off, wipe, goes));
        if (p.facing < 0) plane.rotateY(Math.PI);
        const shade = new Mesh(plane, looks[0]); shade.position.copy(p.middle); shade.position.z += .0006 * p.facing; shade.renderOrder = 6; list.push({ mesh: shade, node: p.node, come: looks[0], go: looks[1] });
      }
    }
    // the bars are wiped by their own place on the pane, as the model's grid is
    list.forEach(e => { e.mesh.name = 'lower_grid'; e.mesh.visible = false; if (e.node.name.startsWith('upper')) e.mesh.name = 'upper_grid_own'; e.node.add(e.mesh); });
    sets.set(id, list); return list;
  }

  let now = null, before = null, pattern = '', style = '';      // '' is the grid the window came with
  const own = [{ mesh: n.upper_grid, come: n.upper_grid.material, go: going }], NONE = [];
  const set = (list, k) => list.forEach(e => { e.mesh.material = e[k]; e.mesh.visible = true; });
  const hide = list => list.forEach(e => { e.mesh.visible = false; e.mesh.material = e.come; });
  now = own;
  return {
    get pattern() { return pattern; }, get style() { return style; },
    WAY: [-.42, .48],      // the band of light goes from here to there
    // true if there is something to change. pattern: colonial, prairie, french or none. '' puts the window's own grid back
    choose(p, s) {
      const next = !p ? own : p === 'none' || !PATTERNS[p] || !SHAPES[s] ? NONE : make(p, s);
      pattern = p; style = s; if (next === now) return false;
      if (before) hide(before); before = now; now = next; set(before, 'go'); set(now, 'come'); return true;
    },
    // sweep: how far the band of light is, 1 is done. wiped: the Grid move of the game draws whatever grid is on
    pose(v, move) {
      const done = v.bars >= 1; if (done && before) { hide(before); before = null; }
      wipe.uWipe.value = done ? v.wipe : this.WAY[0] + (this.WAY[1] - this.WAY[0]) * v.bars; wipe.uWipeGlow.value = done ? v.wipeGlow : v.barsGlow;
      if (now === own && !done) { const u = own[0].come.userData.u; u.uWipe.value = wipe.uWipe.value; u.uWipeGlow.value = v.barsGlow; }
      // no grid, and they play with the Grid move: there has to be one to wipe on
      if (now === NONE && !before) own[0].mesh.visible = move === 'grid';
      dusk(v.dusk); for (const m of [roomIn, roomOut]) { const [r, g, b] = INDOORS.map(k => 1 + (k - 1) * v.flip); m.color.setRGB(m.color.r * r, m.color.g * g, m.color.b * b); }
    }
  };
}
