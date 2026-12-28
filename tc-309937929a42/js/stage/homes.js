// The four homes around the window, as plain lists of faces: one for each kind of wall (house.js, HOUSES), changed with the button of js/onhome.js.
// Nothing here knows about light or drawing; home.js does that. Every measure is in meters, as seen from the yard:
// x to the right, y up, z toward the visitor. The window on the page stands at x 0, y 0 in each of them, and never moves.
import { Color } from '../../vendor/three.js';

// how a face is drawn (home.js, SURFACE)
export const KIND = { plain: 0, siding: 1, brick: 2, shingle: 3, louver: 4, door: 5, lawn: 6, path: 7, stone: 8, metal: 9, lamp: 10, mulch: 11, lite: 12, garage: 13, bark: 14, leaf: 15, upright: 16 };
const K = KIND, WALL = .0855;      // the front of the wall, a hair behind the piece of wall that is seen close up
const GROUND = -1.28, FLOOR = -.78, UP = 2.72, EAVE = 4.34, TRIM = .078;      // the ground, the first floor, where the upper windows begin, and where the wall ends
const W = .8, H = 1.224;
const rgb = hex => { const c = new Color(hex); return [c.r, c.g, c.b]; }, dim = (c, k) => c.map(v => v * k);
const WHITE = rgb('#f1f0ea'), STONE = rgb('#b3aa9c'), MULCH = rgb('#4a3628'), LAWN = rgb('#66793f'), PATH = rgb('#b9b2a5'), BARK = rgb('#5d4c3d'), DARK = rgb('#23272b');

/* ---------- faces ---------- */
export class Faces {
  constructor() { this.at = []; this.way = []; this.tone = []; this.surf = []; }
  // four corners, against the clock as seen from outside. uv: where on its surface each corner is, in meters. ao: how much light gets there
  quad(p, tone, kind = 0, uv = null, ao = 1) {
    const [a, b, , d] = p, u = [0, 1, 2].map(i => b[i] - a[i]), v = [0, 1, 2].map(i => d[i] - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    for (const i of [0, 1, 2, 0, 2, 3]) { const q = uv ? uv[i] : [p[i][0], p[i][1]]; this.at.push(...p[i]); this.way.push(n[0] / l, n[1] / l, n[2] / l); this.tone.push(...tone); this.surf.push(q[0], q[1], kind, Array.isArray(ao) ? ao[i] : ao); }
  }
  tri(p, tone, kind, uv, ao = 1) { this.quad([p[0], p[1], p[2], p[2]], tone, kind, [uv[0], uv[1], uv[2], uv[2]], ao); this.trim(); }
  trim() { for (const [list, n] of [[this.at, 3], [this.way, 3], [this.tone, 3], [this.surf, 4]]) list.length -= 3 * n; }      // the second half of a triangle is nothing
  // the sides that can be seen: f front, l left, r right, t top, b below
  box(x0, x1, y0, y1, z0, z1, tone, kind = 0, ao = 1, sides = 'flrtb') {
    for (const s of sides) {
      if (s === 'f') this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], tone, kind, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ao);
      if (s === 'l') this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], tone, kind, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], ao);
      if (s === 'r') this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], tone, kind, [[z1, y0], [z0, y0], [z0, y1], [z1, y1]], ao);
      if (s === 't') this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], tone, kind, [[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]], ao);
      if (s === 'b') this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], tone, kind, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], ao * .6);
    }
  }
  // round, standing up; rounded by its normals
  post(x, z, y0, y1, r0, r1, tone, kind = 0, n = 10, lean = [0, 0], ao = 1) {
    const slope = (r0 - r1) / Math.max(.01, y1 - y0), from = this.at.length / 3;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, p = (t, r, y, k) => [x + Math.sin(t) * r + lean[0] * k, y, z + Math.cos(t) * r + lean[1] * k];
      this.quad([p(a, r0, y0, 0), p(b, r0, y0, 0), p(b, r1, y1, 1), p(a, r1, y1, 1)], tone, kind, [[a * r0, y0], [b * r0, y0], [b * r0, y1], [a * r0, y1]], ao);
      const at = from * 3 + i * 18; [a, b, b, a, b, a].forEach((t, k) => { const w = Math.hypot(1, slope); this.way.splice(at + k * 3, 3, Math.sin(t) / w, slope / w, Math.cos(t) / w); });
    }
  }
  // a wall with openings, in one plane. to: from (along, up) to a point; holes: [x0, y0, x1, y1]. Darker right under the eave and near the ground
  wall(to, x0, x1, y0, y1, holes, tone, kind, { under = .5, low = .3 } = {}) {
    const inside = (v, a, b) => v > a + 1e-4 && v < b - 1e-4, cut = (list, a, b) => [...new Set([a, b, ...list.filter(v => inside(v, a, b))])].sort((p, q) => p - q);
    const xs = cut(holes.flatMap(h => [h[0], h[2]]), x0, x1), ys = cut([...holes.flatMap(h => [h[1], h[3]]), y1 - .16, y1 - under, y0 + low], y0, y1);
    const ao = y => (y > y1 - .01 ? .42 : y > y1 - .17 ? .62 : y < y0 + .01 ? .62 : 1);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
      const [a, b, c, d] = [xs[i], xs[i + 1], ys[j], ys[j + 1]]; if (holes.some(h => a > h[0] - 1e-4 && b < h[2] + 1e-4 && c > h[1] - 1e-4 && d < h[3] + 1e-4)) continue;
      this.quad([to(a, c), to(b, c), to(b, d), to(a, d)], tone, kind, [[a, c], [b, c], [b, d], [a, d]], [ao(c), ao(c), ao(d), ao(d)]);
    }
  }
}

