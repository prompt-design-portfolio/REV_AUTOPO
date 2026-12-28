// The words that arrive with each glass layer and the seal. The stage says where the part is.
// The words stand in one column beside the parts, each with a fine line to its own part,
// and never cover each other or leave the screen.
const NS = 'http://www.w3.org/2000/svg', STEP = 34;

export function createLabels(root, freeSpace) {
  const svg = document.createElementNS(NS, 'svg'); root.append(svg);
  const all = new Map();
  let queued = false, side = 0;
  const draw = (tag, name, more = {}) => { const el = document.createElementNS(NS, tag); el.setAttribute('class', name); for (const k in more) el.setAttribute(k, more[k]); svg.append(el); return el; };

  // the round handle, its track and the ring at the end, as boxes. Words never lie on them
  const hands = document.getElementsByClassName('grip');
  function busy() {
    const grip = hands[0], layer = grip && grip.parentElement; if (!layer || !layer.classList.contains('on')) return { boxes: [], held: false };
    const boxes = [grip.getBoundingClientRect(), layer.querySelector('circle').getBoundingClientRect()], at = layer.getBoundingClientRect();
    for (const p of layer.querySelector('.way').points) boxes.push({ left: at.left + p.x - 6, right: at.left + p.x + 6, top: at.top + p.y - 6, bottom: at.top + p.y + 6 });
    return { boxes, held: layer.classList.contains('held') };
  }
  function take({ id, text, x, y, show }) {
    let f = all.get(id);
    if (id === 'trouble' && busy().held) show = false;      // the hand is on it: now the window speaks for itself
    if (!f) {
      if (!show) return;
      const flag = document.createElement('span'); flag.className = 'flag'; root.append(flag);
      all.set(id, f = { flag, under: draw('line', 'under'), line: draw('line', 'line'), dot: draw('circle', 'dot', { r: 4.5 }), w: 0 });
      f.parts = [f.flag, f.under, f.line, f.dot];
    }
    if (text && f.flag.textContent !== text) { f.flag.textContent = text; f.w = 0; }
    if (Number.isFinite(x) && Number.isFinite(y) && show) { f.x = x; f.y = y; }
    f.show = !!show;
    if (!queued) { queued = true; requestAnimationFrame(place); }
  }

  function place() {
    queued = false;
    for (const f of all.values()) for (const el of f.parts) el.classList.toggle('on', !!f.show && Number.isFinite(f.x));
    const row = [...all.values()].filter(f => f.show && Number.isFinite(f.x));
    if (!row.length) { side = 0; return; }
    const free = freeSpace(), wide = Math.max(...row.map(f => (f.w = f.w || f.flag.offsetWidth)));
    const first = Math.min(...row.map(f => f.x)), last = Math.max(...row.map(f => f.x));
    // the side with more room, kept until these words are gone so they never jump across
    if (!side) side = free.right - last >= Math.min(wide + 26, first - free.left) ? 1 : -1;
    const edge = side > 0 ? Math.min(last + 20, free.right - 8 - wide) : Math.max(first - 20, free.left + 8 + wide);
    row.sort((a, b) => a.y - b.y);
    // the price tag hangs over the window: words that would go behind it stand below it
    const tag = free.tag, under = tag && (side > 0 ? edge < tag.right && edge + wide > tag.left : edge - wide < tag.right && edge > tag.left);
    let y = -1e9;
    for (const f of row) f.to = y = Math.max(f.y, y + STEP, (under ? tag.bottom + 4 : free.top) + 16);
    const over = y - (free.bottom - 16);
    if (over > 0) for (let i = row.length - 1, most = free.bottom - 16; i >= 0; i--, most -= STEP) row[i].to = Math.min(row[i].to, most);
    // no room below the tag on a small phone: better gone than half behind it. The panel says it too
    const behind = f => under && f.to < tag.bottom + 16, hide = f => { for (const el of f.parts) el.classList.remove('on'); };
    // the words about their trouble look for the nearest place that is free: up or down, then on the other side
    const f0 = all.get('trouble'), boxes = f0 && row.includes(f0) ? busy().boxes : [];
    let own = edge; for (const f of row) if (behind(f) && !(f === f0 && boxes.length)) hide(f);
    if (boxes.length) {
      const free0 = (x, to) => { const r = { left: side > 0 ? x : x - f0.w, top: to - 16, bottom: to + 16 }; r.right = r.left + f0.w; return r.left >= free.left + 4 && r.right <= free.right - 4 && r.top >= free.top && r.bottom <= free.bottom && ![...boxes, ...(tag ? [tag] : []), ...row.filter(f => f !== f0).map(f => ({ left: side > 0 ? edge : edge - f.w, right: side > 0 ? edge + f.w : edge, top: f.to - 15, bottom: f.to + 15 }))].some(b => r.left < b.right + 6 && r.right > b.left - 6 && r.top < b.bottom + 6 && r.bottom > b.top - 6); };
      const across = [edge, side > 0 ? free.right - 8 - f0.w : free.left + 8 + f0.w, side > 0 ? free.left + 8 : free.right - 8];
      let best = null, least = 1e9; for (let far = 0; far < 260; far += 8) for (const x of across) for (const to of [f0.to + far, f0.to - far]) { const cost = Math.hypot(far, (x - edge) * .8); if (cost < least && free0(x, to)) { least = cost; best = [x, to]; } }
      if (best) [own, f0.to] = best; else if (behind(f0)) hide(f0);
    }
    for (const f of row) {
      const edgeOf = f === f0 ? own : edge;
      f.flag.style.transform = `translate(${side > 0 ? edgeOf : edgeOf - f.w}px,${f.to - 14}px)`;
      for (const l of [f.under, f.line]) { l.setAttribute('x1', f.x); l.setAttribute('y1', f.y); l.setAttribute('x2', edgeOf + (f.x > edgeOf && f.x < edgeOf + f.w && side > 0 ? Math.min(f.w, f.x - edgeOf) : 0)); l.setAttribute('y2', f.to); }
      f.dot.setAttribute('cx', f.x); f.dot.setAttribute('cy', f.y);
    }
  }
  function clear() { for (const f of all.values()) f.show = false; place(); }
  // the price tag has come, or has another size: they look for their places again
  const again = () => { if (!queued && all.size) { queued = true; requestAnimationFrame(place); } };
  return { take, clear, again };
}
