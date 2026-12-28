// Rick stands beside the window and tells the company's story, only when he is asked to. Nothing of his film
// is loaded before that.
// The film is an ordinary video, twice as tall as the picture: his picture above, and below it his outline in
// black and white. Here the two are put back together on a see-through canvas. While old photographs and
// factory film are shown, the outline is the shape of a screen, so the same canvas shows those too.
import { step } from './events.js';

const VERTEX = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = 'precision mediump float;uniform sampler2D t;varying vec2 v;void main(){float y=clamp(v.y,.002,.998)*.5;vec3 c=texture2D(t,vec2(v.x,y+.5)).rgb;float a=smoothstep(.05,.95,texture2D(t,vec2(v.x,y)).g);gl_FragColor=vec4(c*a,a);}';

function painter(canvas, video) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, depth: false });
  if (gl) {
    const shader = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); return s; };
    const ready = () => {
      const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(p); gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    };
    ready(); canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', ready);
    return () => { gl.viewport(0, 0, canvas.width, canvas.height); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  }
  // no graphics chip: the same by hand, at a quarter of the points
  const ctx = canvas.getContext('2d'), side = document.createElement('canvas'), s = side.getContext('2d', { willReadFrequently: true });
  return () => {
    const w = side.width = Math.min(480, video.videoWidth), h = Math.round(w * video.videoHeight / video.videoWidth / 2); side.height = h * 2;
    s.drawImage(video, 0, 0, w, h * 2);
    const top = s.getImageData(0, 0, w, h), low = s.getImageData(0, h, w, h).data, d = top.data;
    for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.max(0, Math.min(255, (low[i + 1] - 13) * 1.12));
    side.height = h; s.putImageData(top, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.drawImage(side, 0, 0, canvas.width, canvas.height);
  };
}

const seconds = t => t.split(':').reduce((sum, n) => sum * 60 + parseFloat(n), 0);
function readCaptions(text) {
  return text.replace(/\r/g, '').split('\n\n').map(b => {
    const l = b.split('\n'), i = l.findIndex(x => x.includes('-->')); if (i < 0) return null;
    const [from, to] = l[i].split('-->').map(t => seconds(t.trim().split(' ')[0])); return { from, to, text: l.slice(i + 1).join(' ') };
  }).filter(Boolean);
}