/* ---------- the parts of a house ---------- */
const front = z => (x, y) => [x, y, z], left = x => (z, y) => [x, y, z];
// a plane of a roof: its lower edge from a to b, its upper edge from d to c. It has a thickness, white boards along its edges and a soffit below
function slope(f, [a, b, c, d], tone, { thick = .09, edge = WHITE, kind = K.shingle, rakes = 'lr', run = 0 } = {}) {
  const up = Math.hypot(...[0, 1, 2].map(i => d[i] - a[i])), along = p => (Math.abs(a[0] - b[0]) > Math.abs(a[2] - b[2]) ? p[0] : p[2]), low = p => [p[0], p[1] - thick, p[2]];
  f.quad([a, b, c, d], tone, kind, [[along(a), run], [along(b), run], [along(c), run + up], [along(d), run + up]]);
  f.quad([low(a), low(b), b, a], edge, 0, null, .94);
  f.quad([low(d), low(c), low(b), low(a)], edge, 0, null, .5);
  if (rakes.includes('l')) f.quad([low(d), low(a), a, d], edge, 0, null, .95);
  if (rakes.includes('r')) f.quad([low(b), low(c), c, b], edge, 0, null, .95);
}
function gutter(f, x0, x1, y, z, drop = [], tone = WHITE, to = GROUND) {      // along the eave, with its downspouts
  f.box(x0, x1, y - .115, y, z, z + .10, tone, K.metal, 1, 'flb'); f.box(x0 - .01, x1 + .01, y - .012, y + .012, z, z + .115, tone, K.metal, 1, 'ft');
  for (const [x, wall] of drop) { f.box(x - .04, x + .04, to + .1, y - .42, wall, wall + .07, tone, K.metal, .96, 'flr'); f.quad([[x - .04, y - .44, wall + .07], [x + .04, y - .44, wall + .07], [x + .04, y - .1, z + .05], [x - .04, y - .1, z + .05]], tone, K.metal, null, .8); }
}
// a roof whose ridge runs along the front, with the triangle of wall at its left end
function sideRoof(f, { x0, x1, z = WALL, deep, y = EAVE, rise, over = .42, rake = .28, tone, wall, kind, vent = true }) {
  const mid = z - deep / 2, ridge = y + deep / 2 * rise, out = over * rise, a = x0 - rake, b = x1 + rake, back = z - deep, t = .10;
  slope(f, [[a, y - out + t, z + over], [b, y - out + t, z + over], [b, ridge + t, mid], [a, ridge + t, mid]], tone, { rakes: '' });
  slope(f, [[b, y - out + t, back - over], [a, y - out + t, back - over], [a, ridge + t, mid], [b, ridge + t, mid]], tone, { rakes: '' });
  f.box(a, b, ridge + t - .035, ridge + t + .022, mid - .13, mid + .13, dim(tone, .9), K.shingle, 1, 'flt');      // the caps along the ridge
  for (const s of [1, -1]) {      // the rake boards at the left end, with the shadow line of the shingles above them
    const e = [a, y - out + t, mid + s * (deep / 2 + over)], r = [a, ridge + t, mid], q = (p, k, d = 0) => [p[0] - d, p[1] - k, p[2]], face = (p0, p1, d0, d1, x, tone, ao) => f.quad(s > 0 ? [q(p1, d1, x), q(p0, d1, x), q(p0, d0, x), q(p1, d0, x)] : [q(p0, d1, x), q(p1, d1, x), q(p1, d0, x), q(p0, d0, x)], tone, 0, null, ao);
    face(e, r, .03, .22, .012, WHITE, 1); face(e, r, 0, .035, .03, dim(tone, .8), 1);
  }
  f.quad([[a, y - out, z + over], [b, y - out, z + over], [b, y - out + .001, z], [a, y - out + .001, z]].reverse(), WHITE, 0, null, .5);
  const peak = p => left(x0)(p[0], p[1]); f.tri([[back, y], [z, y], [mid, ridge]].map(peak), wall, kind, [[back, y], [z, y], [mid, ridge]], [.95, .95, .6, .6]);
  if (vent) { const w = .24, h = .42, v = ridge - 1.35; f.box(x0 - .03, x0, v - h - .07, v + h + .07, mid - w - .07, mid + w + .07, WHITE, 0, 1, 'flrt'); f.quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x0 - .034, v + b * h, mid + a * w]), dim(WHITE, .8), K.louver, [[0, 0], [w * 2, 0], [w * 2, h * 2], [0, h * 2]], .9); }
  return { ridge, mid, slopeAt: zz => ridge + t - (Math.abs(zz - mid)) * rise };
}
// a gable that looks at the street
function frontRoof(f, { x0, x1, z, back, y = EAVE, rise, over = .36, tone, wall, kind, holes = [], rake = .19, soffit = true }) {
  const mid = (x0 + x1) / 2, ridge = y + (x1 - x0) / 2 * rise, out = over * rise, t = .10, zf = z + over * .8;
  slope(f, [[x0 - over, y - out + t, back], [x0 - over, y - out + t, zf], [mid, ridge + t, zf], [mid, ridge + t, back]], tone, { rakes: '' });
  slope(f, [[x1 + over, y - out + t, zf], [x1 + over, y - out + t, back], [mid, ridge + t, back], [mid, ridge + t, zf]], tone, { rakes: '' });
  for (const s of [-1, 1]) {
    const e = [mid + s * ((x1 - x0) / 2 + over), y - out + t], top = [mid, ridge + t], put = (d0, d1, zz, tone, ao = 1) => { const p = [[e[0], e[1] - d1, zz], [top[0], top[1] - d1, zz], [top[0], top[1] - d0, zz], [e[0], e[1] - d0, zz]]; f.quad(s < 0 ? p : [p[1], p[0], p[3], p[2]], tone, 0, null, ao); };
    put(.03, rake + .03, zf + .012, WHITE); put(0, .036, zf + .035, dim(tone, .8));
  }
  // the wall in the gable, cut into strips so that an opening can be left in it
  const at = yy => (ridge - yy) / rise, rows = [y, ...holes.flatMap(h => [h[1], h[3]]), ridge].sort((a, b) => a - b);
  for (let i = 0; i < rows.length - 1; i++) {
    const [a, b] = [rows[i], rows[i + 1]], hole = holes.find(h => h[1] < b - 1e-4 && h[3] > a + 1e-4), parts = hole ? [[-1, hole[0], hole[0]], [1, hole[2], hole[2]]] : [[0]];
    for (const [s, ha, hb] of parts) { const p = s === 0 ? [[mid - at(a), a], [mid + at(a), a], [mid + at(b), b], [mid - at(b), b]] : s < 0 ? [[mid - at(a), a], [ha, a], [hb, b], [mid - at(b), b]] : [[ha, a], [mid + at(a), a], [mid + at(b), b], [hb, b]]; f.quad(p.map(q => front(z)(...q)), wall, kind, p, [.9, .9, .72, .72]); }
  }
  return { ridge, mid };
}
const VIEW = [W / 2 - .012, H - .012];
// a window of the light kind: its opening, the boards round it and, if it has them, its shutters. The boards are those of house.js
function casing(f, w, shutter) {
  const { x, y, z = WALL } = w, sink = .001, box = (a, b, c, d, e, g, tone, kind, ao) => (w.side ? f.box(w.at - (g - WALL) - .0855 + WALL, w.at - (e - WALL), c, d, x + a, x + b, tone, kind, ao, 'lfrtb') : f.box(x + a, x + b, c, d, z + e - WALL, z + g - WALL, tone, kind, ao, 'flrtb'));
  const [e, g] = [.0855, .108];
  for (const s of [-.4845, .4845]) box(s - .0065, s + .0065, y - .0385, y + 1.2915, e, .1045, WHITE);
  box(-W / 2 - TRIM, W / 2 + TRIM, y + H, y + H + TRIM + .006 - sink, e, g, WHITE);
  box(-W / 2 - TRIM, -W / 2, y, y + H, e, g - .003, WHITE); box(W / 2, W / 2 + TRIM, y, y + H, e, g - .003, WHITE); box(-W / 2 - TRIM - .025, W / 2 + TRIM + .025, y - .052, y - sink, e, .141, WHITE);
  if (!shutter || w.bare) return;
  for (const s of [-1, 1]) {      // two louvered fields in a frame
    const a = s < 0 ? -W / 2 - TRIM - .40 : W / 2 + TRIM + .02, b = a + .38, lo = y - .03, hi = y + H + TRIM * .8, half = (lo + hi) / 2 - .03, r = .052, f2 = .118;
    for (const [p, q, m, n] of [[a, a + r, lo, hi], [b - r, b, lo, hi], [a + r, b - r, lo, lo + r * 1.5], [a + r, b - r, half, half + r], [a + r, b - r, hi - r, hi]]) box(p, q, m, n, e, f2, shutter, 0, 1);
    for (const [m, n] of [[lo + r * 1.5, half], [half + r, hi - r]]) { const p = [[a + r, m], [b - r, m], [b - r, n], [a + r, n]]; f.quad(p.map(([u, v]) => (w.side ? [w.at - .012, v, x + u] : [x + u, v, z + .012])), shutter, K.louver, p.map(([u, v]) => [u, v - m]), .86); }
  }
}
const hole = w => [w.x - VIEW[0], w.y + .012, w.x + VIEW[0], w.y + VIEW[1]];
function corner(f, x, z, y0, y1, tone = WHITE) { f.box(x - .022, x + .11, y0, y1, z - .11, z + .022, tone, 0, 1, 'fl'); }      // the board at a corner of siding
// the door: panels are drawn on it. lites: glass at its sides and above
function door(f, x, z, tone, { lites = 1, wide = .92 } = {}) {
  const y = FLOOR + .03, h = 2.06, a = x - wide / 2, b = x + wide / 2, L = .30, s = lites ? L + .07 : 0, back = z - .07, top = y + h;
  f.quad([[a, y], [b, y], [b, top], [a, top]].map(p => front(back)(...p)), tone, K.door, [[0, 0], [.92, 0], [.92, h], [0, h]], .92);
  if (lites) for (const [m, n] of [[a - s, a - .07], [b + .07, b + s]]) { f.quad([[m, y + .55], [n, y + .55], [n, top], [m, top]].map(p => front(back)(...p)), WHITE, K.lite, [[0, 0], [n - m, 0], [n - m, h - .55], [0, h - .55]]); f.box(m, n, y, y + .55, back, back + .02, WHITE, 0, .9, 'ft'); }
  if (lites) { f.quad([[a - s, top + .08], [b + s, top + .08], [b + s, top + .36], [a - s, top + .36]].map(p => front(back)(...p)), WHITE, K.lite, [[0, 0], [b - a + s * 2, 0], [b - a + s * 2, .28], [0, .28]]); f.box(a - s, b + s, top, top + .08, back, back + .05, WHITE, 0, .95, 'fb'); }
  const up = top + (lites ? .36 : 0), t = .13; for (const [m, n] of [[a - s - t, a - s], [b + s, b + s + t], ...(lites ? [[a - .07, a], [b, b + .07]] : [])]) f.box(m, n, y, up, back, z + (n - m > .1 ? .03 : -.01), WHITE, 0, .97, 'flr');
  f.box(a - s - t - .03, b + s + t + .03, up, up + .17, back, z + .045, WHITE, 0, .97, 'flrb'); f.box(a - s, b + s, FLOOR - .02, y, back, z + .06, STONE, 0, .9, 'ft');
  f.box(b - .115, b - .085, y + .86, y + 1.10, back, back + .05, rgb('#c79b4b'), K.metal, 1, 'flrtb');
  return [a - s - .02, FLOOR, b + s + .02, up];
}
const lamp = (f, x, y, z) => { f.box(x - .075, x + .075, y + .24, y + .29, z, z + .17, DARK, 0); f.box(x - .06, x + .06, y, y + .24, z + .03, z + .15, rgb('#ffd9a0'), K.lamp); f.box(x - .07, x + .07, y - .03, y, z + .02, z + .16, DARK, 0); for (const s of [-1, 1]) f.box(x + s * .06 - .008, x + s * .06 + .008, y, y + .24, z + .145, z + .158, DARK, 0); };
function steps(f, x0, x1, z, n, tone, kind = K.path, from = FLOOR) { for (let i = 1; i <= n; i++) f.box(x0, x1, GROUND, from - (from - GROUND) * i / (n + 1), z, z + .30 * i, tone, kind, 1, 'flrt'); }
function column(f, x, z, y0, y1, r = .115) { f.box(x - r * 1.45, x + r * 1.45, y0, y0 + .12, z - r * 1.45, z + r * 1.45, WHITE); f.post(x, z, y0 + .12, y1 - .14, r, r * .86, WHITE, 0, 14); f.post(x, z, y0 + .12, y0 + .17, r * 1.28, r * 1.12, WHITE, 0, 14); f.post(x, z, y1 - .17, y1 - .12, r * .95, r * 1.2, WHITE, 0, 14); f.box(x - r * 1.4, x + r * 1.4, y1 - .12, y1, z - r * 1.4, z + r * 1.4, WHITE); }
function rail(f, a, b, z, y, side = false) {      // a railing with its balusters
  const bar = (m, n, lo, hi, t) => (side ? f.box(z - t, z + t, lo, hi, m, n, WHITE, 0, 1, 'flrt') : f.box(m, n, lo, hi, z - t, z + t, WHITE, 0, 1, 'flrt'));
  bar(a, b, y + .82, y + .88, .035); bar(a, b, y + .10, y + .15, .025); const n = Math.round((b - a) / .125); for (let i = 1; i < n; i++) { const p = a + (b - a) * i / n; bar(p - .016, p + .016, y + .15, y + .82, .016); }
}
/* ---------- the garden ---------- */
// what grows is a list of leaf cards: [x, y, z, size, outward x, y, z, tone r, g, b, which leaf]
export function luck(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function mound(g, f, x, z, rx, ry, rz, n, hex, { leaf = 0, base = GROUND, size = .42, up = 0, core = true, dark = .55 } = {}) {
  const tone = rgb(hex), r = g.r;
  if (core) { const deep = dim(tone, .22), m = 7, k = 4; for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) { const p = (a, b) => { const t = a / m * Math.PI * 2, q = b / k * Math.PI / 2; return [x + Math.sin(t) * Math.cos(q) * rx * .80, base + up + Math.sin(q) * ry * .84, z + Math.cos(t) * Math.cos(q) * rz * .80]; }; f.quad([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], deep, K.leaf); } }
  for (let i = 0; i < n; i++) {
    const t = (r() * 1.35 - .72) * Math.PI, q = Math.asin(r() ** .85), d = .84 + r() * .2, o = [Math.sin(t) * Math.cos(q), Math.sin(q), Math.cos(t) * Math.cos(q)];
    const shade = (dark + (1 - dark) * Math.min(1, .25 + o[1] * 1.05)) * (.86 + r() * .28), warm = (r() - .5) * .10;
    g.cards.push([x + o[0] * rx * d, base + up + Math.max(.06, o[1] * ry * d), z + o[2] * rz * d, size * (.8 + r() * .5), ...o, tone[0] * shade * (1 + warm), tone[1] * shade, tone[2] * shade * (1 - warm), leaf]);
  }
}
function crown(g, f, x, y, z, r0, n, hex, { size = .8, flat = .82, leaf = 0, haze = 0, blobs = 9, dark = .42 } = {}) {      // the head of a tree: several clumps with room between them
  const r = g.r, tone = rgb(hex), sky = rgb('#b7c8d2');
  for (let i = 0; i < n; i++) {
    const b = i % blobs, t = b * 2.399, h = b / (blobs - 1), w = Math.sin(Math.PI * (.16 + h * .74)) * r0 * .60, c = [x + Math.sin(t) * w, y + (h - .42) * r0 * 1.75 * flat, z + Math.cos(t) * w * .8], s = r0 * (.42 + .16 * Math.sin(b * 5.1));
    const a = r() * Math.PI * 2, e = r() * 2 - 1, k = Math.sqrt(1 - e * e), o = [Math.sin(a) * k, e, Math.cos(a) * k], d = .45 + Math.sqrt(r()) * .75, p = [0, 1, 2].map(i => c[i] + o[i] * s * d);
    const out = [0, 1, 2].map(i => (p[i] - [x, y, z][i]) / r0 * .85 + o[i] * .4 + (r() - .5) * .35), shade = (dark + (1 - dark) * Math.max(0, Math.min(1, .40 + out[1] * .5 + (d - .8) * .5))) * (.78 + r() * .4);
    g.cards.push([...p, size * (.6 + r() * .75), ...out, ...tone.map((v, i) => v * shade * (1 - haze) + sky[i] * haze * .42), leaf]);
  }
}
function tree(g, f, x, z, tall, r0, hex, more = {}) {
  const r = g.r, y = GROUND; f.post(x, z, y, y + tall * .52, .17 * r0 / 2, .11 * r0 / 2, BARK, K.bark, 9, [(r() - .5) * .3, 0]); f.post(x, z, y - .02, y + .22, .27 * r0 / 2, .165 * r0 / 2, BARK, K.bark, 9);
  for (let i = 0; i < 5; i++) { const a = i * 2.4 + r(), l = r0 * .62; f.post(x, z, y + tall * (.36 + i * .035), y + tall * (.62 + r() * .1), .075 * r0 / 2, .02, BARK, K.bark, 5, [Math.sin(a) * l, Math.cos(a) * l * .7]); }
  crown(g, f, x, y + tall - r0 * .78, z, r0, more.n || 260, hex, more);
}
// a strip of ground along a line of points: [x, z, half as wide]
function strip(f, line, tone, kind, lift = .012) {
  let run = 0; for (let i = 0; i < line.length - 1; i++) {
    const [x, z, w] = line[i], [x2, z2, w2] = line[i + 1], way = k => { const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, m = way(i), n = way(i + 1), len = Math.hypot(x2 - x, z2 - z), y = GROUND + lift;
    f.quad([[x + m[0] * w, y, z + m[1] * w], [x2 + n[0] * w2, y, z2 + n[1] * w2], [x2 - n[0] * w2, y, z2 - n[1] * w2], [x - m[0] * w, y, z - m[1] * w]], tone, kind, [[w, run], [w2, run + len], [-w2, run + len], [-w, run]].map(([a, b]) => [a, b])); run += len;
  }
}
const curve = (pts, w, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * (pts.length - 1), k = Math.min(pts.length - 2, Math.floor(t)), s = t - k, p = j => pts[Math.max(0, Math.min(pts.length - 1, j))], at = d => { const [a, b, c, e] = [p(k - 1)[d], p(k)[d], p(k + 1)[d], p(k + 2)[d]]; return .5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - e) * s * s + (3 * b - a - 3 * c + e) * s * s * s); }; return [at(0), at(1), w]; });
function yard(f, g, { walk, tones = {}, beds }) {
  f.quad([[-46, GROUND, 40], [52, GROUND, 40], [52, GROUND, -46], [-46, GROUND, -46]], tones.lawn || LAWN, K.lawn, [[-46, 40], [52, 40], [52, -46], [-46, -46]]);
  if (beds) for (const b of beds) strip(f, curve(b.line, b.w, 12), MULCH, K.mulch, .010);
  if (walk) { strip(f, curve(walk.line, walk.w + .035, 18), dim(walk.tone || PATH, .55), K.plain, .014); strip(f, curve(walk.line, walk.w, 18), walk.tone || PATH, K.path, .02); }
}
// tufts of grass where the lawn meets a bed, a path or a tree
function tufts(g, list, hex = '#66793f') { const tone = rgb(hex), r = g.r; for (const [x0, z0, x1, z1, n] of list) for (let i = 0; i < n * 2; i++) { const t = r(), s = .62 + r() * .35; g.cards.push([x0 + (x1 - x0) * t, GROUND + .015, z0 + (z1 - z0) * t + (r() - .5) * .22, .12 + r() * .10, 0, .9, .4, ...dim(tone, s), 3]); } }
function far(g, f, list) {
  for (let i = 0; i < 15; i++) mound(g, f, -19 + i * 3 + g.r() * 1.4, -10.5 - g.r() * 2.5, 1.5 + g.r() * .5, 1.7 + g.r() * .9, .9, 26, ['#4d6138', '#566a3c', '#475c3a'][i % 3], { size: 1.05, core: true, dark: .45 });
  for (const [x, z, tall, r0, hex, haze] of list) { f.post(x, z, GROUND, GROUND + tall * .5, .2, .14, dim(BARK, .8), K.bark, 5); crown(g, f, x, GROUND + tall - r0 * .75, z, r0, 150, hex, { size: 1.5, haze, blobs: 8, dark: .5 }); } }

