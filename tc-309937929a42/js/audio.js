// Sound for the gift page. One small file holds every sound; this plays pieces of it.
//
//   audio.load()                   fetch the file ahead of time. Makes no sound, never fails.
//   audio.unlock()                 call inside the first tap. Phones allow no sound before one.
//   audio.play(cue, options)       options: rate (1), gain (1), delay (seconds, 0)
//   audio.stop(seconds)            fade out everything now playing, for a skipped film
//   audio.hit(cue)                 seconds from the start of a cue to the moment that meets
//                                  the picture (the click in "turn", the top of "swell")
//
// Nothing here throws. If a file is missing the page is simply quiet.

const FOLDER = new URL('../audio/', import.meta.url);

// How far a repeat may drift in speed, so the same sound never lands twice exactly alike.
// Tuned sounds are left out: they have to stay in tune with each other.
const DRIFT = {
  tap: 0.04, knock: 0.035, pat: 0.05, crouch: 0.03, pop: 0.02, whoosh: 0.04, rustle: 0.04,
  slide: 0.03, seat: 0.03, unlatch: 0.03, tilt: 0.03, lock_open: 0.03, lock_snap: 0.02,
  seal: 0.04, keyfly: 0.02, turn: 0.015
};

let ctx = null;
let master = null;
let buffer = null;
let table = null;
let takes = {};          // cue -> the names of its takes
let shift = 0;           // where this browser's decoder puts the first sound, seconds late
let files = null;
let decoding = null;
let asked = false;       // the first tap has happened
let opened = 0;          // when the sound system was started
let waiting = [];        // sounds asked for in the moment before the file is ready
const playing = new Set();
const played = {};       // cue -> how many times, and which take was last

function get(name, how) {
  return fetch(new URL(name, FOLDER), { priority: 'low' })
    .then((r) => (r.ok ? r[how]() : null))
    .catch(() => { files = null; return null; });        // a dropped connection: try again at the next tap
}

function load() {
  files ??= Promise.all([get('sprite.json', 'json'), get('sprite.m4a', 'arrayBuffer')])
    .then(([cues, bytes]) => {
      if (!cues || !bytes) return null;
      table = cues;
      takes = {};
      for (const name of Object.keys(cues)) (takes[name.replace(/_\d+$/, '')] ??= []).push(name);
      return bytes;
    })
    .catch(() => null);
  return files.then((bytes) => Boolean(bytes || buffer));
}

function open() {
  if (!ctx) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      // Play alongside the customer's own music, and respect the silent switch.
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    } catch { /* not every phone has it */ }
    try {
      ctx = new Context({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      opened = performance.now();
      ctx.onstatechange = () => { if (ctx.state !== 'running') setTimeout(wake, 300); };
      // Older iPhones only wake up once something, even silence, has been played in the tap.
      const hush = ctx.createBufferSource();
      hush.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      hush.connect(master);
      hush.start();
    } catch {
      ctx = null;
      return;
    }
  }
  wake();
  decode();
}

function wake() {
  if (!ctx || ctx.state === 'running' || ctx.state === 'closed' || document.hidden) return;
  try { ctx.resume()?.catch?.(() => {}); } catch { /* the next tap tries again */ }
}

function decode() {
  decoding ??= load().then(() => files).then((bytes) => bytes && new Promise((done) => {
    // Older Safari answers through the callbacks only, so both ways are covered.
    const answer = ctx.decodeAudioData(bytes, done, () => done(null));
    answer?.then?.(done, () => done(null));
  })).then((sound) => {
    if (sound) {
      shift = lateness(sound);
      buffer = sound;
    } else {
      decoding = null;
    }
    const late = waiting;
    waiting = [];
    if (sound) late.forEach((w) => start(w.cue, w.options, w.at));
  }).catch(() => { decoding = null; waiting = []; });
}

// Browsers differ by up to 50 ms in how much silence they leave at the front of a decoded
// file. The first sound has a sharp start at a known place, so measure from that.
function lateness(sound) {
  const first = Object.values(table)[0];
  const data = sound.getChannelData(0);
  const end = Math.min(data.length, Math.round((first.start + 0.075) * sound.sampleRate));
  let peak = 0;
  for (let i = 0; i < end; i++) peak = Math.max(peak, Math.abs(data[i]));
  if (peak < 0.01) return 0;
  let i = 0;
  while (Math.abs(data[i]) < peak * 0.1) i++;
  const found = i / sound.sampleRate - first.start - 0.0004;   // the sound's own rise
  return Math.abs(found) > 0.002 && Math.abs(found) < 0.075 ? found : 0;
}

