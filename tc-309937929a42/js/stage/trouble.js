// The trouble the visitor named, on the window and in the room around it: cold air, noise, dirt or fog, and what is better once
// it is put right. Everything follows how far the part in the hand has come, so a finger drives it and nothing runs ahead.
import { Mesh, Group, PlaneGeometry, CylinderGeometry, BufferGeometry, Float32BufferAttribute, ShaderMaterial, MeshStandardMaterial, Color, DoubleSide } from '../../vendor/three.js';
import { NOISE } from './house.js';
import { clamp, lerp, part, smooth } from './motion.js';

// THE WAY OF THE AIR: from under the sash over the sill, down the front of the frame and out over the floor. across is -1 to 1,
// s how far along (0 to 1), high where in the opening it came through (0 at the sill, 1 at the sash), gap how far the sash is up (0 to 1)
const SILL = .118, OPEN = .20;
export function flow(across, s, high, gap) {
  const t = Math.max(0, (s - .16) / .84), fall = 1 - Math.exp(-t * 5.2), y0 = SILL + high * gap * OPEN;
  return [across * .34 * (1 + t * .55), lerp(y0, .016 + high * .05 * gap, fall), lerp(-.10, .84, s * (.62 + .38 * s))];
}
const FLOW = /* glsl */`
  uniform float uGap; uniform float uPhase;
  vec3 flow(float across, float s, float high){ float t = max(0.0, (s - .16) / .84), fall = 1.0 - exp(-t * 5.2);
    return vec3(across * .34 * (1.0 + t * .55), mix(${SILL.toFixed(3)} + high * uGap * ${OPEN.toFixed(2)}, .016 + high * .05 * uGap, fall), mix(-.10, .84, s * (.62 + .38 * s))); }`;

