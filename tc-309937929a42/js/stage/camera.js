// The camera. Each shot says where to look from and what must stay in view; the distance is worked out
// from the space the interface leaves free, so nothing is ever cut off or covered.
import { PerspectiveCamera, Vector3 } from '../../vendor/three.js';
import { clamp, lerp } from './motion.js';

const DEG = Math.PI / 180;

export class CameraRig {
  constructor() {
    this.cam = new PerspectiveCamera(27, 1, .05, 60);
    this.size = [1, 1]; this.inset = { top: 0, right: 0, bottom: 0, left: 0 }; this.insetGoal = { ...this.inset };
    this.at = { yaw: 24, pitch: 12, x: 0, y: .4, z: 0, dist: 5, lens: 1 };      // where it is
    this.from = null; this.goal = { ...this.at }; this.move = null; this.shot = null;
    this.orbit = { yaw: 0, pitch: 0, zoom: 1 }; this.orbitGoal = { yaw: 0, pitch: 0, zoom: 1 };
    this.held = false; this.idle = 99; this.kick = { x: 0, y: 0, roll: 0, push: 1 };
    this.focus = [.5, .5]; this.pushed = 0; this.swing = 0;      // how far a hand has just turned it, and how fast in degrees a second
  }
  resize(w, h) { this.size = [w, h]; this.cam.aspect = w / h; this.reframe(); }
  // the free space changes size smoothly, so the picture never jumps when a panel comes or goes
  setInsets({ top = 0, right = 0, bottom = 0, left = 0 }, now = false) { this.insetGoal = { top, right, bottom, left }; if (now) { this.inset = { ...this.insetGoal }; this.reframe(); } }
  get shifting() { const a = this.inset, b = this.insetGoal; return Math.abs(a.top - b.top) + Math.abs(a.right - b.right) + Math.abs(a.bottom - b.bottom) + Math.abs(a.left - b.left) > .5; }
  free() {
    const [w, h] = this.size, i = this.inset;
    const fw = Math.max(80, w - i.left - i.right), fh = Math.max(80, h - i.top - i.bottom);
    return { cx: i.left + fw / 2, cy: i.top + fh / 2, fw, fh };
  }
  // smallest distance, and best centre, that keeps every point of the shot inside the free space
  // A shot with a reach is taken from that far, in meters, on every screen: the lens brings it as close as the space allows
  solve(shot, lens = 1, again = 0) {
    const { fw, fh } = this.free(), [, h] = this.size;
    const yaw = shot.yaw * DEG, pitch = shot.pitch * DEG;
    const F = h / 2 / Math.tan(this.cam.fov * DEG / 2) * lens;
    const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const up = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const P = shot.points.map(p => [dot(p, right), dot(p, up), dot(p, back), p[3] || 0]);      // a fourth number: this many pixels round it have to stay free as well
    const m = shot.margin ?? .9;
    let cx = 0, cy = 0, lo = .3, hi = 80;
    const box = d => {
      let a = 1e9, b = -1e9, c = 1e9, e = -1e9;
      for (const [x, y, z, r] of P) { const k = F / Math.max(.05, d - z); const u = (x - cx) * k, v = (y - cy) * k; a = Math.min(a, u - r); b = Math.max(b, u + r); c = Math.min(c, v); e = Math.max(e, v); }
      return [a, b, c, e];
    };
    for (let n = 0; n < 26; n++) {
      const d = (lo + hi) / 2;
      for (let k = 0; k < 3; k++) { const [a, b, c, e] = box(d); cx += (a + b) / 2 * d / F; cy += (c + e) / 2 * d / F; }
      const [a, b, c, e] = box(d);
      if (b - a <= fw * m && e - c <= fh * m) hi = d; else lo = d;
    }
    if (shot.reach && again < 5) return this.solve(shot, lens * shot.reach / hi, again + 1);
    const d = hi, t = [0, 1, 2].map(i => right[i] * cx + up[i] * cy);
    return { yaw: shot.yaw, pitch: shot.pitch, x: t[0], y: t[1], z: t[2], dist: d, lens };
  }
  reframe() { if (this.shot) { this.goal = this.solve(this.shot); if (!this.move) this.at = { ...this.goal }; } }
  // go to a shot in `dur` seconds; 0 cuts
  to(shot, dur = .8, curve) {
    this.shot = shot; this.goal = this.solve(shot);
    if (!dur) { this.at = { ...this.goal }; this.move = null; return; }
    this.from = { ...this.at }; this.move = { t: 0, dur, arc: this.still ? 0 : Math.min(.07, Math.abs(this.goal.yaw - this.at.yaw) * .0022), curve: curve || (x => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)) };
  }
  release(now = false) { this.orbitGoal = { yaw: 0, pitch: 0, zoom: 1 }; if (now) this.orbit = { yaw: 0, pitch: 0, zoom: 1 }; }
  drag(dx, dy) {
    const w = this.size[0], [left, right] = this.shot && this.shot.turn || [-58, 58];      // how far around it a hand may go
    this.orbitGoal.yaw = clamp(this.orbitGoal.yaw - dx / w * 110, left, right);
    this.orbitGoal.pitch = clamp(this.orbitGoal.pitch + dy / w * 70, -16, 30);
    this.idle = 0; this.pushed -= dx / w * 110;
  }
  zoom(k) { this.orbitGoal.zoom = clamp(this.orbitGoal.zoom * k, .5, 1.25); this.idle = 0; }
  get busy() {
    const o = this.orbit, g = this.orbitGoal;
    return !!this.move || this.held || this.shifting || Math.abs(o.yaw - g.yaw) + Math.abs(o.pitch - g.pitch) > .02 || Math.abs(o.zoom - g.zoom) > .0008 || (this.idle < 3 && (g.yaw || g.pitch || g.zoom !== 1));
  }
  step(dt) {
    if (this.shifting) {
      const k = 1 - Math.exp(-dt * 7); for (const n in this.inset) this.inset[n] = lerp(this.inset[n], this.insetGoal[n], k);
      if (!this.shifting) this.inset = { ...this.insetGoal };
      this.reframe();
    }
    if (this.move) {
      this.move.t += dt; const k = this.move.curve(clamp(this.move.t / this.move.dur));
      const a = this.from, b = this.goal, by = (p, q) => Math.exp(lerp(Math.log(p), Math.log(q), k)); this.at.dist = by(a.dist, b.dist); this.at.lens = by(a.lens, b.lens);
      // on a long way back or in, the middle of the picture moves with the size of what is seen, so that what they looked at never leaves it
      const wide = o => o.dist / o.lens, far = wide(b) / wide(a), s = far > 2 || far < .5 ? (wide(this.at) - wide(a)) / (wide(b) - wide(a)) : k;
      for (const n of ['yaw', 'pitch']) this.at[n] = lerp(a[n], b[n], k); for (const n of ['x', 'y', 'z']) this.at[n] = lerp(a[n], b[n], s);
      this.at.dist *= 1 + this.move.arc * Math.sin(Math.PI * k);      // a step back on the way, as a person takes who walks round something
      if (this.move.t >= this.move.dur) { this.move = null; this.at = { ...this.goal }; }
    }
    if (this.held) { this.swing += (this.pushed / Math.max(dt, .004) - this.swing) * Math.min(1, dt * 14); this.pushed = 0; }
    else if (this.swing) {      // let go in the middle of a turn: it turns on a little
      const [left, right] = this.shot && this.shot.turn || [-58, 58]; if (this.idle < .1 && !this.still) this.orbitGoal.yaw = clamp(this.orbitGoal.yaw + clamp(this.swing * .11, -16, 16), left, right); this.swing = this.pushed = 0;
    }
    if (!this.held) { this.idle += dt; if (this.idle > 2.2) this.release(); }
    const pull = 1 - Math.exp(-dt * (this.held ? 18 : this.idle > 2.2 ? 3.2 : 9));
    for (const n in this.orbit) this.orbit[n] = lerp(this.orbit[n], this.orbitGoal[n], pull);
    this.place();
  }
  place() {
    const { yaw, pitch, x, y, z, dist } = this.at, o = this.orbit;
    const a = (yaw + o.yaw) * DEG, b = clamp(pitch + o.pitch, -12, 62) * DEG, d = dist * o.zoom * this.kick.push;
    const cam = this.cam;
    cam.position.set(x + Math.sin(a) * Math.cos(b) * d, y + Math.sin(b) * d, z + Math.cos(a) * Math.cos(b) * d);
    if (cam.position.y < .03) cam.position.y = .03;
    cam.zoom = this.at.lens; cam.up.set(0, 1, 0); cam.lookAt(x, y, z);
    if (this.kick.roll) cam.rotateZ(this.kick.roll);
    const [w, h] = this.size, f = this.free();
    cam.setViewOffset(w, h, w / 2 - f.cx - this.kick.x, h / 2 - f.cy - this.kick.y, w, h);
    cam.updateMatrixWorld();
  }
  project(v) {   // a point in the scene -> CSS pixels
    const p = new Vector3(v.x, v.y, v.z).project(this.cam), [w, h] = this.size;
    return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h, behind: p.z > 1 };
  }
}
export const corners = (x0, y0, z0, x1, y1, z1) => [[x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0], [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]];