// chapter(): the answer whose part of the story comes first. whole: the words that offer the rest, or nothing
export function createRick({ stand, talk, dock, settings, ready, chapter, whole, back, onStart, onStop, onFail }) {
  const q = s => talk.querySelector(s), line = q('.line'), hold = q('.hold'), bar = q('input'), skip = q('.skip'), row = q('.row'), after = q('.after'), home = after.firstElementChild, more = after.lastElementChild;
  const buttons = () => document.querySelectorAll('[data-rick]');
  let video = null, paint = null, on = false, shown = false, captions = [], tick = 0, part = null, told = false;
  q('.who').textContent = settings.label; document.querySelectorAll('.cards [data-rick] span').forEach(s => { s.textContent = settings.buttonText; });
  home.textContent = back; more.firstElementChild.textContent = whole;

  // the part of the film that is being told: [from, to] in seconds, or nothing for all of it
  function choose() {
    const id = chapter(), c = Object.prototype.hasOwnProperty.call(settings.chapters, id) ? settings.chapters[id] : null;
    const [from, to] = Array.isArray(c) ? c.map(t => seconds(String(t))) : [];
    return whole && from >= 0 && to > from ? [from, to] : null;
  }
  const from = () => (part ? part[0] : 0), to = () => (part ? part[1] : video.duration || 0);

  function make() {
    if (video) return;
    video = document.createElement('video'); video.playsInline = true; video.preload = 'auto'; video.setAttribute('playsinline', ''); video.src = settings.clip;
    const canvas = document.createElement('canvas'); stand.append(video, canvas);
    video.addEventListener('playing', () => { if (on) { paint = paint || painter(canvas, video); draw(); } });
    video.addEventListener('ended', () => stop('rick_finished'));
    video.addEventListener('timeupdate', turn); video.addEventListener('seeked', () => { if (on) draw(); });
    video.addEventListener('loadedmetadata', () => { if (on && video.currentTime < from()) video.currentTime = from(); });      // not every phone takes a starting point before this
    video.addEventListener('error', () => fail());
    for (const e of ['play', 'pause']) video.addEventListener(e, paintButtons);
    // a hidden page falls silent, and stays paused when the customer comes back
    document.addEventListener('visibilitychange', () => { if (document.hidden && on) video.pause(); });
    if (settings.captions) fetch(settings.captions).then(r => r.ok ? r.text() : '').then(t => { captions = readCaptions(t); write(); }).catch(() => {});
  }
  const fail = () => { if (on) stop(); onFail(); };

  function draw() {
    if (!on || !paint) return;
    cancelAnimationFrame(tick);
    if (video.readyState > 1 && !video.seeking && video.currentTime > from() - .3) {
      const c = stand.lastElementChild, w = Math.round(Math.min(stand.clientWidth * Math.min(3, devicePixelRatio || 1), video.videoWidth)), h = Math.round(w * video.videoHeight / video.videoWidth / 2);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      try { paint(); } catch { fail(); return; }
      if (!shown) { shown = true; stand.classList.add('in'); buttons().forEach(b => b.classList.remove('busy')); }
    }
    write(); turn();
    if (!video.paused) tick = requestAnimationFrame(draw);
  }
  function write() {
    if (!on) return;
    const now = captions.find(c => video.currentTime >= c.from && video.currentTime < c.to), text = shown && !told ? (now ? now.text : '') : told ? '' : 'Loading…';
    const long = to() - from(), t = Math.max(0, Math.min(long || 0, video.currentTime - from()));
    if (line.textContent !== text) line.textContent = text;
    if (video.duration) { bar.max = Math.floor(long); if (document.activeElement !== bar) bar.value = Math.round(t); bar.style.setProperty('--at', t / long * 100 + '%'); }
    const say = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; if (bar.getAttribute('aria-valuetext') !== say) bar.setAttribute('aria-valuetext', say);
  }
  // the end of a chapter: the music under the film goes on, so his voice and the picture fade. Back to the gift first, and the rest for whoever wants it
  function turn() {
    if (!on || !part || told) return;
    const left = part[1] - video.currentTime;
    try { video.volume = Math.max(0, Math.min(1, left / .4, (video.currentTime - part[0]) / .4 + .05)); } catch { /* a phone that keeps its volume to itself */ }
    if (left > 0) return;
    told = true; video.pause(); step('rick_finished'); stand.classList.remove('in'); line.textContent = '';
    talk.style.minHeight = talk.offsetHeight + 'px';      // the panel keeps its size
    ended(true); home.focus({ preventScroll: true });
  }
  function ended(yes) { row.hidden = yes; after.hidden = !yes; dock.classList.toggle('told', yes); if (!yes) talk.style.minHeight = ''; }
  function paintButtons() {
    document.querySelectorAll('.cards [data-rick]').forEach(b => b.setAttribute('aria-pressed', on));
    hold.dataset.on = !!video && !video.paused; hold.setAttribute('aria-label', video && !video.paused ? 'Pause' : 'Play');
  }

  // The page's small sounds follow an iPhone's silent switch. He was asked to speak, so he is heard with the switch on too
  const voice = yes => { try { if (navigator.audioSession) navigator.audioSession.type = yes ? 'playback' : 'ambient'; } catch { /* not every phone has it */ } };

  function start(all) {          // straight from the tap: phones only allow sound then
    if (on && !told) return;
    make(); on = true; shown = told = false; part = all ? null : choose(); ended(false); stand.hidden = false; stand.classList.remove('in'); dock.classList.add('talking');
    buttons().forEach(b => b.classList.add('busy'));
    try { video.currentTime = from(); video.volume = 1; } catch { /* nothing loaded yet: it goes there as soon as it can */ }
    bar.value = 0; video.muted = false; voice(true);
    play(); paintButtons(); write(); step(all ? 'rick_whole' : 'rick_played'); onStart();
  }
  function play() {
    const p = video.play();
    if (p) p.catch(e => {
      if (!on || e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError' && !video.muted) { video.muted = true; play(); addEventListener('click', () => { video.muted = false; }, { once: true, capture: true }); } else if (e.name !== 'NotAllowedError') fail();      // sound refused: with captions, and with sound from the next tap on
    });
  }
  let leaving = 0;
  function stop(how) {
    if (!on) return;
    on = false; cancelAnimationFrame(tick); video.pause(); voice(false); if (how && !told) step(how);
    stand.classList.remove('in'); dock.classList.remove('talking'); ended(false); line.textContent = '';
    clearTimeout(leaving); leaving = setTimeout(() => { if (!on) stand.hidden = true; }, 350);
    buttons().forEach(b => b.classList.remove('busy'));
    paintButtons(); onStop(told ? '' : how);
  }

  hold.addEventListener('click', () => { if (video.paused) play(); else video.pause(); });
  skip.addEventListener('click', () => stop('rick_skipped'));
  more.addEventListener('click', () => start(true)); home.addEventListener('click', () => stop());
  bar.addEventListener('input', () => { if (video && video.duration) { video.currentTime = Math.min(from() + +bar.value, to() - .1); write(); } });
  const api = {
    toggle() { if (on) stop('rick_skipped'); else if (ready()) start(); }, stop,
    get on() { return on; }
  };
  return api;
}