const own = () => ({ uMuch: { value: 0 }, uTime: { value: 0 }, uWipe: { value: 0 } });
const paint = (uniforms, vertex, fragment, more = {}) => new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, vertexShader: vertex, fragmentShader: fragment, ...more });
const film = body => paint(own(), 'varying vec2 vUv; varying vec3 vO; void main(){ vUv = uv; vO = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  `varying vec2 vUv; varying vec3 vO; uniform float uMuch; uniform float uTime; uniform float uWipe; ${NOISE}\nvoid main(){ ${body} }`);

/* ---------- cold air ---------- */
// four sheets, one over the other, in one mesh. In them run streams that stretch, curl and thin out over the floor
function makeAir(shared) {
  const at = [], uv = [], index = [], W = 16, L = 26, SHEETS = 4;
  for (let k = 0; k < SHEETS; k++) { const from = at.length / 3; for (let j = 0; j <= L; j++) for (let i = 0; i <= W; i++) { at.push(i / W * 2 - 1, j / L, k / (SHEETS - 1)); uv.push(i / W, j / L); if (i < W && j < L) { const a = from + j * (W + 1) + i; index.push(a, a + 1, a + W + 2, a, a + W + 2, a + W + 1); } } }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index);
  return new Mesh(g, paint({ uMuch: { value: 0 }, ...shared }, `varying vec3 vAt; ${FLOW}
    void main(){ vAt = position; vec3 p = flow(position.x, position.y, position.z); float t = smoothstep(.18, .9, position.y);
      p.y += t * (.014 + .012 * sin(position.y * 13.0 - uPhase * 3.2 + position.x * 3.0 + position.z * 4.0)); p.x += t * .03 * sin(position.y * 9.0 - uPhase * 2.4 + position.z * 5.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`, `varying vec3 vAt; uniform float uMuch; uniform float uPhase; uniform float uGap; ${NOISE}
    void main(){
      float s = vAt.y, x = vAt.x, seed = vAt.z * 7.3, bend = (cloud(vec2(x * 1.7 + seed, s * 2.6 - uPhase * .55)) - .5) * (.35 + s * 1.5);
      float lane = (x + bend) * 3.1 + seed, id = floor(lane), in1 = abs(fract(lane) - .5), gust = cloud(vec2(id * 3.7 + seed, s * 2.1 - uPhase * 1.15));
      float core = smoothstep(.34, .02, in1 + (1.0 - gust) * .30), fine = smoothstep(.62, .95, cloud(vec2((x + bend) * 13.0 + seed, s * 2.6 - uPhase * 1.7)));
      float mist = clouds(vec2(x * 3.0 + bend * 2.0 + seed, s * 3.4 - uPhase * .9)), sides = smoothstep(1.0, .80, abs(x)), ends = smoothstep(0.0, .05, s) * (1.0 - smoothstep(.55, 1.0, s));
      float a = (core * .78 + fine * .38 + mist * .34) * sides * ends;
      gl_FragColor = vec4(mix(vec3(.50, .70, .93), vec3(1.0), clamp(core * 1.1 + fine * .6, 0.0, 1.0)), clamp(a, 0.0, .92) * uMuch);
    }`));
}
// snow that the wind brings along: small square cards, moved by the graphics chip alone
function makeFlakes(shared, count = 90) {
  const at = [], seed = [], index = []; let r = 7; const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) { const s = [next(), next(), next(), next()], b = i * 4; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { at.push(x, y, 0); seed.push(...s); } index.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('seed', new Float32BufferAttribute(seed, 4)); g.setIndex(index);
  return new Mesh(g, paint({ uMuch: { value: 0 }, ...shared }, `attribute vec4 seed; varying vec2 vC; varying float vA; ${FLOW}
    void main(){ float s = fract(seed.x + uPhase * (.20 + .16 * seed.y)), t = smoothstep(.1, .7, s); vec3 p = flow(seed.z * 1.9 - .95, s, seed.w);
      p += vec3(sin(uPhase * 2.3 + seed.x * 40.0) * .03, abs(sin(s * 9.0 + seed.y * 9.0)) * .055 * (1.0 - s) * (.3 + uGap) + .012, 0.0) * t; vC = position.xy; vA = smoothstep(0.0, .06, s) * (1.0 - smoothstep(.72, .98, s)) * step(seed.y, .12 + uGap);
      vec4 v = modelViewMatrix * vec4(p, 1.0); v.xy += position.xy * (.0042 + .0050 * seed.w) * (1.0 - .5 * s); gl_Position = projectionMatrix * v; }`,
    'varying vec2 vC; varying float vA; uniform float uMuch; void main(){ float r = length(vC); gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(1.0, .45, r) * vA * uMuch); }'));
}
// a light curtain on each side of the window, on one rod. uWind lifts it out of its folds and into the room
function makeCurtains(shared) {
  const wind = { value: 0 }, show = { value: 0 }, chill = { value: 0 }, group = new Group(), g = new PlaneGeometry(1, 1, 60, 20);
  const cloth = new ShaderMaterial({ uniforms: { uWind: wind, uShow: show, uChill: chill, uPhase: shared.uPhase }, transparent: true, side: DoubleSide, toneMapped: false,
    vertexShader: `varying vec3 vN; varying vec2 vT; uniform float uWind; uniform float uPhase;
      vec3 hang(float u, float t){ float w = uWind, lift = t * t, gust = .72 + .28 * sin(uPhase * 1.5 + u * 1.6), folds = sin(u * 37.7) * .017 * (.75 + .5 * t) * (1.0 - .45 * w * t);
        return vec3(mix(.435, .70, u) - w * lift * (.09 + .10 * (1.0 - u)) * gust, 1.283 - t * 1.255 + w * lift * .16 * gust, .078 + folds + w * lift * .34 * gust + w * t * .028 * sin(u * 8.0 + t * 7.5 - uPhase * 4.2)); }
      void main(){ float t = .5 - position.y, u = position.x + .5; vec3 p = hang(u, t), a = hang(u + .004, t) - p, b = hang(u, t + .004) - p;
        vT = vec2(u, t); vN = mat3(modelMatrix) * cross(a, b); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec3 vN; varying vec2 vT; uniform float uShow; uniform float uChill;
      void main(){ vec3 n = normalize(vN); if (n.z < 0.0) n = -n; float lit = .5 + .5 * dot(n, normalize(vec3(-.62, .30, .72))), hem = smoothstep(.972, .976, vT.y) * (1.0 - smoothstep(.980, .984, vT.y));
        vec3 col = mix(vec3(.80, .85, .91), vec3(1.0, .995, .985), smoothstep(.40, .92, lit)); col *= mix(vec3(1.0), vec3(.84, .92, 1.0), uChill); col *= 1.0 - .13 * hem;
        gl_FragColor = vec4(col, uShow * (.90 + .08 * (1.0 - lit))); }` });
  for (const side of [1, -1]) { const m = new Mesh(g, cloth); m.scale.x = side; m.frustumCulled = false; m.renderOrder = 7; group.add(m); }
  const metal = new MeshStandardMaterial({ color: new Color('#aeb4b8'), roughness: .3, metalness: .8, transparent: true }), rod = new Mesh(new CylinderGeometry(.0075, .0075, 1.50, 14).rotateZ(Math.PI / 2).translate(0, 1.288, .078), metal);
  rod.renderOrder = 6; group.add(rod);
  return { group, wind, show, chill, metal };
}

