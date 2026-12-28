// Everything around the window that tells its story: the view through the glass, the wall of the house it sits in when it is
// seen from outside, and the trouble the visitor named: cold air, noise, dirt or fog.
import { Mesh, Group, PlaneGeometry, BufferGeometry, Float32BufferAttribute, ShaderMaterial, MeshStandardMaterial, Color, DoubleSide } from '../../vendor/three.js';

const c = hex => new Color(hex);
// Shade from a tree out of sight, in soft patches, on everything that is seen from the yard. Most of it lies away from the window,
// so that the color of the frame can be judged. at: where on the wall
export const LEAVES = /* glsl */`
  float leafHash(vec2 p){ return fract(sin(dot(p, vec2(41.31, 289.17))) * 24634.63); }
  float leafBlob(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(leafHash(i), leafHash(i + vec2(1.0, 0.0)), f.x), mix(leafHash(i + vec2(0.0, 1.0)), leafHash(i + 1.0), f.x), f.y); }
  vec3 leafShade(vec2 at){
    if (dot(at - vec2(0.0, .62), vec2(-.70, .72)) < -.26) return vec3(1.0);      // none here: most of the wall, and nothing to work out
    vec2 p = mat2(.88, .47, -.47, .88) * at; float big = leafBlob(p * 2.1 + 3.0), small = leafBlob(p * 8.5 + big * 1.5) * .62 + leafBlob(p * 19.0) * .38;
    float there = smoothstep(.10, .95, dot(at - vec2(0.0, .62), vec2(-.70, .72)) + (big - .5) * .7);      // from the upper right, as seen from the yard
    return mix(vec3(1.0), vec3(.60, .66, .76), smoothstep(.36, .60, small + (there - .5) * .22) * there);
  }`;
const NOISE = /* glsl */`
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float cloud(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }
  float clouds(vec2 p){ return cloud(p) * .55 + cloud(p * 2.1 + 7.0) * .3 + cloud(p * 4.3 + 3.0) * .15; }`;