// A part that is being moved is heard for as long as it moves, and louder and brighter the faster it goes. Made here, out of noise.
//   the middle of the sound (Hz), how much it rises with speed, how narrow, how loud
const RUB = { open: [620, 900, .8, .085], seal: [620, 900, .8, .085], tilt: [420, 500, .9, .060], glass: [2300, 1500, 1.6, .030], lock: [1500, 900, 2.2, .040] };
let rubbing = null;
function rub({ part, speed }) {
  const how = RUB[part]; if (!how || ctx.state !== 'running') return;
  if (!rubbing) {
    const noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 1.7), ctx.sampleRate), data = noise.getChannelData(0); let slow = 0;
    for (let i = 0; i < data.length; i++) { slow += (Math.random() * 2 - 1 - slow) * .35; data[i] = slow * (.75 + .25 * Math.sin(i / ctx.sampleRate * Math.PI * 2 * 20 / 1.7)); }      // a slight grain, as of a brush in a track
    const source = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), volume = ctx.createGain();
    source.buffer = noise; source.loop = true; tone.type = 'bandpass'; volume.gain.value = 0; source.connect(tone).connect(volume).connect(master); source.start(); rubbing = { tone, volume };
  }
  const now = ctx.currentTime, much = Math.min(1, speed / 2.2), { tone, volume } = rubbing;
  tone.Q.value = how[2]; tone.frequency.setTargetAtTime(how[0] + how[1] * much, now, .03);
  volume.gain.cancelScheduledValues(now); volume.gain.setTargetAtTime(how[3] * Math.pow(much, .7) * 3.2, now, .022); volume.gain.setTargetAtTime(0, now + .07, .045);      // and still as soon as the hand is
}

function play(cue, { rate = 1, gain = 1, delay = 0, ...more } = {}) {
  if (!ctx || document.hidden || !ready()) return;
  if (cue === 'rub') { try { rub(more); } catch { /* the page is simply quieter */ } return; }
  const at = ctx.currentTime + Math.max(0, delay);
  if (buffer) start(cue, { rate, gain }, at);
  else if (waiting.length < 40) waiting.push({ cue, options: { rate, gain }, at });
}

// While a call or another app holds the sound, its clock stands still. Anything started then
// would pile up and go off all at once later, so it is let go instead.
function ready() {
  if (ctx.state === 'running') return true;
  wake();
  return ctx.currentTime === 0 && performance.now() - opened < 1500;
}

function start(cue, { rate, gain }, at) {
  const names = takes[cue];
  if (!names) return;
  const seen = (played[cue] ??= { times: 0, last: -1 });
  let pick = 0;
  if (names.length > 1 && seen.times) {
    pick = Math.floor(Math.random() * (names.length - 1));
    if (pick >= seen.last) pick++;                       // never the same take twice running
  }
  const drift = seen.times ? 1 + (Math.random() * 2 - 1) * (DRIFT[cue] || 0) : 1;

  const { start: from, duration, gain: level } = table[names[pick]];
  const now = ctx.currentTime;
  let when = at;
  let skip = 0;
  if (at < now) {                                        // asked for before the file was ready
    const behind = now - at;
    when = now;
    if (behind > 0.12) {                                 // a knock is over; a long sound joins in
      if (duration - behind < 0.35) return;
      skip = behind;
    }
  }
  seen.times++;
  seen.last = pick;

  try {
    const speed = Math.min(4, Math.max(0.25, rate * drift));
    const loud = Math.max(0, gain) * level;
    const length = duration - skip;
    const ends = when + length / speed;
    const source = ctx.createBufferSource();
    const volume = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    volume.gain.setValueAtTime(skip ? 0 : loud, when);
    if (skip) volume.gain.linearRampToValueAtTime(loud, when + 0.05);
    volume.gain.setValueAtTime(loud, Math.max(when + 0.05, ends - 0.006));
    volume.gain.linearRampToValueAtTime(0, ends);
    source.connect(volume).connect(master);
    const voice = { source, volume };
    playing.add(voice);
    source.onended = () => {
      playing.delete(voice);
      volume.disconnect();
    };
    source.start(when, Math.max(0, from + shift + skip), length);
  } catch { /* a sound that cannot play is skipped */ }
}

function stop(seconds = 0.08) {
  waiting = [];
  if (!ctx) return;
  const now = ctx.currentTime;
  if (rubbing) { rubbing.volume.gain.cancelScheduledValues(now); rubbing.volume.gain.setTargetAtTime(0, now, .03); }
  for (const { source, volume } of playing) {
    try {
      const level = volume.gain.value;
      volume.gain.cancelScheduledValues(now);
      volume.gain.setValueAtTime(level, now);
      volume.gain.linearRampToValueAtTime(0, now + seconds);
      source.stop(now + seconds + 0.01);
    } catch { /* already over */ }
  }
}

function unlock() {
  asked = true;
  load();
  open();
}

// Phone calls, alarms and other apps can take the sound away, and iPhones do not always
// give it back. Rest while the page is hidden, then wake on return or on the next touch.
let returning = 0;
function comeBack() {
  if (!ctx) return;
  clearTimeout(returning);
  if (document.hidden) {
    try { ctx.suspend()?.catch?.(() => {}); } catch { /* it stops by itself */ }
    return;
  }
  wake();
  // Now and then an iPhone says the sound is running when its clock has stopped.
  const was = ctx.currentTime;
  returning = setTimeout(() => {
    if (document.hidden || ctx.state !== 'running' || ctx.currentTime !== was) return;
    try { ctx.suspend().then(wake, () => {}); } catch { /* the next tap tries again */ }
  }, 400);
}
document.addEventListener('visibilitychange', comeBack);
window.addEventListener('pageshow', (e) => { if (e.persisted) comeBack(); });
for (const touch of ['pointerup', 'touchend', 'keydown']) {
  window.addEventListener(touch, () => { if (asked) open(); }, { capture: true, passive: true });
}

export const audio = {
  load, unlock, play, stop,
  hit: (cue) => table?.[cue]?.hit || 0
};
export default audio;