export function makeTrouble() {
  const shared = { uGap: { value: 1 }, uPhase: { value: 0 } }, air = makeAir(shared), flakes = makeFlakes(shared), drape = makeCurtains(shared);
  air.renderOrder = 9; flakes.renderOrder = 10; air.frustumCulled = flakes.frustumCulled = false;
  // ice that grows in from the edges of the glass. uWipe: how far it reaches, in meters
  const frost = film(`
    vec2 p = vO.xy; float edge = min(min(vUv.x, 1.0 - vUv.x) * .55, min(vUv.y, 1.0 - vUv.y) * .43), corner = length(max(vec2(.12) - vec2(min(vUv.x, 1.0 - vUv.x) * .55, min(vUv.y, 1.0 - vUv.y) * .43), 0.0));
    vec2 w = p + (vec2(cloud(p * 21.0), cloud(p * 21.0 + 9.0)) - .5) * .045; float needles = 1.0 - abs(cloud(w * vec2(300.0, 70.0)) * 2.0 - 1.0), cross1 = 1.0 - abs(cloud(vec2(w.x + w.y, w.y - w.x) * vec2(80.0, 280.0)) * 2.0 - 1.0);
    float far = uWipe * (.62 + .9 * clouds(p * 15.0)) + corner * uWipe * 3.2, ice = smoothstep(far, far * .10, edge) * step(.001, uWipe), fern = max(needles * needles, cross1 * cross1);
    gl_FragColor = vec4(mix(vec3(.82, .91, 1.0), vec3(1.0), fern), clamp(ice * (.52 + .40 * fern) * (.62 + .5 * clouds(p * 60.0)), 0.0, .96) * uMuch);`);
  // moisture between the panes: milky, so that nobody can see out, with drops that have run
  const fog = film(`
    vec2 p = vO.xy; float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float mist = .80 + .42 * clouds(p * 9.0 + vec2(0.0, uTime * .02)) - .20 * vUv.y + .26 * exp(-edge * 9.0);
    vec2 q = p * vec2(130.0, 130.0), k = floor(q); float drop = step(.62, hash(k)) * smoothstep(.40, .16, length(fract(q) - .5 - (vec2(hash(k + 2.0), hash(k + 5.0)) - .5) * .4));
    float x = p.x * 44.0, col = floor(x), wide = .30 + .20 * hash(vec2(col, 6.0)), head = .55 + .45 * hash(vec2(col, 9.0)), foot = .06 + .3 * hash(vec2(col, 1.0)) - .05 * fract(uTime * .06 + hash(vec2(col, 2.0)));
    float run = step(.66, hash(vec2(col, 4.0))) * smoothstep(wide, wide * .5, abs(fract(x + .12 * sin(p.y * 30.0 + col)) - .5)) * smoothstep(.0, .22, head - vUv.y) * smoothstep(0.0, .02, vUv.y - foot);
    float bead = step(.66, hash(vec2(col, 4.0))) * smoothstep(.34, .12, length(vec2(fract(x) - .5, (vUv.y - foot) * 19.0)));
    float left = smoothstep(uWipe * 1.5 - .5, uWipe * 1.5, 1.0 - clouds(p * 7.0 + 4.0) + .15 - vUv.y * .15);      // it goes in patches
    float a = clamp(mist, 0.0, .97) * left; a = mix(a, a * .52, run); a = clamp(a + (drop * .14 + bead * .4) * left, 0.0, .97);
    gl_FragColor = vec4(mix(vec3(.76, .82, .87), vec3(.95, .975, .99), drop * .6 + bead + .4 * clouds(p * 14.0)), a * uMuch);`);
  // what the weather leaves on the outside: dust, dried drops and streaks. uWipe: how far across it has been wiped
  const dirt = film(`
    vec2 p = vO.xy; float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float dust = .30 + .44 * clouds(p * 7.0) + .46 * exp(-edge * 11.0) + .26 * (1.0 - vUv.y);
    float x = p.x * 34.0 + (cloud(p * 8.0) - .5) * 1.5, streak = smoothstep(.50, .90, cloud(vec2(x, p.y * 2.2))) * .52;
    vec2 q = p * 40.0, k = floor(q); float r = length(fract(q) - .5 - (vec2(hash(k + 2.0), hash(k + 5.0)) - .5) * .5), spot = step(.52, hash(k)) * (smoothstep(.075, .0, abs(r - .22)) * .70 + smoothstep(.22, .1, r) * .22);
    float way = vUv.x + (1.0 - vUv.y) * .16, at = uWipe * 1.32 - .08, left = smoothstep(at, at + .012, way), wet = exp(-pow((way - at) / .035, 2.0)) * step(.001, uWipe) * step(uWipe, .999);
    float a = clamp(dust + streak + spot, 0.0, .93) * left;
    gl_FragColor = vec4(mix(mix(vec3(.33, .28, .20), vec3(.62, .57, .46), clouds(p * 12.0) * .8 + spot * .5), vec3(1.0), wet), max(a, wet * .85) * uMuch);`);
  // noise: waves that push in through the gap and roll out over the floor. Dark behind, bright in front, so that they show on white and on blue
  const rings = film(`
    vec2 p = (vUv - vec2(.5, 0.0)) * vec2(1.5, 1.0); float r = length(p), at = r * 4.6 - uTime * 1.05, k = fract(at), w = .10 + .09 * r;
    float line = smoothstep(.5 - w, .5 - w * .4, k) * smoothstep(.5 + w, .5 + w * .4, k), back = smoothstep(.02, .42, k) * smoothstep(.98, .5, k) * .42, fade = smoothstep(1.0, .55, r) * smoothstep(.0, .06, r) * smoothstep(0.0, .12, vUv.x) * smoothstep(1.0, .88, vUv.x), a = clamp(line + back, 0.0, 1.0) * fade;
    gl_FragColor = vec4(mix(vec3(.86, .34, .08), vec3(1.0, .80, .36), line), a * uMuch * .95);`);
  const sheet = (w, h, mat, order) => { const m = new Mesh(new PlaneGeometry(w, h), mat); m.renderOrder = order; m.visible = false; return m; };
  const wide = new PlaneGeometry(.66, 1, 14, 56), wp = wide.attributes.position;
  for (let n = 0; n < wp.count; n++) { const t = wp.getY(n) + .5, [, y, z] = flow(0, t, .12, 1); wp.setXYZ(n, .02 + wp.getX(n) * (1 + t * .75), y + .006, z); }
  const wave = new Mesh(wide, rings); wave.renderOrder = 8; wave.frustumCulled = false;
  const group = new Group(); group.add(air, flakes, wave, drape.group);
  const low = [.55, .43], up = [.51, .40], show = (list, k) => list.forEach(m => (m.visible = k > .004));
  const t = {
    group, moving: [air, flakes, wave],
    lowFog: sheet(...low, fog, 6), upFog: sheet(...up, fog, 4), lowDirt: sheet(...low, dirt, 4), upDirt: sheet(...up, dirt, 3), lowFrost: sheet(...low, frost, 6), upFrost: sheet(...up, frost, 4),
    fogZ: 0, dirtZ: 0, gap: 0, hung: 0,
    gloom: 0, warm: 0, shake: 0,       // what the room does: darker and cooler while something is wrong, warmer afterwards. shake moves the sash
    baked: false,                      // for pictures: without what moves, which the page draws over them (weather.js)
    // v: where every part is. id: their answer. at(id) is how much of it shows, 0 to 1
    pose({ v, id, lean, active, curtains, still }) {
      const much = v.bad * (1 - v.dim), inside = 1 - clamp(v.flip * 3), is = n => (id === n ? much * inside : 0), gap = t.gap = clamp(v.lowY / OPEN), shut = 1 - v.seal;
      const cold = is('drafts'), loud = is('noise'), foggy = is('fogged'), dirty = id === 'clean' ? much : 0, blow = cold * shut * smooth(part(gap, 0, .10)), leak = cold * shut * .45 * (1 - part(gap, 0, .10));      // shut on an old seal, a little still comes in
      shared.uGap.value = Math.max(.05, gap); air.material.uniforms.uMuch.value = Math.max(blow, leak); flakes.material.uniforms.uMuch.value = blow; show([air, flakes], t.baked ? 0 : Math.max(blow, leak));
      frost.uniforms.uMuch.value = Math.min(1, cold * 3); frost.uniforms.uWipe.value = cold * (.035 + .075 * (.35 + .65 * gap)); show([t.lowFrost, t.upFrost], cold);
      // the curtain hangs still again when the sash is shut
      const hang = id === 'drafts' && curtains && inside > .5 && v.dim < .5 ? 1 : 0; t.hung = still ? hang : t.hung + (hang - t.hung) * .12; if (Math.abs(hang - t.hung) < .004) t.hung = hang;
      drape.show.value = t.hung; drape.metal.opacity = t.hung; drape.group.visible = t.hung > .01; const wind = blow * (.40 + .60 * gap); drape.wind.value = still ? wind : drape.wind.value + (wind - drape.wind.value) * .09; drape.chill.value = cold * (.3 + .7 * gap);
      fog.uniforms.uMuch.value = foggy; fog.uniforms.uWipe.value = part(v.e1, .06, .80); t.lowFog.position.z = t.fogZ + v.e3 * .36; show([t.lowFog, t.upFog], foggy);
      dirt.uniforms.uMuch.value = dirty; dirt.uniforms.uWipe.value = active === 'tilt' ? part(v.tilt / lean, .40, .97) : 0; t.lowDirt.position.z = t.dirtZ + v.e1 * .13; show([t.lowDirt, t.upDirt], dirty);
      const din = loud * (.17 + .83 * smooth(gap) * shut); rings.uniforms.uMuch.value = din; show([wave], t.baked ? 0 : din); t.shake = still || t.baked ? 0 : loud * gap * shut * .0016 * Math.sin(rings.uniforms.uTime.value * 47);
      t.gloom = cold * (.42 + .58 * gap * shut) + loud * .55 * gap * shut + foggy * .40 * (1 - part(v.e1, .1, .8)) + dirty * .40 * (1 - dirt.uniforms.uWipe.value);
      t.warm = id === 'drafts' ? (1 - v.bad) * (1 - v.dim) * inside * t.hung : 0;
    },
    // the wind has its own clock: through a narrow gap it goes faster
    time(now, dt) { fog.uniforms.uTime.value = rings.uniforms.uTime.value = now; shared.uPhase.value += dt * (1 + 1.5 * (1 - t.gap)); }
  };
  return t;
}