/* ---------- the four homes ---------- */
// Each step is done in a frame of its own, so that nothing stutters while a house is built. Each returns what the camera has to keep in view
const wallsOf = (f, h, tone, kind, { x0, x1, z = WALL, deep, y = EAVE, sides = true, base = STONE, baseKind = K.stone, sill = FLOOR - .13 }) => {
  const own = h.windows.filter(w => !w.side && (w.z ?? WALL) === z && w.x > x0 && w.x < x1 && w.y < y), side = h.windows.filter(w => w.side && w.at === x0);
  f.wall(front(z), x0, x1, sill, y, [...own.map(hole), ...h.doors.filter(d => d.z === z).map(d => d.hole)], tone, kind);
  f.box(x0 - .02, x1 + .02, GROUND, sill + .02, z - deep, z + .03, base, baseKind, .9, 'flt');
  if (sides) f.wall(left(x0), z - deep, z, sill, y, side.map(hole), tone, kind);
};
export const HOMES = {
  // gray siding: a gable to the street beside a deep porch on stone piers, charcoal roof, blue door
  gray: { *make(f, g, h) {
    const tone = rgb('#8f9ba3'), roof = rgb('#4d5257'), b = WALL - 1.15, stone = rgb('#a9a59c'), blue = rgb('#2f4a5c');
    h.windows.push({ x: 0, y: 0 }, { x: -.478, y: UP }, { x: .478, y: UP }, { x: 3.35, y: 0, z: b }, { x: 7.0, y: 0, z: b }, { x: 3.35, y: UP, z: b }, { x: 5.2, y: UP, z: b }, { x: 7.05, y: UP, z: b }, { x: -2.2, y: 0, side: 1, at: -1.95 }, { x: -5.0, y: 0, side: 1, at: -1.95 }, { x: -2.2, y: UP, side: 1, at: -1.95 }, { x: -5.0, y: UP, side: 1, at: -1.95 });
    h.doors.push({ z: b, hole: door(f, 5.2, b, blue) }); lamp(f, 4.22, FLOOR + 1.72, b); lamp(f, 6.18, FLOOR + 1.72, b); h.lamps.push([4.22, FLOOR + 1.85, b + .15], [6.18, FLOOR + 1.85, b + .15]);
    wallsOf(f, h, tone, K.siding, { x0: -1.95, x1: 1.95, deep: 7.4, base: stone }); yield;
    wallsOf(f, h, tone, K.siding, { x0: 1.95, x1: 8.05, z: b, deep: 6.2, sides: false, base: stone }); f.box(1.95, 1.96, GROUND, EAVE, b, WALL, tone, K.siding, .9, 'r');
    corner(f, -1.95, WALL, FLOOR - .13, EAVE); f.box(1.84, 1.972, FLOOR - .13, EAVE, WALL - .1, WALL + .022, WHITE, 0, 1, 'fr'); f.box(7.94, 8.07, FLOOR - .13, EAVE, b - .1, b + .022, WHITE, 0, 1, 'fr');
    f.box(-1.99, 1.99, EAVE - .30, EAVE - .02, WALL - .02, WALL + .035, WHITE, 0, .74, 'flb'); f.box(1.95, 8.09, EAVE - .30, EAVE - .02, b - .02, b + .035, WHITE, 0, .62, 'fb'); f.box(-1.985, -1.95, EAVE - .3, EAVE - .02, WALL - 7.4, WALL, WHITE, 0, .8, 'lb');
    for (const w of h.windows) casing(f, w); yield;
    const main = sideRoof(f, { x0: -1.95, x1: 8.05, z: b, deep: 6.25, rise: .62, tone: roof, wall: tone, kind: K.siding });
    const shingle = rgb('#7d8a93'); frontRoof(f, { x0: -1.95, x1: 1.95, z: WALL, back: main.mid, rise: .86, tone: roof, wall: shingle, kind: K.shingle });
    f.box(-.30, .30, EAVE + .34, EAVE + 1.02, WALL, WALL + .03, WHITE); f.quad([[-.23, EAVE + .41], [.23, EAVE + .41], [.23, EAVE + .95], [-.23, EAVE + .95]].map(p => front(WALL + .034)(...p)), dim(WHITE, .85), K.louver, [[0, 0], [.46, 0], [.46, .54], [0, .54]], .9);
    gutter(f, 2.3, 8.33, EAVE - .20, b + .42, [[7.86, b + .03]]); yield;
    // the porch
    const p0 = 1.95, p1 = 8.2, zf = WALL + .72, top = 1.72; f.box(p0, p1, FLOOR - .16, FLOOR, b, zf + .08, rgb('#8d8a86'), 0, .9, 'ft'); f.box(p0, p1, GROUND, FLOOR - .16, b, zf + .02, stone, K.stone, .72, 'f');
    f.box(p0, p1 + .06, top, top + .30, zf - .16, zf + .04, WHITE, 0, .97, 'flrb'); f.quad([[p0, top + .16, zf], [p1, top + .16, zf], [p1, top + .16, b], [p0, top + .16, b]].reverse(), WHITE, 0, null, .55);
    slope(f, [[p0 - .02, top + .30, zf + .36], [p1 + .3, top + .30, zf + .36], [p1 + .3, top + .92, b], [p0 - .02, top + .92, b]], roof, { rakes: '' }); gutter(f, p0, p1 + .3, top + .29, zf + .36); f.box(p0, p1 + .1, top + .88, top + .97, b, b + .05, WHITE, 0, .9, 'ft');
    for (const x of [2.22, 4.02, 6.38, 7.98]) { f.box(x - .235, x + .235, GROUND, FLOOR + .74, zf - .40, zf + .07, stone, K.stone, 1, 'flr'); f.box(x - .27, x + .27, FLOOR + .74, FLOOR + .82, zf - .435, zf + .105, dim(WHITE, .86)); f.box(x - .15, x + .15, FLOOR + .82, top, zf - .32, zf - .02, WHITE); f.box(x - .185, x + .185, top - .1, top, zf - .355, zf + .015, WHITE); f.box(x - .185, x + .185, FLOOR + .82, FLOOR + .92, zf - .355, zf + .015, WHITE); }
    for (const [m, n] of [[2.46, 3.78], [6.62, 7.74]]) rail(f, m, n, zf - .17, FLOOR); steps(f, 4.3, 6.1, zf + .08, 2, dim(PATH, .95)); yield;
    yard(f, g, { walk: { line: [[5.2, zf + .55], [5.15, 2.6], [4.0, 5.0], [2.7, 8.2], [2.2, 13]], w: .62 }, beds: [{ line: [[-3.1, -.2], [-2.0, 1.15], [0, 1.28], [1.7, 1.45], [4.1, 1.75]], w: .72 }, { line: [[6.3, 1.65], [7.4, 1.55], [8.9, .9]], w: .62 }] }); yield;
    for (const [x, z, s] of [[-1.55, .95, .50], [-.62, 1.08, .40], [.30, 1.10, .38], [1.24, 1.12, .43]]) mound(g, f, x, z, s * 1.05, s * 1.14, s, 46, '#576c41', { size: .34 });
    for (const [x, z] of [[2.35, 1.5], [3.15, 1.58], [3.85, 1.7], [6.75, 1.62], [7.6, 1.5]]) mound(g, f, x, z, .36, .40, .32, 30, '#687847', { size: .30 }); mound(g, f, 8.6, 1.0, .55, .72, .5, 46, '#748453', { leaf: 2, size: .36 }); yield;
    tree(g, f, -4.0, 1.6, 3.1, 1.30, '#7d2f2a', { size: .52, n: 230, dark: .5 }); tree(g, f, 10.9, .6, 8.2, 2.6, '#5d7444', { n: 380, size: .95 }); yield;
    far(g, f, [[-8.5, -9, 9.5, 3.4, '#5a6d49', .22], [-3.5, -14, 11, 3.9, '#576a4c', .32], [13.8, -9, 9.8, 3.6, '#556a45', .22], [19, -13, 11, 4.4, '#596b4d', .32], [-15, -14, 11, 4.4, '#596b4d', .34]]); tufts(g, [[-3.9, .4, -2.2, 1.95, 12], [-2.2, 1.95, 4.4, 2.55, 40], [6, 2.3, 9.3, 1.7, 18]]);
    return { x0: -2.25, x1: 8.35, y1: main.ridge + .1, z1: zf + .3, top: [[0, EAVE + 2.02, .5]] };
  } },
  // red brick: a center-hall colonial, five windows wide, black shutters, white portico, chimney at its end
  brick: { *make(f, g, h) {
    const tone = rgb('#9a4f3c'), roof = rgb('#5d5a5c'), black = rgb('#1d2226'), x0 = -1.42, x1 = 9.98, mid = 4.28, s = 2.14;
    for (const y of [0, UP]) for (let i = 0; i < 5; i++) if (y || i !== 2) h.windows.push({ x: i * s, y }); h.windows.push({ x: -1.35, y: 0, side: 1, at: x0 }, { x: -6.1, y: 0, side: 1, at: x0 }, { x: -1.35, y: UP, side: 1, at: x0 }, { x: -6.1, y: UP, side: 1, at: x0 });
    h.doors.push({ z: WALL, hole: door(f, mid, WALL, rgb('#5e2a27')) });
    wallsOf(f, h, tone, K.brick, { x0, x1, deep: 7.6, base: dim(tone, .82), baseKind: K.brick }); f.box(x0 - .04, x1 + .04, 1.99, 2.20, WALL - .02, WALL + .03, dim(tone, 1.06), K.upright, 1, 'fltb'); f.box(x0 - .035, x0, 1.99, 2.20, WALL - 7.6, WALL, dim(tone, 1.06), K.upright, 1, 'ltb'); yield;
    f.box(x0 - .06, x1 + .06, EAVE - .36, EAVE - .02, WALL - .02, WALL + .06, WHITE, 0, .8, 'flb'); f.box(x0 - .1, x1 + .1, EAVE - .17, EAVE - .06, WALL, WALL + .18, WHITE, 0, .72, 'flb'); for (let x = x0; x < x1; x += .19) f.box(x, x + .095, EAVE - .22, EAVE - .12, WALL + .06, WALL + .13, WHITE, 0, .85, 'flb');
    for (const w of h.windows) { casing(f, w, w.side ? null : black); if (!w.side && w.y < 1) f.box(w.x - .52, w.x + .52, w.y + H + .105, w.y + H + .32, WALL, WALL + .008, dim(tone, 1.06), K.upright, 1, 'flt'); } yield;
    const main = sideRoof(f, { x0, x1, deep: 7.6, rise: .64, tone: roof, wall: tone, kind: K.brick, vent: false, over: .34, rake: .14 }); gutter(f, x0 - .14, x1 + .14, EAVE - .13, WALL + .34, [[x0 + .14, WALL + .06], [x1 - .14, WALL + .06]]);
    // the chimney at the left end
    const cz = main.mid, cx = x0 - .5, top = main.ridge + 1.05; f.box(cx, x0, GROUND, 2.6, cz - .85, cz + .85, tone, K.brick, .95, 'flt'); f.quad([[cx, 2.6, cz + .85], [x0, 2.6, cz + .85], [x0, 3.3, cz + .52], [cx, 3.3, cz + .52]], tone, K.brick); f.box(cx, x0 + .4, 2.6, top, cz - .52, cz + .52, tone, K.brick, .97, 'fl'); f.box(cx - .05, x0 + .45, top - .28, top - .16, cz - .57, cz + .57, dim(tone, 1.05), K.brick, 1, 'fltb'); f.box(cx - .07, x0 + .47, top, top + .09, cz - .59, cz + .59, STONE, 0, 1, 'fltb'); for (const d of [-.24, .24]) f.post(cx + .45, cz + d, top + .09, top + .42, .12, .10, rgb('#a4573d'), 0, 8); yield;
    // the portico
    const a = mid - 1.18, b = mid + 1.18, zf = WALL + 1.45, y = 1.74; f.box(a - .08, b + .08, FLOOR - .10, FLOOR, WALL, zf + .06, STONE, 0, .98, 'flrt'); f.box(a - .04, b + .04, GROUND, FLOOR - .10, WALL, zf, dim(tone, .9), K.brick, .9, 'flr'); steps(f, mid - .95, mid + .95, zf + .06, 2, dim(tone, .95), K.brick);
    for (const x of [a + .14, b - .14]) { column(f, x, zf - .14, FLOOR, y, .125); f.box(x - .11, x + .11, FLOOR, y, WALL, WALL + .05, WHITE, 0, .9, 'flr'); } f.box(a - .02, b + .02, y, y + .28, WALL, zf + .02, WHITE, 0, .97, 'flrb'); f.box(a - .1, b + .1, y + .28, y + .35, WALL, zf + .10, WHITE, 0, 1, 'flrtb');
    frontRoof(f, { x0: a, x1: b, z: zf - .04, back: WALL, y: y + .34, rise: .50, over: .13, tone: roof, wall: WHITE, kind: K.plain, rake: .11 }); lamp(f, mid, y - .52, WALL + .72); f.box(mid - .008, mid + .008, y - .24, y, WALL + .79, WALL + .81, DARK); h.lamps.push([mid, y - .4, WALL + .8]); yield;
    yard(f, g, { walk: { line: [[mid, zf + .5], [mid, 4.2], [mid - .1, 8], [mid - .2, 15]], w: .72, tone: rgb('#a5644f') }, beds: [{ line: [[-2.3, .3], [-1.0, 1.0], [2.9, 1.0]], w: .66 }, { line: [[5.65, 1.0], [9.5, 1.0], [10.7, .4]], w: .66 }] });
    for (const x of [-.95, .0, .95, 1.9, 6.65, 7.6, 8.55, 9.45]) mound(g, f, x, .86, .46, .60, .42, 42, '#49603e', { size: .30 }); for (const x of [2.72, 5.84]) { mound(g, f, x, 1.1, .33, 1.35, .33, 62, '#41573a', { size: .28 }); } yield;
    tree(g, f, -4.4, 2.2, 3.7, 1.35, '#5e764d', { size: .50, n: 220, leaf: 2, dark: .55 }); tree(g, f, 12.6, .4, 8.6, 2.7, '#617645', { n: 380, size: .95 }); yield;
    far(g, f, [[-9.5, -9, 10, 3.5, '#5a6d49', .22], [-4.6, -14, 12, 4.2, '#576a4c', .32], [15.8, -10, 10.5, 3.9, '#556a45', .24], [21, -14, 11, 4.4, '#596b4d', .34], [-16, -14, 11, 4.4, '#596b4d', .34]]); tufts(g, [[-2.7, .9, -1.2, 1.7, 9], [-1.2, 1.7, 3.2, 1.7, 26], [5.4, 1.7, 9.6, 1.7, 26]]);
    return { x0: x0 - .5, x1: x1 + .2, y1: main.ridge + .1, z1: zf + .6, top: [[cx, top + .45, cz]] };
  } },
  // white siding: a farmhouse with dormers, green shutters, a long porch under a metal roof and a red door
  white: { *make(f, g, h) {
    const tone = rgb('#e3e3de'), roof = rgb('#5f6a62'), green = rgb('#2d3b33'), x0 = -1.85, x1 = 8.15, metal = rgb('#5b6266');
    h.windows.push({ x: 0, y: 0 }, { x: 2.95, y: 0, bare: 1 }, { x: 7.0, y: 0, bare: 1 }, { x: 0, y: UP }, { x: 2.35, y: UP }, { x: 4.7, y: UP }, { x: 7.0, y: UP }, { x: -2.0, y: 0, side: 1, at: x0 }, { x: -5.2, y: 0, side: 1, at: x0 }, { x: -2.0, y: UP, side: 1, at: x0 }, { x: -5.2, y: UP, side: 1, at: x0 });
    h.doors.push({ z: WALL, hole: door(f, 4.95, WALL, rgb('#84403a')) }); lamp(f, 4.0, FLOOR + 1.7, WALL); h.lamps.push([4.0, FLOOR + 1.83, WALL + .15]);
    wallsOf(f, h, tone, K.siding, { x0, x1, deep: 7.2, base: rgb('#8f5a49'), baseKind: K.brick }); corner(f, x0, WALL, FLOOR - .13, EAVE); f.box(x1 - .11, x1 + .02, FLOOR - .13, EAVE, WALL - .1, WALL + .022, WHITE, 0, 1, 'fr'); yield;
    f.box(x0 - .04, x1 + .04, EAVE - .30, EAVE - .02, WALL - .02, WALL + .035, WHITE, 0, .76, 'flb'); f.box(x0 - .035, x0, EAVE - .3, EAVE - .02, WALL - 7.2, WALL, WHITE, 0, .8, 'lb'); for (const w of h.windows) casing(f, w, w.side ? null : green); yield;
    const main = sideRoof(f, { x0, x1, deep: 7.2, rise: .72, tone: roof, wall: tone, kind: K.siding }); gutter(f, x0 - .28, x1 + .28, EAVE - .24, WALL + .42, [[x0 + .14, WALL + .025], [x1 - .14, WALL + .025]]);
    // the dormers, each with a window of its own
    for (const x of [1.2, 5.1]) { const z = WALL - 1.05, y = main.slopeAt(z) + .10, w = .62; h.windows.push({ x, y, z, bare: 1 }); f.box(x - w, x + w, y - .3, y + H + .12, z - 2.4, z, tone, K.siding, .95, 'l'); f.wall(front(z), x - w, x + w, y - .16, y + H + .12, [hole({ x, y })], tone, K.siding, { under: .1, low: .05 }); casing(f, { x, y, z }); frontRoof(f, { x0: x - w, x1: x + w, z, back: main.mid, y: y + H + .12, rise: .78, over: .16, tone: roof, wall: tone, kind: K.siding, rake: .10 }); }
    h.windows.slice(-2).forEach(w => (w.up = 1)); yield;
    // the porch: slim round posts, a railing and a metal roof
    const p0 = 1.62, p1 = 8.35, zf = WALL + 1.75, top = 1.62; f.box(p0, p1, FLOOR - .13, FLOOR, WALL, zf + .06, rgb('#9a9c9c'), 0, .95, 'flt'); f.box(p0 + .03, p1, GROUND, FLOOR - .13, WALL, zf, rgb('#8f5a49'), K.brick, .8, 'fl');
    f.box(p0, p1, top, top + .24, zf - .15, zf + .02, WHITE, 0, .97, 'flrb'); f.box(p0, p0 + .15, top, top + .24, WALL, zf, WHITE, 0, .95, 'lrb'); f.quad([[p0, top + .2, zf], [p1, top + .2, zf], [p1, top + .2, WALL], [p0, top + .2, WALL]].reverse(), rgb('#cfdfe2'), 0, null, .6);
    const e = top + .27, r = top + .80, o = .26; slope(f, [[p0 - o, e, zf + o], [p1 + o, e, zf + o], [p1 - .4, r, WALL], [p0 + .62, r, WALL]], metal, { kind: K.metal, rakes: '', run: 100 }); f.tri([[p0 - o, e, WALL], [p0 - o, e, zf + o], [p0 + .62, r, WALL]], metal, K.metal, [[0, 100], [zf + o, 100], [0, 101]], .96); gutter(f, p0 - o, p1 + o, e, zf + o);
    for (const x of [1.77, 3.75, 6.1, 8.2]) column(f, x, zf - .08, FLOOR, top, .085); for (const [m, n] of [[1.87, 3.65], [6.2, 8.1]]) rail(f, m, n, zf - .08, FLOOR); rail(f, WALL + .05, zf - .18, 1.77, FLOOR, true); steps(f, 4.05, 5.85, zf + .06, 2, dim(PATH, .95)); yield;
    yard(f, g, { walk: { line: [[4.95, zf + .55], [4.9, 3.8], [3.7, 6.2], [2.6, 9.5], [2.3, 15]], w: .60, tone: rgb('#a8a49c') }, beds: [{ line: [[-3.0, -.4], [-1.9, .95], [0, 1.05], [1.0, 1.3], [1.7, 2.35], [3.9, 2.5]], w: .62 }, { line: [[6.0, 2.45], [7.9, 2.4], [9.3, 1.5]], w: .56 }] });
    for (const [x, z, s] of [[-1.45, .82, .52], [-.40, .92, .46], [.66, .98, .46]]) mound(g, f, x, z, s * 1.08, s * 1.22, s, 52, '#7d8c5f', { leaf: 2, size: .38 }); for (const x of [1.95, 2.72, 3.48, 6.4, 7.2, 8.0]) mound(g, f, x, 2.32, .37, .46, .34, 32, '#586c3f', { size: .28 }); mound(g, f, 8.95, 1.7, .5, .8, .5, 44, '#7d8c5f', { leaf: 2, size: .38 }); yield;
    tree(g, f, -4.6, 2.6, 7.2, 2.0, '#687e48', { n: 300, size: .78, flat: 1.05 }); tree(g, f, 11.6, -.4, 7.4, 2.5, '#5a7043', { n: 330, size: .95 }); yield;
    far(g, f, [[-9.8, -10, 9.6, 3.4, '#5a6d49', .24], [-4.0, -15, 11.5, 4.0, '#576a4c', .34], [14.4, -10, 10, 3.7, '#556a45', .24], [19.5, -14, 11, 4.4, '#596b4d', .34], [-16, -14, 11, 4.4, '#596b4d', .34]]); tufts(g, [[-3.5, .4, -2.0, 1.6, 10], [-2.0, 1.6, 1.1, 1.95, 20], [1.2, 3.0, 4.1, 3.15, 18], [5.8, 3.05, 9.4, 2.2, 18]]);
    return { x0: x0 - .3, x1: x1 + .4, y1: main.ridge + .2, z1: zf + .3 };
  } },
  // tan siding: a hipped roof, stone at the foot of the walls, a garage under its own gable, a wooden door
  tan: { *make(f, g, h) {
    const tone = rgb('#c4b393'), roof = rgb('#6a5344'), wine = rgb('#4c3a34'), x0 = -1.75, x1 = 5.55, stone = rgb('#b09c80'), gz = WALL + 1.3, g0 = 5.55, g1 = 10.05;
    h.windows.push({ x: 0, y: 0 }, { x: 0, y: UP }, { x: 2.05, y: UP }, { x: 4.2, y: UP }, { x: -2.1, y: 0, side: 1, at: x0 }, { x: -5.0, y: 0, side: 1, at: x0 }, { x: -2.1, y: UP, side: 1, at: x0 }, { x: -5.0, y: UP, side: 1, at: x0 }, { x: 7.32, y: 1.98, z: gz, bare: 1 }, { x: 8.28, y: 1.98, z: gz, bare: 1 });
    h.doors.push({ z: WALL, hole: door(f, 3.12, WALL, rgb('#7d5a3c')) }); for (const x of [2.12, 4.12]) { lamp(f, x, FLOOR + 1.72, WALL); h.lamps.push([x, FLOOR + 1.85, WALL + .15]); }
    wallsOf(f, h, tone, K.siding, { x0, x1, deep: 7.2, base: stone }); corner(f, x0, WALL, FLOOR - .13, EAVE); f.box(x1 - .11, x1 + .02, FLOOR - .13, EAVE, WALL - .1, WALL + .022, WHITE, 0, 1, 'fr'); f.box(x0 - .04, x1 + .04, EAVE - .30, EAVE - .02, WALL - .02, WALL + .035, WHITE, 0, .76, 'flb'); f.box(x0 - .035, x0, EAVE - .3, EAVE - .02, WALL - 7.2, WALL, WHITE, 0, .8, 'lb');
    for (const w of h.windows) casing(f, w, w.side ? null : wine); yield;
    // the hipped roof
    const over = .45, rise = .60, y = EAVE - .19, a = x0 - over, b = x1 + over, zf = WALL + over, zb = WALL - 7.2 - over, half = (zf - zb) / 2, ridge = y + Math.min(half, (b - a) / 2 - .5) * rise, in1 = (ridge - y) / rise, zm = zf - half;
    slope(f, [[a, y, zf], [b, y, zf], [b - in1, ridge, zf - in1], [a + in1, ridge, zf - in1]], roof, { rakes: '' }); f.quad([[a, y, zb], [a, y, zf], [a + in1, ridge, zf - in1], [a + in1, ridge, zb + in1]], roof, K.shingle, [[zb, 0], [zf, 0], [zf - in1, in1 * 1.17], [zb + in1, in1 * 1.17]]); f.quad([[a, y - .09, zb], [a, y - .09, zf], [a, y, zf], [a, y, zb]], WHITE); f.quad([[a, y - .09, zb], [x0, y - .09, zb], [x0, y - .09, zf], [a, y - .09, zf]], WHITE, 0, null, .5); f.quad([[a, y - .09, WALL], [b, y - .09, WALL], [b, y - .09, zf], [a, y - .09, zf]], WHITE, 0, null, .5);
    const cap = (p, q) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(d[0], d[2]), n = [-d[2] / l * .11, 0, d[0] / l * .11], up = v => [v[0], v[1] + .035, v[2]], lo = (v, s) => [v[0] + n[0] * s, v[1] - .02, v[2] + n[2] * s]; f.quad([lo(p, 1), lo(q, 1), up(q), up(p)], dim(roof, .88), K.shingle, [[0, 0], [l, 0], [l, .11], [0, .11]]); f.quad([up(p), up(q), lo(q, -1), lo(p, -1)], dim(roof, .88), K.shingle, [[0, .11], [l, .11], [l, 0], [0, 0]]); }; cap([a, y, zf], [a + in1, ridge, zf - in1]); cap([a + in1, ridge, zf - in1], [b - in1, ridge, zf - in1]);
    gutter(f, a, b, y, zf, [[x0 + .16, WALL + .025]]); f.box(a - .10, a, y - .115, y, zb, zf, WHITE, K.metal, 1, 'lb'); yield;
    // the garage
    const top = 3.42; f.wall(front(gz), g0, g1, GROUND, top, [[6.35, GROUND, 9.25, .92], ...h.windows.slice(-2).map(hole)], tone, K.siding, { low: .01 }); f.box(g0, g0 + .01, GROUND, top, WALL - 3, gz, tone, K.siding, .9, 'l'); corner(f, g0, gz, GROUND + .8, top); f.box(g1 - .11, g1 + .02, GROUND + .8, top, gz - .1, gz + .022, WHITE, 0, 1, 'fr');
    for (const [m, n] of [[g0 - .03, 6.22], [9.38, g1 + .03]]) { f.box(m, n, GROUND, GROUND + 1.0, gz - .5, gz + .07, stone, K.stone, 1, 'flr'); f.box(m - .02, n + .02, GROUND + 1.0, GROUND + 1.07, gz - .5, gz + .11, dim(WHITE, .88), 0, 1, 'flrt'); }
    f.quad([[6.35, GROUND], [9.25, GROUND], [9.25, .92], [6.35, .92]].map(p => front(gz - .10)(...p)), WHITE, K.garage, [[0, 0], [2.9, 0], [2.9, 2.2], [0, 2.2]], .9); f.box(6.22, 6.35, GROUND, .92, gz - .1, gz + .03, WHITE, 0, .97, 'flr'); f.box(9.25, 9.38, GROUND, .92, gz - .1, gz + .03, WHITE, 0, .97, 'flr'); f.box(6.18, 9.42, .92, 1.08, gz - .1, gz + .045, WHITE, 0, .97, 'flrb');
    const roofG = frontRoof(f, { x0: g0, x1: g1, z: gz, back: WALL - 2.6, y: top, rise: .62, tone: roof, wall: dim(tone, .92), kind: K.shingle }); f.box(g0 - .02, g1 + .02, top - .16, top - .0, gz, gz + .03, WHITE, 0, .85, 'fb'); for (const x of [6.0, 9.6]) { lamp(f, x, .62, gz); h.lamps.push([x, .75, gz + .15]); } yield;
    // the entry: a gable on two brackets, and a wide step
    const e0 = 1.72, e1 = 4.52, ez = WALL + 1.05; frontRoof(f, { x0: e0 + .22, x1: e1 - .22, z: ez - .1, back: WALL, y: 1.92, rise: .62, over: .2, tone: roof, wall: WHITE, kind: K.plain, rake: .11 }); f.box(e0 + .2, e1 - .2, 1.76, 1.94, WALL, ez - .08, WHITE, 0, .96, 'flrb'); for (const x of [e0 + .34, e1 - .34]) { f.box(x - .1, x + .1, FLOOR, 1.76, ez - .34, ez - .14, WHITE); f.box(x - .22, x + .22, GROUND, FLOOR + .55, ez - .46, ez - .02, stone, K.stone, 1, 'flr'); f.box(x - .25, x + .25, FLOOR + .55, FLOOR + .61, ez - .49, ez + .01, dim(WHITE, .88)); }
    f.box(e0, e1, GROUND, FLOOR, WALL, ez, dim(STONE, .95), K.path, .95, 'flrt'); steps(f, 2.3, 3.95, ez, 2, dim(PATH, .95)); yield;
    yard(f, g, { walk: { line: [[3.12, ez + .5], [3.1, 2.7], [3.9, 3.9], [5.6, 4.6]], w: .56 }, beds: [{ line: [[-2.9, -.4], [-1.8, .9], [0, 1.0], [1.9, 1.25]], w: .64 }] }); f.quad([[6.0, GROUND + .016, 40], [9.6, GROUND + .016, 40], [9.5, GROUND + .016, gz - .1], [6.1, GROUND + .016, gz - .1]], rgb('#aeaaa2'), K.path, [[200, 40], [203.6, 40], [203.5, 1], [200.1, 1]]);
    for (const [x, z, s] of [[-1.35, .82, .50], [-.42, .92, .40], [.48, .95, .40], [1.32, 1.02, .42]]) mound(g, f, x, z, s * 1.06, s * 1.15, s, 46, '#647444', { size: .32 }); mound(g, f, 4.95, 1.0, .40, 1.05, .40, 48, '#4a5f3e', { size: .30 }); mound(g, f, 10.7, 1.5, .55, .75, .5, 46, '#7d7850', { size: .4 }); yield;
    tree(g, f, -4.3, 2.0, 5.6, 1.75, '#b8862f', { n: 280, size: .66, dark: .5 }); tree(g, f, 12.9, -.6, 8.0, 2.6, '#5f7445', { n: 330, size: .95 }); yield;
    far(g, f, [[-9.4, -10, 9.6, 3.4, '#5a6d49', .24], [-3.8, -15, 11.5, 4.0, '#666e49', .34], [15.4, -10, 10, 3.7, '#556a45', .24], [20.5, -14, 11, 4.4, '#596b4d', .34], [-16, -14, 11, 4.4, '#596b4d', .34], [6, -16, 11, 4, '#576a4c', .36]]); tufts(g, [[-3.4, .4, -1.9, 1.55, 10], [-1.9, 1.55, 2.2, 1.9, 24], [5.9, 3.2, 5.9, 10, 16], [9.7, 2.4, 9.7, 10, 20]]);
    return { x0: x0 - .5, x1: g1 + .3, y1: Math.max(ridge, roofG.ridge) + .1, z1: gz + .3 };
  } }
};
