// The round handle on the window. The customer drags it, or the part itself, along a track; the part follows.
// The stage says where the track runs. The slider in the panel moves the same part without a drag.
const NEAR = 48;      // px: how close to the handle a finger may land
const NS = 'http://www.w3.org/2000/svg';

export function createHands({ scene, show, onMove, onDone, onTap }) {
  const layer = document.createElement('div'); layer.id = 'hands'; layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `<svg><polyline class="edge"/><polyline class="way"/><polyline class="gone"/><circle r="8"/></svg><div class="grip"><i><svg viewBox="0 0 24 24"><path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5"/></svg></i></div>`;
  scene.append(layer);
  const [edge, way, gone] = layer.querySelectorAll('polyline'), end = layer.querySelector('circle'), grip = layer.querySelector('.grip');
  let part = null, x = 0, done = false, stay = false, line = null, held = null;

  const between = (l, to) => { const n = l.length - 1, i = Math.min(n - 1, Math.floor(to * n)), t = to * n - i, a = l[i], b = l[i + 1]; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; };
  function nearest(l, q) {      // how far along the track is the finger
    let best = 1e9, at = 0;
    for (let i = 0; i < l.length - 1; i++) {
      const a = l[i], dx = l[i + 1].x - a.x, dy = l[i + 1].y - a.y, d2 = dx * dx + dy * dy;
      const t = d2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / d2)) : 1, d = Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y);
      if (d <= best + .01) { best = Math.min(best, d); at = (i + t) / (l.length - 1); }
    }
    return at;
  }

  function draw() {
    line = part ? show.path() : null;
    const on = !!line && (stay || !done);
    layer.classList.toggle('on', on);
    if (!on) return;
    const p = between(line, x), back = x > .96, from = between(line, back ? .9 : x), to = between(line, back ? .8 : Math.min(1, x + .08));
    const all = line.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '), a = Math.atan2(to.y - from.y, to.x - from.x);
    edge.setAttribute('points', all); way.setAttribute('points', all);
    gone.setAttribute('points', [...line.filter((q, i) => i / (line.length - 1) < x), p].map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' '));
    end.setAttribute('cx', line[line.length - 1].x); end.setAttribute('cy', line[line.length - 1].y);
    grip.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
    grip.style.setProperty('--turn', a + 'rad'); grip.style.setProperty('--hx', Math.cos(a) * 12 + 'px'); grip.style.setProperty('--hy', Math.sin(a) * 12 + 'px');
  }

  function move(to) {
    x = Math.max(0, Math.min(1, to)); if (x >= .97) x = 1;
    show.drive(x); onMove(part, x); draw();
    if (x < .9) { if (stay) done = false; return; }
    if (x === 1 && !done) { done = true; const l = line || show.path(); onDone(part, l ? between(l, 1) : show.middle); draw(); }
  }

  scene.addEventListener('pointerdown', e => {
    if (!part || held || !line || (done && !stay) || (e.button > 0)) return;
    const from = { x: e.clientX, y: e.clientY }, g = between(line, x), near = Math.hypot(g.x - from.x, g.y - from.y) < NEAR, on = near ? part : show.partAt(from.x, from.y);
    if (!on) return;                 // the room or the frame: this turns the window
    e.stopPropagation();
    held = { id: e.pointerId, from, g, line, far: 0, on };
    try { scene.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
    layer.classList.add('held', 'known'); show.grab(true);
  }, true);
  scene.addEventListener('pointermove', e => {
    if (!held || e.pointerId !== held.id) return;
    e.stopPropagation();
    const dx = e.clientX - held.from.x, dy = e.clientY - held.from.y; held.far = Math.max(held.far, Math.hypot(dx, dy));
    if (held.far > 5) move(nearest(held.line, { x: held.g.x + dx, y: held.g.y + dy }));
  }, true);
  const up = e => {
    if (!held || e.pointerId !== held.id) return;
    e.stopPropagation(); const was = held; held = null; layer.classList.remove('held'); show.grab(false);
    if (e.type === 'pointerup' && was.far <= 5) { if (was.on !== part) onTap(was.on); return; }
    if (x > .75 && x < 1) move(1);   // nearly there: it goes the rest of the way by its own weight
  };
  scene.addEventListener('pointerup', up, true); scene.addEventListener('pointercancel', up, true);
  // with a mouse, a drag must never pick up the page's own words or pictures: the browser would take the drag away
  scene.addEventListener('dragstart', e => e.preventDefault()); scene.addEventListener('selectstart', e => e.preventDefault());
  show.on('view', draw);
  const drop = () => { held = null; layer.classList.remove('held'); show.grab(false); };

  return {
    // stay: the handle remains when the part is all the way, to move it back again
    start(f, { keep = false } = {}) { part = f; x = 0; done = false; stay = keep; drop(); show.hold(f, 0); draw(); },
    set: to => { if (part) { layer.classList.add('known'); move(to); } },
    stop() { if (!part) return; part = null; drop(); show.rest(); draw(); },
    get part() { return part; }, get done() { return done; }
  };
}
