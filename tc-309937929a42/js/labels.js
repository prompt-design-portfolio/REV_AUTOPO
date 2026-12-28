// The words that arrive with each glass layer and the seal. The stage says where the part is.
// The words stand in one column beside the parts, each with a fine line to its own part,
// and never cover each other or leave the screen.
const NS = 'http://www.w3.org/2000/svg', STEP = 34;

export function createLabels(root, freeSpace) {
  const svg = document.createElementNS(NS, 'svg'); root.append(svg);
  const all = new Map();
  let queued = false, side = 0;
  const draw = (tag, name, more = {}) => { const el = document.createElementNS(NS, tag); el.setAttribute('class', name); for (const k in more) el.setAttribute(k, more[k]); svg.append(el); return el; };

  function take({ id, text, x, y, show }) {
    let f = all.get(id);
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
    if (under) for (const f of row) if (f.to < tag.bottom + 16) for (const el of f.parts) el.classList.remove('on');
    for (const f of row) {
      f.flag.style.transform = `translate(${side > 0 ? edge : edge - f.w}px,${f.to - 14}px)`;
      for (const l of [f.under, f.line]) { l.setAttribute('x1', f.x); l.setAttribute('y1', f.y); l.setAttribute('x2', edge); l.setAttribute('y2', f.to); }
      f.dot.setAttribute('cx', f.x); f.dot.setAttribute('cy', f.y);
    }
  }
  function clear() { for (const f of all.values()) f.show = false; place(); }
  return { take, clear };
}
