// The whole house around the window. It is made when somebody first goes out into the yard, a little in every frame, and shows once
// they have picked a color. Everything on it is drawn by code: one mesh for the house and its garden, one for all windows, one for
// all leaves, and the sky. The shapes are in homes.js. index.js decides when the camera goes out there and when it comes back.
import {
  Mesh, Group, InstancedMesh, BufferGeometry, Float32BufferAttribute, PlaneGeometry, MeshStandardMaterial, ShaderMaterial, CanvasTexture, Matrix4, Vector3, Vector4, Quaternion, Euler, Color,
  Raycaster, RepeatWrapping, SRGBColorSpace, NoColorSpace, DynamicDrawUsage, AdditiveBlending, CustomBlending, OneFactor, DoubleSide
} from '../../vendor/three.js';
import { clamp, lerp, part, smooth, ease } from './motion.js';
import { LEAVES } from './house.js';
import { HOMES, Faces, KIND, luck } from './homes.js';

const WALL = .0855, GROUND = -1.28, LAP = ((1.29 + .045) / 12).toFixed(5);
const REACH = 21;      // meters from the house, on every screen: the lens does the rest, so that the house never looks flat
const LATE = new Color(1, .90, .77);
const SPREAD = .085, SWEEP = .62;      // seconds for each meter that a color runs along the house, and how long it takes to cross a window

