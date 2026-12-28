// When somebody calls. The promise in js/config.js is made only while the phones are open, by the clock in Maryland and
// not the one on the phone. At any other hour the page says when they open again. Free of the page, so it can be tested on its own.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'], NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LAST = 10;      // minutes before closing from which a new request waits for the next opening
const PARTS = { morning: [0, 720], afternoon: [720, 1020], evening: [1020, 1440] };      // the times somebody can pick, in minutes of the day

const minutes = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? m[1] * 60 + +m[2] : NaN; };
const clock = at => `${Math.floor(at / 60) % 12 || 12}${at % 60 ? ':' + String(at % 60).padStart(2, '0') : ''}\u00a0${at < 720 ? 'AM' : 'PM'}`;

// the hours of one calendar day, or null when nobody answers that day
function open(hours, day) {
  if ((Array.isArray(hours.closed) ? hours.closed : []).includes(day.toISOString().slice(0, 10))) return null;
  const [from, to] = (Array.isArray(hours[DAYS[day.getUTCDay()]]) ? hours[DAYS[day.getUTCDay()]] : []).map(minutes);
  return to > from ? { from, to, name: NAMES[day.getUTCDay()] } : null;
}

// promise: while the phones are open. later: has {when} in it. picked: has {time} in it, for somebody who chose one.
// Somebody who picks the part of the day it already is keeps the promise: "Morning" at ten in the morning means now.
export function whenWeCall({ promise, later, picked, hours, time, now = new Date() }) {
  if (!promise) return '';
  const chosen = time ? time.toLowerCase() : '', instead = chosen && picked ? picked.replace('{time}', chosen) : '';
  if (!hours || typeof hours !== 'object') return chosen ? instead : promise;
  let part; try { part = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now).map(p => [p.type, +p.value])); } catch { return instead; }
  const at = part.hour * 60 + part.minute, day = n => new Date(Date.UTC(part.year, part.month - 1, part.day + n)), today = open(hours, day(0));
  const there = today && at >= today.from && at <= today.to - LAST, [from, to] = PARTS[chosen] || [0, 0];
  if (chosen) return there && at >= from && at < to ? promise : instead;
  if (there) return promise;
  for (let n = 0; later && n < 15; n++) {
    const next = open(hours, day(n)); if (!next || (!n && at >= next.from)) continue;
    return later.replace('{when}', `${n > 6 ? '' : n > 1 ? `on ${next.name} ` : n ? 'tomorrow ' : 'today '}${n > 6 ? 'when we open again' : `after ${clock(next.from)}`}`);
  }
  return '';
}
