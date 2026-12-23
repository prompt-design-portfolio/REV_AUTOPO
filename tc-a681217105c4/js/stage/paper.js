// Confetti and paper curls: thrown, slowed by the air, then fluttering.
import { InstancedMesh, MeshStandardMaterial, PlaneGeometry, BufferGeometry, Float32BufferAttribute, Object3D, Color, DoubleSide, DynamicDrawUsage, Vector3 } from '../../vendor/three.js';
import { clamp, smooth } from './motion.js';

const COLOURS = ['#8dc640', '#ffffff', '#0164b4', '#b9e07c', '#dfe9f5', '#8dc640', '#ffffff'];
function flake() {
  const g = new PlaneGeometry(.026, .040, 1, 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / .020; p.setZ(i, .0045 * (1 - y * y)); }
  g.computeVertexNormals(); return g;
}
function curl(turns = 2.2, r = .013, length = .11, w = .011, n = 40) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, a = k * turns * Math.PI * 2, rr = r * (.55 + .45 * Math.sin(k * Math.PI)), y = (k - .5) * length;
    for (const s of [-1, 1]) pos.push(Math.cos(a) * rr, y + s * w / 2, Math.sin(a) * rr);
    if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// the same burst every time, so every customer sees the same thing
function rand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

export class Paper {
  constructor(count, curls) {
    const mat = new MeshStandardMaterial({ roughness: .55, side: DoubleSide, envMapIntensity: 1.1 });
    this.sets = [[flake(), count], [curl(), curls]].filter(([, n]) => n > 0).map(([g, n], k) => {
      const m = new InstancedMesh(g, mat, n); m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled = false; m.visible = false;
      const r = rand(71 + k * 13), bits = [];
      for (let i = 0; i < n; i++) {
        m.setColorAt(i, new Color(COLOURS[Math.floor(r() * COLOURS.length)]));
        const a = r() * Math.PI * 2, out = .35 + r() * 1.5, up = 2.2 + r() * 2.7;
        bits.push({
          v: new Vector3(Math.cos(a) * out * 1.25, up, Math.sin(a) * out * .7 - .15), p: new Vector3((r() - .5) * .5, .45 + r() * .15, (r() - .5) * .5),
          axis: new Vector3(r() - .5, r() - .5, r() - .5).normalize(), spin: 6 + r() * 12, phase: r() * 7, drag: 1.5 + r() * 1.3, sway: .10 + r() * .22, wait: r() * .10, size: .75 + r() * .75, fade: 1.10 + r() * .4
        });
      }
      return { m, bits };
    });
    this.o = new Object3D();
  }
  addTo(scene) { this.sets.forEach(s => scene.add(s.m)); }
  hide() { this.sets.forEach(s => (s.m.visible = false)); }
  // where every piece is, h seconds after the burst; worked out directly, so it can start anywhere
  at(h) {
    const on = h > 0 && h < 1.95;
    for (const { m, bits } of this.sets) {
      m.visible = on; if (!on) continue;
      bits.forEach((b, i) => {
        const t = Math.max(0, h - b.wait), e = (1 - Math.exp(-b.drag * t)) / b.drag, g = 2.3;   // g is paper, not stone
        const flutter = smooth(t / .7) * b.sway;
        this.o.position.set(b.p.x + b.v.x * e + Math.sin(t * 5 + b.phase) * flutter * .4, b.p.y + b.v.y * e - g * (t / b.drag - e / b.drag), b.p.z + b.v.z * e + Math.cos(t * 4.1 + b.phase) * flutter * .3);
        this.o.quaternion.setFromAxisAngle(b.axis, b.phase + b.spin * (1 - Math.exp(-1.1 * t)) / 1.1 + Math.sin(t * 6 + b.phase) * .5);
        const s = b.size * smooth(t / .06) * (1 - smooth((h - b.fade) / .4)) * (this.o.position.y < .01 ? 0 : 1);
        this.o.scale.setScalar(Math.max(1e-4, s)); this.o.updateMatrix(); m.setMatrixAt(i, this.o.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
export const paperCount = level => ({ high: [230, 34], mid: [130, 18], low: [60, 8] }[level]);