/* ---------- drawn pictures: grain, and leaves ---------- */
const sheet = n => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; };
function grain() {      // four kinds of soft noise in one picture. The chip blends it and makes it smaller, so that nothing glitters far away
  const [c, pen] = sheet(256), d = pen.createImageData(256, 256), r = luck(77); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : r() * 255; pen.putImageData(d, 0, 0);
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = NoColorSpace; t.anisotropy = 4; return t;
}
// four kinds: a leafy twig, small leaves of a hedge, a twig with blossoms, a tuft of grass
function* leaves() {
  const n = 256, [c, pen] = sheet(n * 2), r = luck(5);
  const leaf = (x, y, l, w, a, tone) => { pen.save(); pen.translate(x, y); pen.rotate(a); const g = pen.createLinearGradient(0, -w, 0, w), t = k => `rgb(${tone.map(v => Math.min(255, Math.round(v * k))).join()})`; g.addColorStop(0, t(1.12)); g.addColorStop(.5, t(1)); g.addColorStop(1, t(.80)); pen.fillStyle = g; pen.beginPath(); pen.moveTo(-l, 0); pen.quadraticCurveTo(-l * .1, -w * 1.5, l, 0); pen.quadraticCurveTo(-l * .1, w * 1.5, -l, 0); pen.fill(); pen.restore(); };
  for (const [kind, ox, oy, count, long, wide] of [[0, 0, 0, 420, 12, 6.2], [1, 1, 0, 420, 9.5, 5.6], [2, 0, 1, 260, 14, 7]]) {
    pen.save(); pen.beginPath(); pen.rect(ox * n, oy * n, n, n); pen.clip();
    for (let i = 0; i < count; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * n * (.25 + .21 * Math.abs(Math.sin(a * 2.5 + kind) * Math.cos(a * 1.5))), k = i / count, s = 105 + 70 * k + 75 * r(); leaf(ox * n + n / 2 + Math.cos(a) * d, oy * n + n / 2 + Math.sin(a) * d, long * (.8 + r() * .5), wide * (.8 + r() * .4), a + (r() - .5) * 2.2, [s * .97, s, s * .90]); }
    if (kind === 2) for (let i = 0; i < 11; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * n * .33, x = ox * n + n / 2 + Math.cos(a) * d, y = oy * n + n / 2 + Math.sin(a) * d; for (let j = 0; j < 46; j++) { const q = r() * 6.283, e = Math.sqrt(r()) * 19, s = 222 + 30 * r() - e * 1.6 + (e * Math.sin(q) < 0 ? 12 : -14); pen.fillStyle = `rgb(${s + 6},${Math.round(s * .93)},${s + 4})`; pen.beginPath(); pen.arc(x + Math.cos(q) * e, y + Math.sin(q) * e, 4.2, 0, 7); pen.fill(); } }
    pen.restore(); yield;
  }
  for (let i = 0; i < 70; i++) { const x = n + 30 + r() * (n - 60), h = n * (.45 + r() * .5), b = (r() - .5) * 70, s = 165 + r() * 80; pen.strokeStyle = `rgb(${s * .97},${s},${s * .8})`; pen.lineWidth = 5 + r() * 4; pen.beginPath(); pen.moveTo(x, n * 2); pen.quadraticCurveTo(x, n * 2 - h * .6, x + b, n * 2 - h); pen.stroke(); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---------- how a house is drawn ---------- */
const NOTHING = 200;      // three's ZeroFactor: the bundle has no name for it
const HASH = 'float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }';
const SURFACE = /* glsl */`
  vec2 p = vS.xy; int kind = int(vS.z + .5); vec3 grain = texture2D(uGrain, p * uScale).rgb, broad = texture2D(uGrain, vW.xz * .013 + vW.y * vec2(.004, .017)).rgb; float glow = 0.0, shine = -1.0;
  vec2 fw = max(fwidth(vS.xy), vec2(1e-5)); vec3 tone = diffuseColor.rgb;
  if (kind == 1) {      // siding, the same boards as on the piece of wall close up
    float r0 = (p.y + .045) / ${LAP}, row = floor(r0), f = r0 - row, ox = -p.x, cell = floor((ox + 4.5) / 9.0); ox -= cell * 9.0;
    float wide1 = min(1.0, fw.y / ${LAP} * 1.25), ramp = 0.0; for (int i = 0; i < 6; i++) ramp += board(r0 + (float(i) / 5.0 - .5) * wide1) / 6.0; ramp = mix(ramp, .925, smoothstep(.45, .95, wide1)); float joint = (hash(vec2(row + cell * 31.0, 7.0)) - .5) * 9.0;
    tone *= ramp * (.955 + .05 * grain.r + .04 * hash(vec2(row, step(joint, ox) + cell * 2.0))) * (1.0 - .34 * (1.0 - smoothstep(.0006, .0006 + max(fw.x, .0009), abs(ox - joint))) * smoothstep(.02, .004, fw.x)) * (.95 + .10 * broad.r);
  } else if (kind == 2) {      // brick
    vec2 q = p / vec2(.213, .0742) + vec2(.5, .39); if (vWay.x < -.5) q.x += .37; q.x += mod(floor(q.y), 2.0) * .5; vec2 i = floor(q), f = q - i; float d = min(min(f.x, 1.0 - f.x) * .213, min(f.y, 1.0 - f.y) * .0742), w = clamp(max(fw.x, fw.y) * 1.1, .0012, .016), m = smoothstep(.0046 - w, .0046 + w, d), k = hash(i + 3.0);
    vec3 b = tone * (.74 + .42 * k) * (.86 + .28 * grain.g); b = mix(b, b * vec3(.62, .60, .66), step(.88, hash(i + 11.0)) * .8); b.g *= .94 + .12 * hash(i + 5.0); b = mix(vec3(dot(b, vec3(.3, .59, .11))), b, .84);
    tone = mix(vec3(.38, .355, .32) * (.88 + .2 * grain.b), b, m) * (.92 + .16 * broad.r);
  } else if (kind == 3) {      // shingles, in courses of tabs that are never quite alike
    float r0 = p.y / .145, row = floor(r0), f = r0 - row, x = p.x / .23 + hash(vec2(row, 3.0)) * 7.0, tab = floor(x + (hash(vec2(floor(x), row)) - .5) * .5), k = hash(vec2(tab, row)), flat1 = smoothstep(.20, .66, fw.y / .145); k = mix(k, .5, flat1 * .8);
    tone *= mix(1.0 - .42 * smoothstep(.16, .0, f) + .10 * smoothstep(.5, 1.0, f), .97, flat1) * (.86 + .26 * k) * (.88 + .24 * grain.r) * (.86 + .28 * broad.g); tone *= mix(vec3(1.02, 1.0, .97), vec3(.97, 1.0, 1.03), hash(vec2(tab, row + 9.0)));
  } else if (kind == 4) {      // louvers
    float f = fract(p.y / .052); tone *= mix(mix(.50, 1.16, smoothstep(.0, .75, f)) * (1.0 - .4 * smoothstep(.86, 1.0, f)), .86, smoothstep(.3, .8, fw.y / .052));
  } else if (kind == 5) {      // a door with six panels
    vec2 c = vec2(abs(p.x - .46), p.y); vec3 rows = c.y < .85 ? vec3(.18, .76, 1.0) : c.y < 1.57 ? vec3(.92, 1.50, 1.0) : vec3(1.64, 1.90, 1.0); vec2 lo = vec2(.055, rows.x), hi = vec2(.355, rows.y), e = min(c - lo, hi - c); float d = min(e.x, e.y);
    float inset = smoothstep(0.0, .006, d) * smoothstep(.035, .028, d), lit = (hi.y - c.y < e.x && hi.y - c.y < c.y - lo.y) ? -1.0 : (c.y - lo.y < e.x) ? .8 : -.15; tone *= 1.0 + inset * lit * .42; tone *= .97 + .06 * texture2D(uGrain, p * vec2(.9, .05)).r; shine = .30;
  } else if (kind == 6) {      // the lawn, mown in lanes
    vec3 fine = texture2D(uGrain, p * vec2(.21, .11)).rgb, tuft = texture2D(uGrain, p * vec2(.045, .03) + .3).rgb, wide1 = texture2D(uGrain, p * .009).rgb; float lane = smoothstep(-.12, .12, sin((p.x * .93 + p.y * .36) * 2.6)) * 2.0 - 1.0;
    tone *= (.55 + .46 * fine.r + .44 * tuft.g) * (1.0 + .045 * lane) * (.78 + .44 * wide1.r); tone = mix(tone, tone * vec3(1.22, 1.06, .80), smoothstep(.45, .85, wide1.g) * .6);
  } else if (kind == 7) {      // stone slabs
    vec2 q = p / vec2(.62, .46); q.x += step(1.0, mod(q.y, 2.0)) * .5; vec2 i = floor(q), f = q - i; float d = min(min(f.x, 1.0 - f.x) * .62, min(f.y, 1.0 - f.y) * .46), w = clamp(max(fw.x, fw.y), .002, .05); if (p.x > 150.0) { vec2 s = abs(fract(p / vec2(1.8, 2.4)) - .5); d = min(.5 - s.x, .5 - s.y) * 1.8; i = vec2(0.0); }
    tone *= mix(1.0, mix(.62, 1.0, smoothstep(.006, .006 + w, d)), smoothstep(.09, .02, w)) * (.86 + .22 * hash(i)) * (.86 + .28 * grain.r);
  } else if (kind == 8) {      // stones of many sizes
    float r0 = p.y / .155, row = floor(r0), f = r0 - row, x = p.x / .37 + hash(vec2(row, 5.0)) * 9.0, i = floor(x), g = x - i, cut = .3 + .4 * hash(vec2(i, row)); float left1 = step(cut, g), a = left1 > .5 ? min(g - cut, 1.0 - g) : min(g, cut - g), k = hash(vec2(i * 2.0 + left1, row)), d = min(a * .37, min(f, 1.0 - f) * .155), w = clamp(max(fw.x, fw.y), .003, .03);
    tone = mix(tone * .50, tone * (.70 + .58 * k) * (.80 + .4 * grain.g) * mix(vec3(1.08, 1.0, .88), vec3(.92, 1.0, 1.10), hash(vec2(row, i * 2.0 + left1 + 4.0))), smoothstep(.004, .008 + w, d));
  } else if (kind == 9) { shine = .42; if (p.y > 99.0) { float f = abs(fract(p.x / .42) - .5) * .42, w = clamp(fw.x, .004, .06); tone *= 1.0 + .42 * smoothstep(.014 + w, .010, .21 - f) - .30 * smoothstep(.034 + w, .024, .21 - f); } }
  else if (kind == 10) glow = 1.0;
  else if (kind == 11) tone *= .55 + .9 * texture2D(uGrain, p * .23).g;
  else if (kind == 12) { vec2 s = abs(fract(p / vec2(.32, .36)) - .5); float bar = max(smoothstep(.45 - fw.x / .32, .47, s.x), smoothstep(.45 - fw.y / .36, .47, s.y)); glow = (1.0 - bar) * (.16 + .20 * smoothstep(-.1, 1.2, p.y) + .14 * grain.r); tone *= mix(.10, 1.0, bar); shine = .2; }
  else if (kind == 13) {      // a garage door: four rows of panels, the upper one of glass
    vec2 q = p / vec2(.3625, .55), f = fract(q); float line = smoothstep(.012 + fw.y, .004, min(f.y, 1.0 - f.y) * .55); vec2 e = min(f - vec2(.12, .16), vec2(.88, .84) - f) * vec2(.3625, .55); float d = min(e.x, e.y), pane = step(3.0, q.y) * smoothstep(-fw.x, fw.x, d);
    tone *= (1.0 - .45 * line) * (1.0 - .20 * smoothstep(.0, .008, d) * smoothstep(.034, .02, d) * (e.y < e.x && f.y > .5 ? 1.5 : .5)); glow = pane * .16; tone *= mix(1.0, .10, pane);
  } else if (kind == 14) tone *= .5 + 1.0 * texture2D(uGrain, p * vec2(.9, .07)).r;
  else if (kind == 15) tone *= .5 + grain.r;
  else if (kind == 16) { float q = p.x / .0742, i = floor(q), f = q - i, w = clamp(fw.x * 1.1, .0012, .016), m = smoothstep(.0046 - w, .0046 + w, min(f, 1.0 - f) * .0742); tone = mix(vec3(.38, .355, .32) * .98, tone * (.78 + .40 * hash(vec2(i, 2.0))) * (.86 + .28 * grain.g), m); }      // bricks set upright, over the windows
  if (kind != 1 && kind != 2) tone += .022;      // the way the picture is developed takes the gray out of dark colors: this gives it back
  tone *= mix(1.0, vS.w, .92);
  // near the window the light is the one of the close view, and goes over into that of the yard as the camera goes back
  if (uClose > .002 && vWay.z > .5 && (kind == 1 || kind == 2)) { vec2 off = max(abs(vW.xy - vec2(0.0, .6265)) - vec2(.478, .6785), 0.0); float by = length(off), under = smoothstep(.0, .02, -vW.y - .03) * smoothstep(.56, .48, abs(vW.x)), out1 = length((vW.xy - vec2(0.0, .62)) * vec2(1.0, .72));
    tone *= mix(vec3(1.0), (1.0 - .46 * exp(-by / .016) - .22 * exp(-by / .075)) * (1.0 - .22 * under * exp((vW.y + .05) / .07)) * leafShade(vec2(-vW.x, vW.y)) * (1.0 - .30 * smoothstep(.55, 2.3, out1)), uClose); }
  diffuseColor.rgb = tone;`;
const SPILL = /* glsl */`
  { float warm = 0.0; for (int i = 0; i < 4; i++) { if (uLamps[i].w < .5) continue; vec3 to = uLamps[i].xyz - vW; warm += (.25 + .75 * max(0.0, dot(normalize(to), vWay))) / (1.0 + dot(to, to) * 5.0); }
    totalEmissiveRadiance += (diffuseColor.rgb * warm * 1.25 + vec3(1.6) * glow) * vec3(1.0, .66, .34) * uWarm + glow * vec3(.035, .045, .055); }`;
const swap = (s, list) => list.reduce((t, [a, b]) => t.replace(a, b), s);

function materials(u) {
  const body = new MeshStandardMaterial({ roughness: .82, vertexColors: true, shadowSide: DoubleSide });
  body.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(s.vertexShader, [['#include <common>', '#include <common>\nattribute vec4 surf; varying vec4 vS; varying vec3 vW; varying vec3 vWay;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvS = surf; vW = position; vWay = normal;']]);
    s.fragmentShader = swap(s.fragmentShader, [['#include <common>', `#include <common>\nvarying vec4 vS; varying vec3 vW; varying vec3 vWay; uniform sampler2D uGrain; uniform float uClose; uniform float uWarm; uniform vec4 uLamps[4]; const float uScale = .19; ${HASH} float board(float r){ float f = fract(r); return f < .05 ? mix(.90, 1.0, f / .05) : f < .80 ? mix(1.0, .97, (f - .05) / .75) : f < .93 ? mix(.97, .80, (f - .80) / .13) : mix(.80, .46, (f - .93) / .07); } ${LEAVES}`],
      ['#include <color_fragment>', '#include <color_fragment>\n' + SURFACE], ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (shine > 0.0) roughnessFactor = shine;'], ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + SPILL]]);
  };
  // the light kind of the window: frame, glass and bars in one. What is behind the glass is a picture that moves a little with the view
  const pane = new MeshStandardMaterial({ roughness: .42 });
  pane.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(s.vertexShader, [['#include <common>', `#include <common>
      attribute vec4 surf; attribute vec3 iWas; attribute vec3 iNow; attribute vec4 iWhen; attribute vec3 iBarsWas; attribute vec3 iBars; varying vec4 vS; varying vec3 vWas; varying vec3 vNow; varying vec4 vWhen; varying vec3 vBarsWas; varying vec3 vBars; varying vec3 vEye; varying vec3 vWay; uniform float uHero;`],
      ['#include <begin_vertex>', '#include <begin_vertex>\nvS = surf; vWas = iWas; vNow = iNow; vWhen = iWhen; vBarsWas = iBarsWas; vBars = iBars; if (iWhen.w < .001 && uHero < .5) transformed *= 0.0;\nvWay = mat3(instanceMatrix) * normal; vec3 e = cameraPosition - (instanceMatrix * vec4(position, 1.0)).xyz; vEye = vec3(dot(e, instanceMatrix[0].xyz), e.y, dot(e, instanceMatrix[2].xyz));']]);
    s.fragmentShader = swap(s.fragmentShader, [['#include <common>', `#include <common>
      varying vec4 vS; varying vec3 vWas; varying vec3 vNow; varying vec4 vWhen; varying vec3 vBarsWas; varying vec3 vBars; varying vec3 vEye; varying vec3 vWay; uniform sampler2D uGrain; uniform sampler2D uRoom; uniform float uPaintRun; uniform float uGridRun; uniform float uLightRun; uniform float uTime; uniform float uDim; vec3 inside = vec3(0.0); vec3 band = vec3(0.0);
      float barsAt(vec2 q, vec2 half1, vec3 b, float upper, float aa){
        if (b.z < .5 || (b.z < 1.5 && upper < .5)) return 0.0; vec2 to = vec2(b.x < 1.0 ? b.x * half1.x : half1.x - .088, b.y < 1.0 ? b.y * half1.y : half1.y - .088), d = abs(abs(q) - to); float w = .0098;
        return max(1.0 - smoothstep(w - aa, w + aa, d.x), 1.0 - smoothstep(w - aa, w + aa, d.y)); }`],
      ['#include <color_fragment>', /* glsl */`#include <color_fragment>
        float sweepD = vS.y * .6 + vS.x * .8, k1 = clamp((uPaintRun - vWhen.x) / ${SWEEP}, 0.0, 1.0), at1 = mix(-.40, 1.14, k1), k2 = clamp((uGridRun - vWhen.y) / ${SWEEP}, 0.0, 1.0), at2 = mix(-.40, 1.14, k2);
        vec3 paint = mix(vWas, vNow, k1 >= 1.0 ? 1.0 : 1.0 - smoothstep(-.02, .02, sweepD - at1)); if (k1 > 0.0 && k1 < 1.0) band = vec3(.95, 1.0, .86) * exp(-pow((sweepD - at1) / .07, 2.0)) * .8;
        float aa = max(fwidth(vS.x), fwidth(vS.y)) * .75; diffuseColor.rgb = paint * vS.w;
        if (vS.z > .5) {
          float upper = step(.64, vS.y); vec2 half1 = upper > .5 ? vec2(.2582, .2026) : vec2(.2794, .2178), q = vec2(vS.x, vS.y - (upper > .5 ? .8892 : .378)); float now = k2 >= 1.0 ? 1.0 : 1.0 - smoothstep(-.02, .02, sweepD - at2);
          float bar = mix(barsAt(q, half1, vBarsWas, upper, aa), barsAt(q, half1, vBars, upper, aa), now), shade = mix(0.0, barsAt(q + vec2(-.012, .016), half1, vBars, upper, aa + .008), now); if (k2 > 0.0 && k2 < 1.0) band += vec3(.62, .90, .28) * exp(-pow((sweepD - at2) / .06, 2.0)) * .7 * bar;
          float id = vWhen.w, side1 = fract(id * 7.31) < .5 ? -1.0 : 1.0; vec3 eye = normalize(vEye); vec2 look = eye.xy / max(.25, eye.z), at = vec2(.5) + vec2(vS.x * .60 * side1, (vS.y - .628) * .78) - look * vec2(.10 * side1, .05); if (id > .001) at += vec2(fract(id * 3.7) - .5, fract(id * 5.9) * .34 - .10) * vec2(.62, 1.0);
          vec3 room = texture2D(uRoom, clamp(at, .02, .98)).rgb * vec3(1.02, .90, .76); room *= room;
          float lit = smoothstep(vWhen.z, vWhen.z + .7, uLightRun) * (1.0 - uDim), up = smoothstep(.1, 1.1, vS.y); float strong = .35 + .65 * fract(id * 23.7); room = mix(room * .34, room * vec3(1.05, .86, .62) + vec3(.21, .125, .050) * (.25 + .75 * up) * strong, lit * (id > .001 ? 1.0 : .6));
          if (id > .001) {      // curtains, or a shade that is drawn down a little
            float x = abs(vS.x), kind1 = fract(id * 11.3), fold = .78 + .22 * sin(vS.x * 118.0 + sin(vS.x * 31.0) * 2.0), cover = kind1 < .62 ? smoothstep(-.012, .012, x - .165 - .045 * smoothstep(1.1, .2, vS.y)) : kind1 < .86 ? smoothstep(-.006, .006, vS.y - (.72 + .3 * fract(id * 17.0))) : 0.0;
            vec3 cloth = (kind1 < .62 ? vec3(.62, .58, .51) * fold : vec3(.66, .62, .54)) * mix(vec3(.40, .44, .50), vec3(.86, .70, .48) * (.6 + .5 * strong), lit); room = mix(room, cloth, cover * .94);
          }
          // what the glass mirrors: the sky above, trees across the street below
          float gloss = .15 + .55 * pow(1.0 - clamp(eye.z, 0.0, 1.0), 3.0), high = vS.y * .5 + look.y * .8 + (texture2D(uGrain, vec2(vS.x * .021 + id + uTime * .0006, vS.y * .012)).r - .5) * .55; vec3 mirror1 = mix(vec3(.10, .15, .12), vec3(.56, .68, .80), smoothstep(.12, .46, high));
          inside = (mix(room * (1.0 - .45 * shade), mirror1, gloss) * vS.w) * (1.0 - bar) * mix(1.0, .12, uDim); diffuseColor.rgb = paint * bar * .96;
        }`], ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vS.z > .5) roughnessFactor = .85;'], ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += inside + band;']]);
  };
  const leaf = new MeshStandardMaterial({ roughness: .9, map: u.uLeaves.value, alphaTest: .42, alphaToCoverage: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: NOTHING, blendSrcAlpha: NOTHING, blendDstAlpha: OneFactor });      // soft edges that never let the page behind the picture shine through
  leaf.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = swap(s.vertexShader, [['#include <common>', '#include <common>\nattribute vec3 iOut; attribute vec4 iTone; varying vec3 vTone; uniform float uTime;'], ['#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (uv * .98 + .01 + vec2(mod(iTone.w, 2.0), 1.0 - floor(iTone.w * .5 + .1))) * .5; vTone = iTone.rgb;'],
      ['#include <project_vertex>', `{ vec3 c = instanceMatrix[3].xyz; float t = uTime, k = smoothstep(-1.1, 5.0, c.y); transformed.xy += (vec2(sin(t * 1.1 + c.x * 1.7 + c.y), cos(t * .9 + c.z * 2.1 + c.x)) * .035 + vec2(sin(t * 2.7 + c.x * 5.0 + c.z * 3.0), 0.0) * .018 * uv.y) * (.35 + k); }\n#include <project_vertex>`],
      ['#include <fog_vertex>', '#include <fog_vertex>\nvNormal = normalize((viewMatrix * vec4(normalize(iOut + vec3(0.0, .20, .12)), 0.0)).xyz);']]);
    s.fragmentShader = swap(s.fragmentShader, [['#include <common>', '#include <common>\nvarying vec3 vTone;'], ['#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = diffuseColor.rgb * vTone * 1.45 + .010;']]);
  };
  return { body, pane, leaf };
}

