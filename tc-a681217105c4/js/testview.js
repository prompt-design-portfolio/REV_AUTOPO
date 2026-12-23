// Shown only with ?view=test on the link: frame rate, quality level and loading times, for a screenshot from a phone.
export function start(show) {
  const box = document.createElement('pre'), at = {};
  Object.assign(box.style, { position: 'fixed', left: '8px', top: '50%', zIndex: 99, margin: 0, padding: '8px', font: '13px/1.4 monospace', color: '#fff', background: 'rgba(0,0,0,.7)', borderRadius: '8px', pointerEvents: 'none' });
  document.body.append(box);
  for (const n of ['boxReady', 'loaded', 'no3d']) show.on(n, d => { at[n] = Math.round(performance.now()) + ' ms' + (d.reason ? ' ' + d.reason : ''); });
  setInterval(() => {
    let s = {}; try { s = show.live ? show.live.stats() : { level: 'pictures' }; } catch { /* not ready */ }
    const paint = performance.getEntriesByName('first-contentful-paint')[0];
    box.textContent = [`fps ${s.fps ? Math.round(s.fps) : '-'}  level ${s.level || '-'}`, `draws ${s.drawCalls ?? '-'}  tris ${s.triangles ?? '-'}`, `first view ${paint ? Math.round(paint.startTime) + ' ms' : '-'}`, ...Object.entries(at).map(([k, v]) => `${k} ${v}`), `${innerWidth}x${innerHeight} @${devicePixelRatio}`].join('\n');
  }, 500);
}
