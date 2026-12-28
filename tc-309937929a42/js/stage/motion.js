// Timing and easing. Everything that moves uses these.

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const part = (t, from, to) => clamp((t - from) / (to - from));
export const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };

export const ease = {
  linear: x => x,
  in2: x => x * x,
  in3: x => x * x * x,
  out2: x => 1 - (1 - x) * (1 - x),
  out3: x => 1 - Math.pow(1 - x, 3),
  out5: x => 1 - Math.pow(1 - x, 5),
  inOut2: x => (x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  inOut3: x => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  // a heavy sash: takes a moment to get going, then glides and slows into its stop
  glide: x => { const p = 1 - Math.pow(1 - x, 1.7); return p * p * (3 - 2 * p); },
  // a hinged weight: hangs, then falls
  swing: x => { const a = x * x * (1.9 - .9 * x); return clamp(a); },
  // a lever going over centre: resists, then snaps
  snap: x => (x < .55 ? .34 * ease.out2(x / .55) : .34 + .66 * ease.in2(clamp((x - .55) / .28)))
};

// what is left of a knock after t seconds
export const ring = (t, freq, damp) => (t <= 0 ? 0 : Math.exp(-damp * t) * Math.sin(freq * t));
// a fall to the floor with one small bounce; 0 standing, 1 flat
export const fall = (x, bounce = .07) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const hit = .62;
  if (x < hit) { const k = x / hit; return k * k * (1.6 - .6 * k); }
  const k = (x - hit) / (1 - hit);
  return 1 - bounce * Math.sin(Math.PI * k) * (1 - k * .35);
};

// Named values that travel to a target. Later moves of the same value replace earlier ones.
export class Tracks {
  constructor(values) { this.v = { ...values }; this.moves = []; this.calls = []; this.t = 0; }
  to(name, target, { at = 0, dur = .4, curve = ease.inOut3 } = {}) {
    this.moves.push({ name, target, start: this.t + at, dur: Math.max(dur, 1e-4), curve, from: null });
    return this;
  }
  call(at, fn, keep = false) { this.calls.push({ at: this.t + at, fn, keep }); return this; }
  clear(names) {
    this.moves = names ? this.moves.filter(m => !names.includes(m.name)) : [];
    if (!names) this.calls = [];
  }
  drop(names) { this.clear(names); this.calls = this.calls.filter(c => c.keep); }      // these moves and the calls that go with them, but not the ones marked to keep
  set(values) { Object.assign(this.v, values); }
  get busy() { return this.moves.length > 0 || this.calls.length > 0; }
  step(dt) {
    this.t += dt;
    for (const m of this.moves) {
      if (this.t < m.start) continue;
      if (m.from === null) m.from = this.v[m.name];
      const k = clamp((this.t - m.start) / m.dur);
      this.v[m.name] = lerp(m.from, m.target, m.curve(k));
      m.done = k >= 1;
      if (m.done) this.v[m.name] = m.target;
    }
    this.moves = this.moves.filter(m => !m.done);
    const due = this.calls.filter(c => c.at <= this.t);
    if (due.length) { this.calls = this.calls.filter(c => c.at > this.t); due.sort((a, b) => a.at - b.at).forEach(c => c.fn()); }
  }
}