/* ---------- the view ---------- */
// A soft picture far away: the yard for somebody in the room, and the room for somebody in the yard. It moves with the
// angle of view and not with the window, so it always looks distant.
const OUT = -.092, IN = .046;
export function makeOutlook() {
  const u = { uOut: { value: null }, uFrom: { value: null }, uIn: { value: null }, uMix: { value: 1 }, uShow: { value: 0 }, uDim: { value: 0 }, uSnow: { value: 0 }, uTime: { value: 0 }, uTurn: { value: 0 } };
  const mesh = new Mesh(new PlaneGeometry(.735, 1.115), new ShaderMaterial({
    uniforms: u, transparent: true, toneMapped: false, side: DoubleSide,
    vertexShader: 'varying vec3 vP; varying vec3 vEye; varying vec2 vAt; void main(){ vAt = position.xy; vP = (modelMatrix * vec4(position, 1.0)).xyz; vEye = cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec3 vP; varying vec3 vEye; varying vec2 vAt; uniform sampler2D uOut; uniform sampler2D uIn; uniform sampler2D uFrom; uniform float uMix; uniform float uShow; uniform float uDim; uniform float uSnow; uniform float uTime; uniform float uTurn; ${NOISE}
      // flakes in three sheets, the near ones bigger and quicker
      float flakes(vec2 a){
        float s = 0.0;
        for (int i = 0; i < 3; i++) { float f = float(i), n = 34.0 - f * 9.0; vec2 q = a * n + vec2(sin(uTime * .5 + f * 2.0 + a.y * 9.0) * .5, uTime * (.9 + f * .35)), k = floor(q); vec2 o = vec2(hash(k + f), hash(k.yx + f * 3.0)) * .6 + .2; s += smoothstep(.15 + f * .03, .03, length(fract(q) - o)) * step(.4, hash(k * 1.7 + f)) * (.6 + f * .2); }
        return s; }
      void main(){
        vec3 d = normalize(vP - vEye); bool inside = uTurn < .5;
        vec2 a = vec2(atan(d.x, -d.z), asin(d.y));      // to the side and up, in radians
        // the shots look down on the window and from its right: this brings the horizon to where a person standing in the room sees it,
        // and steep looks stay inside the picture
        vec2 k = (a + vec2(.42, .13)) / vec2(1.05, .52), uv = vec2(.5, .57) + k / (1.0 + abs(k) * vec2(2.05, 2.2)) * vec2(.60, .42) + vAt * vec2(.40, .62);      // the second part keeps a whole tree or car in view when a part is close
        uv.y *= .8; float top = max(0.0, uv.y - .86); uv.y += top / (1.0 + top / .13) - top;      // the pictures are 1024 by 640; never past their upper edge
        // the room is close behind the glass: it fills the window from every distance, and slides a little as they walk by
        if (!inside) uv = vec2(.5, .5) + vec2(-vAt.x * .56, vAt.y * .76) + clamp((a + vec2(-.36, .10)) * vec2(.30, .30), -.09, .09);
        vec3 col = inside ? mix(texture2D(uFrom, uv).rgb, texture2D(uOut, uv).rgb, uMix) : texture2D(uIn, uv).rgb * vec3(.94, .86, .78);
        if (inside && uSnow > 0.0) col = mix(col, vec3(1.0), clamp(flakes(a) * uSnow, 0.0, .95));
        col = mix(col, col * vec3(.10, .17, .34) + vec3(0.0, .012, .035), uDim);
        gl_FragColor = vec4(col, uShow);
      }`
  }));
  mesh.position.set(0, .628, OUT); mesh.renderOrder = 1; mesh.visible = false;
  return { mesh, u, side(outside) { mesh.position.z = outside ? IN : OUT; u.uTurn.value = outside ? 1 : 0; } };
}

/* ---------- the house ---------- */
export const HOUSES = [
  { id: 'gray', kind: 'siding', colour: '#8f9ba3' }, { id: 'brick', kind: 'brick', colour: '#9a4f3c' }, { id: 'white', kind: 'siding', colour: '#e3e3de' }, { id: 'tan', kind: 'siding', colour: '#c4b393' }
];
const TRIM = .078, EDGE = .40 + TRIM - .008, TOP = 1.29, ROWS = 12, LAP = (TOP + .045) / ROWS, FACE = -.086;      // a board ends exactly over and under the window
function boards() {
  const at = [], way = [], shade = [];
  const quad = (p, n, k) => { for (const i of [0, 1, 2, 0, 2, 3]) { at.push(...p[i]); way.push(...n); shade.push(k[i], k[i], k[i]); } };
  const board = (x0, x1, y) => {      // seen from outside: x runs the other way
    const z = t => FACE - .013 * (1 - t), lean = [0, .11, -.994], put = (a, b, ka, kb) => quad([[x1, y + LAP * a, z(a)], [x0, y + LAP * a, z(a)], [x0, y + LAP * b, z(b)], [x1, y + LAP * b, z(b)]], lean, [ka, ka, kb, kb]);
    put(0, .05, .90, 1); put(.05, .80, 1, .97); put(.80, .93, .97, .80); put(.93, 1, .80, .46);      // the shadow of the board above
    quad([[x1, y, FACE], [x0, y, FACE], [x0, y, FACE - .013], [x1, y, FACE - .013]], [0, -1, 0], [.3, .3, .5, .5]);
  };
  for (let i = -20; i < ROWS + 24; i++) { const y = TOP - (ROWS - i) * LAP; if (i >= 0 && i < ROWS) { board(-3.4, -EDGE, y); board(EDGE, 3.4, y); } else board(-3.4, 3.4, y); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('normal', new Float32BufferAttribute(way, 3)); g.setAttribute('color', new Float32BufferAttribute(shade, 3)); return g;
}
function flat() {      // four pieces round the opening
  const at = [], way = [], z = FACE - .004;
  for (const [a, b, d, e] of [[-3.4, -2.2, -EDGE, 3.6], [EDGE, -2.2, 3.4, 3.6], [-EDGE, -2.2, EDGE, -.045], [-EDGE, TOP, EDGE, 3.6]]) for (const [x, y] of [[d, b], [a, b], [a, e], [d, b], [a, e], [d, e]]) { at.push(x, y, z); way.push(0, 0, -1); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('normal', new Float32BufferAttribute(way, 3)); return g;
}
// boards with their edges taken off by e. Each is [width, height, depth, x, y, z]
function planks(list, e = .0035) {
  const at = [], way = [];
  for (const [w, h, d, ...mid] of list) {
    const half = [w / 2, h / 2, d / 2], spot = (s, k) => half.map((r, i) => mid[i] + s[i] * (i === k ? r : r - e)), put = (p, n) => {      // corners in any order: turned to face outward
      const [a, b, q] = p, u = b.map((v, i) => v - a[i]), v = q.map((x, i) => x - a[i]), out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].reduce((t, x, i) => t + x * (a[i] - mid[i]), 0);
      (out < 0 ? [2, 1, 0] : [0, 1, 2]).forEach(i => { at.push(...p[i]); way.push(...n[i]); });
    }, axis = (s, k) => [0, 1, 2].map(i => (i === k ? s[i] : 0)), quad = (p, n) => { put([p[0], p[1], p[2]], [n[0], n[1], n[2]]); put([p[0], p[2], p[3]], [n[0], n[2], n[3]]); };
    for (let k = 0; k < 3; k++) { const i = (k + 1) % 3, j = (k + 2) % 3, make = (a, b, q) => { const s = []; s[k] = q; s[i] = a; s[j] = b; return s; };
      for (const q of [-1, 1]) { const ring = [make(-1, -1, q), make(1, -1, q), make(1, 1, q), make(-1, 1, q)]; quad(ring.map(s => spot(s, k)), ring.map(s => axis(s, k))); }
      for (const a of [-1, 1]) for (const b of [-1, 1]) { const l = make(a, b, -1), r = make(a, b, 1); quad([spot(l, i), spot(r, i), spot(r, j), spot(l, j)], [axis(l, i), axis(r, i), axis(r, j), axis(l, j)]); } }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const s = [x, y, z]; put([0, 1, 2].map(k => spot(s, k)), [0, 1, 2].map(k => axis(s, k))); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('normal', new Float32BufferAttribute(way, 3)); return g;
}
export function makeHouse() {
  const u = { uGrown: { value: 0 }, uWas: { value: c('#8f9ba3') }, uSwap: { value: 1 }, uSee: { value: 1 } }, group = new Group();
  // the wall spreads from the window outward
  const dress = (m, body = '', bump = '') => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; uniform float uGrown; uniform float uSee; ${NOISE} ${LEAVES}\n${bump}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${body} {
          // darker where the boards round the window stand on the wall, and most of all under the sill
          vec2 off = max(abs(vO.xy - vec2(0.0, .6265)) - vec2(.478, .6785), 0.0); float by = length(off), under = smoothstep(.0, .02, -vO.y - .03) * smoothstep(.56, .48, abs(vO.x));
          diffuseColor.rgb *= (1.0 - .46 * exp(-by / .012) - .20 * exp(-by / .075)) * (1.0 - .22 * under * exp((vO.y + .05) / .07)) * leafShade(vO.xy);
          float far = length((vO.xy - vec2(0.0, .62)) * vec2(1.0, .72)); diffuseColor.a *= uSee * (1.0 - smoothstep(uGrown * 3.6 - .5, uGrown * 3.6, far)); if (diffuseColor.a < .004) discard; diffuseColor.rgb *= 1.0 - .30 * smoothstep(.55, 2.3, far); }`);
      if (bump) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = raised(-vViewPosition, normal, brickH);');
    };
    return m;
  };
  const siding = new Mesh(boards(), dress(new MeshStandardMaterial({ color: c('#8f9ba3'), roughness: .66, vertexColors: true, transparent: true, envMapIntensity: .8 }),
    `{ float row = floor((vO.y + .045) / ${LAP.toFixed(5)}), joint = (hash(vec2(row, 7.0)) - .5) * 9.0;      // grain, a slightly different shade for every board, and here and there where two of them meet
      diffuseColor.rgb *= (.955 + .05 * cloud(vec2(vO.x * 9.0, vO.y * 160.0)) + .04 * hash(vec2(row, step(joint, vO.x)))) * (1.0 - .34 * (1.0 - smoothstep(.0006, .0006 + max(fwidth(vO.x), .0009), abs(vO.x - joint)))); }`));
  const brick = new Mesh(flat(), dress(new MeshStandardMaterial({ color: c('#9a4f3c'), roughness: .9, transparent: true, envMapIntensity: .7 }), /* glsl */`
    vec2 bq = vO.xy / vec2(.213, .0742) + vec2(.5, .39); bq.x += mod(floor(bq.y), 2.0) * .5; vec2 bi = floor(bq), bf = fract(bq);
    float bd = min(min(bf.x, 1.0 - bf.x) * .213, min(bf.y, 1.0 - bf.y) * .0742), bw = max(fwidth(vO.x) * 1.2, .0012), bm = smoothstep(.0046 - bw, .0046 + bw, bd);
    float bn = clouds(vO.xy * 90.0), bk = hash(bi + 3.0);
    vec3 bc = diffuseColor.rgb * (.74 + .42 * bk) * (.86 + .28 * bn); bc = mix(bc, bc * vec3(.62, .60, .66), step(.88, hash(bi + 11.0)) * .8); bc.g *= .94 + .12 * hash(bi + 5.0);
    bc = mix(vec3(dot(bc, vec3(.3, .59, .11))), bc, .84);
    diffuseColor.rgb = mix(vec3(.38, .355, .32) * (.88 + .2 * bn), bc, bm); brickH = smoothstep(.001, .010, bd) * .0036 + bn * .0011 * bm;`,
    `float brickH = 0.0;
     vec3 raised(vec3 p, vec3 n, float h){ vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - g); }`));
  // the boards round the window and the sill: one mesh, every edge slightly rounded so that it catches the light
  const boardsRound = planks([[.8 + TRIM * 2, TRIM + .006, .05, 0, 1.224 + TRIM / 2, -.084], [TRIM, 1.224, .046, -.4 - TRIM / 2, .612, -.083], [TRIM, 1.224, .046, .4 + TRIM / 2, .612, -.083], [.8 + TRIM * 2 + .05, .052, .085, 0, -.026, -.1]]);
  const trimMat = new MeshStandardMaterial({ color: c('#f3f2ee'), roughness: .46, transparent: true });
  trimMat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO; ${NOISE} ${LEAVES}`).replace('#include <color_fragment>', `#include <color_fragment>
      { float gap = max(abs(vO.x) - .4, vO.y - 1.224); if (vO.y < .0) gap = max(-vO.y, abs(vO.x) - .4);
        float seam = 1.0 - smoothstep(.0004, .0004 + max(fwidth(vO.y), .0012), abs(vO.y - 1.222)) * 1.0; seam *= step(.4, abs(vO.x));
        diffuseColor.rgb *= (1.0 - .46 * exp(-max(gap, 0.0) / .007) - .16 * exp(-max(gap, 0.0) / .035)) * (1.0 - .42 * seam) * (.985 + .03 * cloud(vO.xy * vec2(26.0, 7.0))) * leafShade(vO.xy); }`);
  };
  const trim = new Mesh(boardsRound, trimMat); trim.castShadow = trim.receiveShadow = true; trim.renderOrder = 0; group.add(trim);
  for (const m of [siding, brick]) { m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 0; group.add(m); }
  brick.visible = false; group.visible = false;
  return {
    group,
    build(id) { const h = HOUSES.find(o => o.id === id) || HOUSES[0]; siding.visible = h.kind === 'siding'; brick.visible = !siding.visible; (siding.visible ? siding : brick).material.color.set(h.colour); },
    // see: 0 when the whole house behind it has taken over (home.js)
    grow(k, see = 1) { group.visible = k > .002 && see > .002; u.uGrown.value = k; u.uSee.value = see; trimMat.opacity = Math.min(1, k * 4) * see; },
    all: [siding, brick]
  };
}

/* ---------- the trouble they named ---------- */
const film = body => new ShaderMaterial({
  uniforms: { uMuch: { value: 0 }, uTime: { value: 0 }, uWipe: { value: 0 }, uSeed: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
  vertexShader: 'varying vec2 vUv; varying vec3 vO; void main(){ vUv = uv; vO = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; varying vec3 vO; uniform float uMuch; uniform float uTime; uniform float uWipe; uniform float uSeed; ${NOISE}\nvoid main(){ ${body} }`
});
export function makeTrouble() {
  // moisture between the panes: milky, heavier low down and at the edges, with drops that have run
  const fog = film(`
    vec2 p = vO.xy; float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float mist = .58 + .55 * clouds(p * 9.0 + vec2(0.0, uTime * .02)) - .34 * vUv.y + .30 * exp(-edge * 9.0);
    vec2 q = p * vec2(130.0, 130.0), k = floor(q); float drop = step(.62, hash(k)) * smoothstep(.40, .16, length(fract(q) - .5 - (vec2(hash(k + 2.0), hash(k + 5.0)) - .5) * .4));
    float x = p.x * 58.0, col = floor(x), run = step(.80, hash(vec2(col, 4.0))) * smoothstep(.5, .1, abs(fract(x) - .5)) * smoothstep(.0, .22, .45 + .55 * hash(vec2(col, 9.0)) - vUv.y) * smoothstep(0.0, .03, vUv.y - .06 - .3 * hash(vec2(col, 1.0)));
    float left = smoothstep(uWipe * 1.5 - .5, uWipe * 1.5, 1.0 - clouds(p * 7.0 + 4.0) + .15 - vUv.y * .15);      // it goes in patches
    float a = clamp(mist, 0.0, .92) * left; a = mix(a, a * .35, run); a = clamp(a + drop * .18 * left, 0.0, .94);
    gl_FragColor = vec4(mix(vec3(.80, .85, .88), vec3(.96, .98, .99), drop * .6 + .4 * clouds(p * 14.0)), a * uMuch);`);
  // what the weather leaves on the outside: dust, dried drops and streaks. uWipe: how far across it has been wiped
  const dirt = film(`
    vec2 p = vO.xy; float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float dust = .16 + .34 * clouds(p * 7.0) + .34 * exp(-edge * 11.0) + .20 * (1.0 - vUv.y);
    float x = p.x * 40.0 + (cloud(p * 8.0) - .5) * 1.3, streak = smoothstep(.62, .95, cloud(vec2(x, p.y * 2.2))) * .34;
    vec2 q = p * 46.0, k = floor(q); float r = length(fract(q) - .5 - (vec2(hash(k + 2.0), hash(k + 5.0)) - .5) * .5), spot = step(.66, hash(k)) * (smoothstep(.055, .0, abs(r - .2)) * .55 + smoothstep(.2, .1, r) * .16);
    float way = vUv.x + (1.0 - vUv.y) * .16, at = uWipe * 1.32 - .08, left = smoothstep(at, at + .012, way), wet = exp(-pow((way - at) / .035, 2.0)) * step(.001, uWipe) * step(uWipe, .999);
    float a = clamp(dust + streak + spot, 0.0, .80) * left;
    gl_FragColor = vec4(mix(mix(vec3(.50, .45, .36), vec3(.70, .67, .58), clouds(p * 12.0)), vec3(1.0), wet), max(a, wet * .75) * uMuch);`);
  // cold air: pale streaks that come in over the sill and sink to the floor
  const air = film(`
    float along = vUv.y, side = smoothstep(0.0, .10, vUv.x) * smoothstep(0.0, .10, 1.0 - vUv.x);
    float wave = (cloud(vec2(vUv.x * 4.0, along * 2.0 - uTime * .7 + uSeed * 9.0)) - .5) * 1.4, x = vUv.x * 15.0 + wave + uSeed * 5.0;
    float streak = pow(cloud(vec2(x, along * 1.7 - uTime * 1.5 + uSeed * 3.0)), 2.2) * 1.5, wisp = clouds(vec2(vUv.x * 7.0 + wave, along * 3.0 - uTime * 1.1 + uSeed));
    float a = (streak * .75 + wisp * .34) * side * smoothstep(0.0, .10, along) * pow(1.0 - along, .8);
    gl_FragColor = vec4(mix(vec3(.84, .93, 1.0), vec3(1.0), streak), clamp(a, 0.0, .85) * uMuch);`);
  // noise: rings that come through the gap
  const rings = film(`
    vec2 p = (vUv - vec2(.5, 0.0)) * vec2(1.5, 1.0); float r = length(p), k = fract(r * 5.2 - uTime * .9), w = .10 + .10 * r;
    float line = smoothstep(.5 - w, .5 - w * .35, k) * smoothstep(.5 + w, .5 + w * .35, k), glow = smoothstep(.0, .5, k) * smoothstep(1.0, .5, k) * .28, a = (line + glow) * smoothstep(.98, .30, r) * smoothstep(.0, .10, r);
    gl_FragColor = vec4(mix(vec3(1.0, .66, .20), vec3(1.0, .90, .62), line), a * uMuch * .92);`);
  const sheet = (w, h, mat, z, order) => { const m = new Mesh(new PlaneGeometry(w, h), mat); m.position.z = z; m.renderOrder = order; m.visible = false; return m; };
  const draught = new Group(), streams = [0, 1, 2].map(i => {
    const g = new PlaneGeometry(.66, 1, 12, 18), p = g.attributes.position, m = air.clone();
    for (let n = 0; n < p.count; n++) { const t = p.getY(n) + .5, x = p.getX(n); p.setXYZ(n, x * (1 + t * .28), .118 + i * .028 - Math.pow(Math.max(0, t - .22) / .78, 1.7) * (.105 + i * .024), -.075 + t * (.50 - i * .05)); }      // over the sill, then down
    m.uniforms.uSeed.value = i * .37 + .1; const s = new Mesh(g, m); s.renderOrder = 8 + i; s.frustumCulled = false; draught.add(s); return m.uniforms;
  });
  const wide = new PlaneGeometry(.66, 1, 12, 20), wp = wide.attributes.position;
  for (let n = 0; n < wp.count; n++) { const t = wp.getY(n) + .5, x = wp.getX(n); wp.setXYZ(n, .04 + x * (1 + t * .55), .150 - Math.pow(Math.max(0, t - .18) / .82, 1.5) * .135, -.05 + t * .56); }
  const wave = new Mesh(wide, rings); wave.renderOrder = 8; wave.frustumCulled = false;
  draught.visible = wave.visible = false;
  return {
    fog, dirt, streams, rings, draught, wave,
    lowFog: sheet(.55, .43, fog, 0, 6), upFog: sheet(.51, .40, fog, 0, 4), lowDirt: sheet(.55, .43, dirt, 0, 4), upDirt: sheet(.51, .40, dirt, 0, 3),
    time(t) { fog.uniforms.uTime.value = dirt.uniforms.uTime.value = rings.uniforms.uTime.value = t; streams.forEach(s => (s.uTime.value = t)); }
  };
}
