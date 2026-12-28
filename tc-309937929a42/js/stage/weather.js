// Cold air, snow and noise in motion over the pictures, for phones without live 3D. The pictures stand still; this small canvas
// draws only what moves, on the same way through the gap that the live window uses (flow in trouble.js, written into set.json).
const TAU = Math.PI * 2, clamp = x => Math.max(0, Math.min(1, x));

// way: for each trouble, for the gap shut and open, for the left, the middle and the right, the points of the way over the picture (0 to 1 each)
export function createWeather({ way, calm = false }) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'); canvas.className = 'still-weather';
  let r = 11; const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const streams = Array.from({ length: 26 }, (_, i) => ({ x: i / 25 * 1.8 - .9, high: next(), at: next(), size: .34 + next() * .4, bend: next() * TAU, thick: .7 + next() * 1.1, fast: .8 + next() * .5 }));
  const flakes = Array.from({ length: 34 }, () => ({ x: next() * 1.8 - .9, high: next(), at: next(), size: 1.1 + next() * 1.5, fast: .7 + next() * .7, sway: next() * TAU }));
  let kind = '', much = 0, goal = 0, gap = 1, box = null, raf = 0, last = 0, phase = 1.7, dpr = 1, W = 0, H = 0, until = 0;

  function spot(across, s, high) {      // from the few points in set.json to any point of the way
    const along = clamp(s) * (way[kind][0][0].length - 1), j = Math.min(way[kind][0][0].length - 2, along | 0), f = along - j, a = clamp((across + 1) / 2) * 2, i = Math.min(1, a | 0), g = a - i, k = high * gap;
    const at = (h, i) => [0, 1].map(n => way[kind][h][i][j][n] * (1 - f) + way[kind][h][i][j + 1][n] * f), mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const p = mix(mix(at(0, i), at(0, i + 1), g), mix(at(1, i), at(1, i + 1), g), k); return [box.x + p[0] * box.w, box.y + p[1] * box.h];
  }
  function wind() {
    const unit = box.w / 390, open = .35 + .65 * gap; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const s of streams) {
      if (s.high > .25 + gap) continue;
      const head = (s.at + phase * .30 * s.fast) % 1.5, tail = Math.max(0, head - s.size), end = Math.min(1, head); if (end - tail < .02) continue;
      const pts = []; for (let i = 0; i <= 12; i++) { const q = tail + (end - tail) * i / 12, w = Math.sin(q * 9 - phase * 2 + s.bend) * .11 * q; pts.push(spot(s.x + w, q, s.high)); }
      const fade = clamp((1.45 - head) * 2.4), a = pts[0], b = pts[12];
      for (const [wide, light, tone] of [[9 * open, .20, '120,175,235'], [2.6, .92, '255,255,255']]) {
        const c = ctx.createLinearGradient(a[0], a[1], b[0], b[1]); c.addColorStop(0, `rgba(${tone},0)`); c.addColorStop(.55, `rgba(${tone},${light * fade})`); c.addColorStop(1, `rgba(${tone},${light * fade * .25})`);
        ctx.strokeStyle = c; ctx.lineWidth = wide * s.thick * unit; ctx.beginPath(); ctx.moveTo(...a); for (let i = 1; i < 12; i++) ctx.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); ctx.stroke();
      }
    }
    ctx.fillStyle = '#fff';
    for (const f of flakes) {
      if (f.high > .1 + gap) continue; const s = (f.at + phase * .27 * f.fast) % 1, [x, y] = spot(f.x + Math.sin(phase * 2 + f.sway) * .05, s, f.high);
      ctx.globalAlpha = much * clamp(s * 12) * clamp((1 - s) * 4); ctx.beginPath(); ctx.arc(x, y - Math.abs(Math.sin(s * 9 + f.sway)) * 12 * unit * (1 - s), f.size * unit * (1.3 - .5 * s), 0, TAU); ctx.fill();
    }
  }
  function noise() {
    const unit = box.w / 390, loud = .17 + .83 * gap; ctx.lineJoin = 'round';
    for (let n = 0; n < 5; n++) {
      const r = ((n + phase * .85) % 5) / 5, fade = clamp(r * 9) * clamp((1 - r) * 2.2) * loud; if (fade < .02) continue;
      const pts = []; for (let i = 0; i <= 22; i++) { const a = Math.PI * i / 22; pts.push(spot(Math.cos(a) * r * 1.15, .05 + Math.sin(a) * r * .88, .1)); }
      for (const [wide, tone, light] of [[13, '219,87,20', .34], [4.6, '255,196,84', .95]]) { ctx.strokeStyle = `rgba(${tone},${light * fade})`; ctx.lineWidth = wide * (.7 + r * .6) * unit; ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...p)); ctx.stroke(); }
    }
  }
  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight; dpr = Math.min(1.5, devicePixelRatio || 1); if (w !== W || h !== H || canvas.width !== Math.round(w * dpr)) { W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); if (!box || !kind || much < .01) return; ctx.globalAlpha = much; if (kind === 'drafts') wind(); else noise(); ctx.globalAlpha = 1;
  }
  function tick(now) {
    raf = 0; const dt = Math.min(.05, (now - last) / 1000); last = now; phase += dt * (kind === 'drafts' ? 1 + 1.5 * (1 - gap) : 1); much += clamp(Math.abs(goal - much) * 40) * (goal - much) * Math.min(1, dt * 7); if (Math.abs(goal - much) < .01) much = goal; draw();
    if ((much > 0 || goal > 0) && !document.hidden && now < until) go();
  }
  const go = () => { if (!raf) raf = requestAnimationFrame(tick); };
  document.addEventListener('visibilitychange', () => { last = performance.now(); if (much && !calm) go(); });

  return {
    canvas,
    // which trouble, how much of it, how far the sash is open, and where the picture is on the screen. It rests forty seconds after the last touch
    set(id, on, open, at) {
      if (way[id]) kind = id; goal = on; gap = open; box = at; last ||= performance.now(); until = performance.now() + 40000;
      if (calm) { much = goal; draw(); } else { if (!raf) last = performance.now(); go(); }
    },
    stop() { cancelAnimationFrame(raf); raf = 0; }
  };
}