/* ---------- the sky, and a band of light for a change of house ---------- */
const triangle = () => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; };
function makeSky(u) {
  const m = new Mesh(triangle(), new ShaderMaterial({
    uniforms: u, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec3 vD; void main(){ vec4 a = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0); vD = transpose(mat3(viewMatrix)) * (a.xyz / a.w); gl_Position = vec4(position.xy, .999999, 1.0); }',
    fragmentShader: /* glsl */`varying vec3 vD; uniform sampler2D uGrain; uniform float uTime; uniform float uDim; ${HASH}
      void main(){
        vec3 d = normalize(vD); float up = d.y, side = atan(d.x, -d.z);
        vec3 col = mix(vec3(.93, .915, .87), vec3(.70, .82, .915), smoothstep(-.02, .16, up)); col = mix(col, vec3(.42, .62, .83), smoothstep(.10, .52, up)); col += vec3(.06, .035, -.01) * exp(-pow((side + .75) / .55, 2.0)) * smoothstep(.4, 0.0, up);
        if (up > .015) {      // soft clouds, lit from one side, that drift
          vec2 p = vec2(side * .026 + uTime * .00012, up * .062), toSun = vec2(.0016, -.0030); vec3 a = texture2D(uGrain, p).rgb, b = texture2D(uGrain, p * 2.03 + .31).rgb, e = texture2D(uGrain, p * 6.1 + .7).rgb;
          float big = a.r * .52 + b.g * .28, c = big + e.b * .20, lit = clamp((big - texture2D(uGrain, p + toSun).r * .52 - texture2D(uGrain, (p + toSun) * 2.03 + .31).g * .28) * 5.0 + .62, 0.0, 1.0), body = smoothstep(.50, .68, c) * smoothstep(.02, .12, up);
          col = mix(col, mix(vec3(.78, .82, .87), vec3(1.0, .985, .955), lit), body * .86); col = mix(col, vec3(.96, .96, .95), smoothstep(.45, .80, texture2D(uGrain, p * vec2(.5, 1.6) + .43).b * .7 + b.r * .3) * .28 * smoothstep(.0, .1, up)); }
        if (up < .075) {      // the woods behind the houses, softer the farther they are
          vec3 a = texture2D(uGrain, vec2(side * .055, .2)).rgb, b = texture2D(uGrain, vec2(side * .19, .6)).rgb, e = texture2D(uGrain, vec2(side * .8, up * 1.5)).rgb; float line = -.012 + (a.r * .60 + b.g * .28 + e.b * .12) * .070, low = -.045 + (a.b * .5 + b.r * .5) * .075, clump = texture2D(uGrain, vec2(side * .24, up * .62)).g * .6 + e.r * .4;
          col = mix(col, vec3(.60, .69, .68) + (e.g - .5) * .05, smoothstep(line + .008, line - .004, up)); col = mix(col, mix(vec3(.28, .35, .23), vec3(.42, .49, .33), smoothstep(.22, .82, clump)) * (1.0 - .35 * smoothstep(-.02, -.09, up)), smoothstep(low + .006, low - .004, up)); }
        col = mix(col, col * vec3(.10, .17, .34) + vec3(0.0, .012, .035), uDim); gl_FragColor = vec4(col + (hash(gl_FragCoord.xy) - .5) / 255.0, 1.0);
      }`
  }));
  m.frustumCulled = false; m.renderOrder = 50; return m;      // last, and only where nothing stands before it
}
function makeBand() {
  const u = { uX: { value: 0 }, uWide: { value: 60 }, uPower: { value: 0 } }, m = new Mesh(triangle(), new ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: AdditiveBlending, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float uX; uniform float uWide; uniform float uPower; void main(){ float d = (gl_FragCoord.x - uX) / uWide; float a = (exp(-d * d * 22.0) * .34 + exp(-d * d * 2.4) * .13) * uPower; gl_FragColor = vec4(vec3(1.0, .985, .92) * a, 1.0); }' }));
  m.frustumCulled = false; m.renderOrder = 90; m.visible = false; return { mesh: m, u };
}

/* ---------- the window in its light kind ---------- */
// the same measures as the model: a frame, the upper sash in front and the lower one behind it. surf: x, y, 1 on glass, how much light gets there
function windowShape() {
  const at = [], way = [], surf = [], put = (p, n, ao, glass = 0) => [0, 1, 2, 0, 2, 3].forEach(i => { at.push(...p[i]); way.push(...n); surf.push(p[i][0], p[i][1], glass, Array.isArray(ao) ? ao[i] : ao); });
  const ring = ([a, b, c, d], [e, f, g, h], z, back, ao = 1, deep = .62) => {      // a flat ring from the outer to the inner edge, then back to the glass
    const o = [[a, b], [c, b], [c, d], [a, d]], i = [[e, f], [g, f], [g, h], [e, h]], N = [[0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, 0, 0]];
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; put([[...o[k], z], [...o[n], z], [...i[n], z], [...i[k], z]], [0, 0, 1], ao); put([[...i[k], z], [...i[n], z], [...i[n], back], [...i[k], back]], N[k], [ao * .9, ao * .9, deep, deep].map(v => v * (k === 2 ? .7 : 1))); }
  };
  ring([-.4, 0, .4, 1.224], [-.362, .062, .362, 1.194], .1196, .078, 1, .7); ring([-.362, .062, .362, 1.194], [-.332, .094, .332, 1.160], .078, .0868, .86, .8);
  for (const [x, n] of [[-.4, -1], [.4, 1]]) put(n < 0 ? [[x, 0, .06], [x, 0, .1196], [x, 1.224, .1196], [x, 1.224, .06]] : [[x, 0, .1196], [x, 0, .06], [x, 1.224, .06], [x, 1.224, .1196]], [n, 0, 0], .9);
  ring([-.334, .6032, .334, 1.1576], [-.2582, .6866, .2582, 1.0918], .0868, .0748, .97, .66); put([[-.334, .6032, .0204], [.334, .6032, .0204], [.334, .6032, .0868], [-.334, .6032, .0868]], [0, -1, 0], .4);
  for (const s of [-1, 1]) put(s < 0 ? [[-.334, .096, .078], [-.334, .096, .0204], [-.334, .6032, .0204], [-.334, .6032, .078]] : [[.334, .096, .0204], [.334, .096, .078], [.334, .6032, .078], [.334, .6032, .0204]], [-s, 0, 0], .66);
  put([[-.334, .094, .078], [.334, .094, .078], [.334, .096, .0204], [-.334, .096, .0204]], [0, 1, 0], .8);
  ring([-.3517, .096, .3517, .61], [-.2794, .1602, .2794, .5958], .0204, .0084, [.84, .84, .84, .84][0], .6);
  put([[-.262, .683, .0748], [.262, .683, .0748], [.262, 1.095, .0748], [-.262, 1.095, .0748]], [0, 0, 1], [1, 1, .72, .72], 1); put([[-.283, .157, .0084], [.283, .157, .0084], [.283, .6, .0084], [-.283, .6, .0084]], [0, 0, 1], [1, 1, .62, .62], 1);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('normal', new Float32BufferAttribute(way, 3)); g.setAttribute('surf', new Float32BufferAttribute(surf, 4)); return g;
}
// where the bars run: a part of half the glass, or 1 for a hand's breadth from the edge. Last: 0 no bars, 1 the upper sash alone, 2 both (grids.js, PATTERNS)
const BARS = { '': [0, 0, 1], colonial: [1 / 3, 0, 2], prairie: [1, 1, 2], french: [1, 0, 2], none: [0, 0, 0] };

/* ---------- the house as the stage uses it ---------- */
export function createWhole({ renderer, scene, rig, key, room, manual, shadows, invalidate, picture }) {
  const u = { uGrain: { value: grain() }, uLeaves: { value: null }, uRoom: { value: null }, uClose: { value: 1 }, uWarm: { value: 0 }, uLamps: { value: [0, 1, 2, 3].map(() => new Vector4()) }, uHero: { value: 0 }, uTime: { value: 0 }, uDim: { value: 0 }, uPaintRun: { value: 99 }, uGridRun: { value: 99 }, uLightRun: { value: -1 } };
  const all = new Group(), sky = makeSky(u), band = makeBand(), homes = {}; all.visible = false; all.add(sky, band.mesh); scene.add(all);
  let mats = null, shape = null, shown = '', wipe = null, paintNow = new Color('#f2f1ed'), barsNow = BARS[''], lit = null, out = false; const took = {};
  const rest = () => (manual ? Promise.resolve() : Promise.race([new Promise(requestAnimationFrame), new Promise(r => setTimeout(r, 60))]));      // the next frame, also on a page that nobody looks at
  async function work(steps) { let from = performance.now(), sum = 0, most = 0; for (;;) { const t = performance.now(), { value, done } = steps.next(), d = performance.now() - t; sum += d; most = Math.max(most, d); if (done) return { value, sum, most }; if (performance.now() - from > 5) { await rest(); from = performance.now(); } } }

  // one home, a little in every frame
  function make(id) {
    if (!HOMES[id]) id = 'gray';
    return homes[id] ||= (async () => {
      if (!mats) { const l = await work(leaves()); u.uLeaves.value = l.value; await rest(); u.uRoom.value = await picture('room'); mats = materials(u); shape = windowShape(); await rest(); }
      const f = new Faces(), plan = { windows: [], doors: [], lamps: [] }, garden = { cards: [], r: luck(id.length * 97 + id.charCodeAt(0)) }, built = await work(HOMES[id].make(f, garden, plan)); await rest();
      const home = { id, view: built.value, edge: (await work(outline(f))).value, group: new Group(), windows: plan.windows, lamps: plan.lamps, state: [] };
      const g = new BufferGeometry(); for (const [name, list, n] of [['position', f.at, 3], ['normal', f.way, 3], ['color', f.tone, 3], ['surf', f.surf, 4]]) { g.setAttribute(name, new Float32BufferAttribute(list, n)); await rest(); }
      home.body = new Mesh(g, mats.body); home.body.name = 'house'; home.group.add(home.body);
      const n = plan.windows.length, panes = home.panes = new InstancedMesh(shape, mats.pane, n), own = shape.clone(), m = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1), r = luck(31); panes.geometry = own; const Each = panes.instanceMatrix.constructor;      // one value for each window or leaf: the bundle has the class but no name for it
      plan.windows.forEach((w, i) => { if (w.side) { q.setFromEuler(new Euler(0, -Math.PI / 2, 0)); m.compose(new Vector3(w.at + WALL, w.y, w.x), q, one); } else m.makeTranslation(w.x, w.y, (w.z ?? WALL) - WALL); panes.setMatrixAt(i, m); home.state.push({ far: Math.hypot(w.side ? 1.5 - w.x * .5 : w.x, w.y), was: paintNow, now: paintNow, at: 0, barsWas: barsNow, bars: barsNow, barsAt: 0, light: i ? .2 + r() * 2.4 : 0, id: i ? .05 + r() * .9 : 0 }); });
      for (const [name, size] of [['iWas', 3], ['iNow', 3], ['iWhen', 4], ['iBarsWas', 3], ['iBars', 3]]) { const a = new Each(new Float32Array(n * size), size); a.setUsage(DynamicDrawUsage); own.setAttribute(name, a); } write(home); home.group.add(panes); await rest();
      const cards = garden.cards, crowd = home.leaves = new InstancedMesh(new PlaneGeometry(1, 1), mats.leaf, cards.length), out = new Float32Array(cards.length * 3), tone = new Float32Array(cards.length * 4), e = new Euler(), v = new Vector3(), s = new Vector3();
      for (let i = 0; i < cards.length; i++) { const [x, y, z, size, a, b, c, tr, tg, tb, kind] = cards[i], upright = kind === 3; e.set(upright ? -.05 : -.16 + (r() - .5) * .6, -.34 + (r() - .5) * .8, upright ? 0 : r() * 6.283); q.setFromEuler(e); m.compose(v.set(x, y, z), q, s.setScalar(size)); crowd.setMatrixAt(i, m); out.set([a, b, c], i * 3); tone.set([tr, tg, tb, kind], i * 4); if (i % 260 === 259) await rest(); }
      crowd.geometry.setAttribute('iOut', new Each(out, 3)); crowd.geometry.setAttribute('iTone', new Each(tone, 4)); home.group.add(crowd); home.cards = cards.length;
      for (const o of [home.body, panes, crowd]) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.raycast = () => {}; } home.ray = Mesh.prototype.raycast.bind(home.body);
      home.group.visible = false; all.add(home.group);
      if (renderer.extensions.has('KHR_parallel_shader_compile')) { const was = all.visible; all.visible = home.group.visible = true; const ready = renderer.compileAsync(all, rig.cam, scene).catch(() => {}); all.visible = was; home.group.visible = shown === id; await ready; }
      took[id] = { ms: Math.round(built.sum), most: Math.round(built.most), triangles: f.at.length / 9 + n * own.attributes.position.count / 3 + cards.length * 2, cards: cards.length, windows: n }; return (home.ready = true), (homes[id].home = home);
    })().catch(e => { homes[id] = null; throw e; });
  }
  // the outline of a house as the camera sees it: the corners farthest out, each way round. Its garden does not count
  function* outline(f) {
    const a = -24 * Math.PI / 180, eye = [3 + Math.sin(a) * REACH, 2.6, 1 + Math.cos(a) * REACH], spots = [], out = new Set();
    for (let i = 0; i < f.at.length / 3; i++) { const kind = f.surf[i * 4 + 2], [x, y, z] = [f.at[i * 3], f.at[i * 3 + 1], f.at[i * 3 + 2]]; if (y < GROUND + .05 || kind === KIND.bark || kind === KIND.leaf) continue; const dx = x - eye[0], dz = z - eye[2], deep = -(dx * Math.sin(a) + dz * Math.cos(a)); spots.push([(dx * Math.cos(a) - dz * Math.sin(a)) / deep, (y - eye[1]) / deep, i]); }
    yield; for (let k = 0; k < 24; k++) { const c = Math.cos(k * Math.PI / 12), s = Math.sin(k * Math.PI / 12); let most = -1e9, at = 0; for (const [u, v, i] of spots) { const d = u * c + v * s; if (d > most) { most = d; at = i; } } out.add(at); if (k % 6 === 5) yield; }
    return [...out].map(i => [f.at[i * 3], f.at[i * 3 + 1], f.at[i * 3 + 2]]);
  }
  const get = id => homes[id]?.home;
  function write(h) { const a = h.panes.geometry.attributes; h.state.forEach((s, i) => { a.iWas.setXYZ(i, s.was.r, s.was.g, s.was.b); a.iNow.setXYZ(i, s.now.r, s.now.g, s.now.b); a.iWhen.setXYZW(i, s.at, s.barsAt, s.light, s.id); a.iBarsWas.setXYZ(i, ...s.barsWas); a.iBars.setXYZ(i, ...s.bars); }); for (const k of ['iWas', 'iNow', 'iWhen', 'iBarsWas', 'iBars']) a[k].needsUpdate = true; }
  const every = fn => Object.keys(homes).forEach(id => { const h = get(id); if (h) { h.state.forEach(fn); write(h); } });

  // The sun's shadow covers the whole house. It is drawn once and kept, because nothing on the house moves; the near one waits meanwhile
  const near = { map: null, matrix: null }, sun = key.shadow, box = sun.camera, cover = (l, r, t, b, n, f) => { Object.assign(box, { left: l, right: r, top: t, bottom: b, near: n, far: f }); key.target.updateMatrixWorld(); box.updateProjectionMatrix(); };
  function light(h) {
    if (h === lit) return; if (!lit) near.map = sun.map; lit = h;
    if (h) { const c = h.view, x = (c.x0 + c.x1) / 2, half = (c.x1 - c.x0) / 2 + 2.6; key.target.position.set(x, 2.2, -1); key.position.set(x + 15.6, 2.2 + 16.6, 17.6); cover(-half, half, half * .86, -half * .80, 6, 48); sun.normalBias = .03; sun.autoUpdate = false; sun.map = h.map || null; if (h.map) sun.matrix.copy(h.matrix); sun.needsUpdate = !h.map; }
    else { key.target.position.set(0, .5, 0); key.position.set(-2.1, 3.6, 3); cover(-1.5, 1.5, 2.1, -1.2, .5, 9); sun.normalBias = shadows().bias || .0025; sun.map = near.map; sun.autoUpdate = sun.needsUpdate = true; }
  }
  const keep = () => { if (lit && sun.map && !lit.map) { lit.map = sun.map; lit.matrix = sun.matrix.clone(); } };
  const drop = h => { if (h && h.map) { h.map.dispose(); h.map = null; if (h === lit) { sun.map = null; sun.needsUpdate = true; } } };
  function dress(id) { const h = get(id); if (!h) return; for (const k in homes) { const o = get(k); if (o) o.group.visible = k === id; } u.uLamps.value.forEach((v, i) => { const l = h.lamps[i]; if (l) v.set(...l, 1); else v.set(0, 0, 0, 0); }); }

  const api = {
    make, get, took, group: all, u,
    get shown() { return shown; }, get wiping() { return !!wipe; },
    ready: id => !!get(id),
    show(id) { shown = id; wipe = null; band.mesh.visible = false; dress(id); if (lit) light(get(id)); invalidate(); },
    // another home in place of this one. A band of light goes along the street, and behind it stands the other house
    async change(id, now) { await make(id); if (now || !shown || shown === id) { api.show(id); return; } if (wipe) api.show(wipe.to); wipe = { from: shown, to: id, t: 0 }; shown = id; invalidate(); },
    // a color for every window. The one they are looking at is first, the others follow as the light comes to them. wait: seconds until the second one
    paint(hex, now, wait = 0) {
      const next = new Color(hex), t = u.uPaintRun.value; paintNow = next; every((s, i) => { s.was = t - s.at > SWEEP / 2 ? s.now : s.was; s.now = next; s.at = i ? wait + .12 + s.far * SPREAD : 0; if (now) s.was = next; }); u.uPaintRun.value = now ? 99 : 0; invalidate();
    },
    grid(pattern, now, wait = 0) { const next = BARS[pattern] || BARS[''], t = u.uGridRun.value; barsNow = next; every((s, i) => { s.barsWas = t - s.barsAt > SWEEP / 2 ? s.bars : s.barsWas; s.bars = next; s.barsAt = i ? wait + .10 + s.far * SPREAD : 0; if (now) s.barsWas = next; }); u.uGridRun.value = now ? 99 : 0; invalidate(); },
    lights(on, now) { if (!on) u.uLightRun.value = -1; else if (now) u.uLightRun.value = 99; else if (u.uLightRun.value < 0) u.uLightRun.value = 0; },
    // where to stand, and what has to be seen of it
    shot() { return { yaw: -24, pitch: 1.1, margin: .94, reach: REACH, turn: [-16, 28], points: get(shown).edge }; },
    // the free part of the screen for the house. The price tag hangs into it from above: the house stands beside it or below it, whichever leaves it larger. In the middle, if that costs little
    space(i) {
      const [w] = rig.size, tag = i.tag; if (!tag || !tag.width || tag.left >= w - i.right || tag.bottom <= i.top) return i; const was = rig.inset, size = o => { rig.inset = { top: 0, right: 0, bottom: 0, left: 0, ...o }; const s = rig.solve(api.shot()); return s.lens; };
      const list = [{ ...i, top: Math.max(i.top, tag.bottom + 2) }, { ...i, right: Math.max(i.right, w - tag.left + 4) }], [a, b] = list.map(size); rig.inset = was; if (rig.size[1] - list[0].top - i.bottom < 90) return list[1]; return a >= b * .86 ? list[0] : list[1];
    },
    touches(x, y) { const h = get(shown); if (!h) return false; const ray = new Raycaster(), hits = []; ray.setFromCamera({ x: x / rig.size[0] * 2 - 1, y: 1 - y / rig.size[1] * 2 }, rig.cam); h.ray(ray, hits); hits.sort((a, b) => a.distance - b.distance); return !!hits[0] && hits[0].point.y > GROUND + .06; },
    get busy() { return !!wipe || u.uPaintRun.value < 3 || u.uGridRun.value < 3 || (u.uLightRun.value >= 0 && u.uLightRun.value < 3.6); },
    // out in the yard it is late afternoon: warmer sun, and deeper shade beside it
    sun(k) { if (out) { key.color.lerp(LATE, smooth(k) * .8); key.intensity *= lerp(1, 1.52, smooth(k)); scene.environmentIntensity *= lerp(1, .80, smooth(k)); } },
    // k: 0 close to the window, 1 out in the yard
    step(dt, k, dark, moving) {
      const on = k > .001 && !!get(shown); u.uDim.value = dark; if (on !== out) { out = on; all.visible = on; room.wall.visible = room.floor.visible = !on; room.cast.visible = !on && shadows().cast; }
      if (!on) { light(null); return; }
      u.uPaintRun.value += dt; u.uGridRun.value += dt; if (u.uLightRun.value >= 0) u.uLightRun.value += dt; if (moving) u.uTime.value += dt;
      u.uWarm.value = smooth(part(u.uLightRun.value, 1.2, 2.6)) * .9 * (1 - dark); u.uClose.value = 1 - smooth(part(k, .10, .75)); u.uHero.value = api.far(k) ? 1 : 0;
      if (!wipe) light(k > .30 ? get(shown) : null);
      if (wipe) { wipe.t += dt / 1.05; if (wipe.t >= 1) { const { from, to } = wipe; wipe = null; band.mesh.visible = false; dress(to); light(get(to)); drop(get(from)); } }
    },
    far: k => k > .80 && !!get(shown),      // so far away that the light kind of the window takes the place of the real one
    // during a change each side of the light is drawn with its own house, so nothing is drawn twice
    // hidden: the panel covers the whole width at the bottom and nothing moves, so what lies behind it is not drawn at all
    draw(render, hidden) {
      const [w, h] = rig.size, under = hidden ? Math.max(0, rig.inset.bottom - 96) : 0;
      if (!wipe || !get(wipe.from)) { if (under) { renderer.setScissorTest(true); renderer.setScissor(0, under, w, h - under); } render(); if (under) renderer.setScissorTest(false); keep(); return; }
      const f = rig.free(), e = ease.inOut2(clamp(wipe.t)), x = Math.round(lerp(Math.max(0, f.cx - f.fw / 2) - 70, Math.min(w, f.cx + f.fw / 2) + 70, e)), r = renderer.getPixelRatio();
      band.mesh.visible = true; band.u.uX.value = x * r; band.u.uWide.value = 80 * r; band.u.uPower.value = smooth(part(wipe.t, 0, .10)) * smooth(part(wipe.t, 1, .88)); renderer.setScissorTest(true);
      for (const [id, a, b] of [[wipe.to, 0, x], [wipe.from, x, w]]) { if (b <= a || a >= w || b <= 0) continue; dress(id); light(get(id)); renderer.setScissor(Math.max(0, a), under, Math.min(w, b) - Math.max(0, a), h - under); render(); keep(); }
      renderer.setScissorTest(false); dress(wipe.to);
    },
    // the shadows have to be drawn again: another quality, or the graphics chip was away
    renew() { const now = lit; for (const id in homes) drop(get(id)); near.map = null; if (now) sun.normalBias = .03; if (out) room.cast.visible = false; },
    dispose() { [u.uGrain, u.uLeaves].forEach(t => t.value?.dispose()); }
  };
  return api;
}
