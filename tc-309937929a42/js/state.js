// What the page remembers on this phone, and what the settings add up to.
// Only progress is kept: box opened, which features were tried, which promises were earned, unlocked, request sent.
// Nothing a customer types is ever stored. Their answer on the gift tag is kept only until the tab is closed (js/message.js).

// index.html loads js/config.js. If it did not arrive, stop: the page loads itself once more. If it still
// cannot be read after that, a comma or quotation mark is missing in it, and the page runs as a preview.
const early = window.giftEarly;
if (!early.settings && (early.failed || !early.again)) throw new Error('js/config.js did not load');
const config = early.settings || {};
export const copy = early.copy || {};      // the words in js/copy.js. A mistake in that file costs those words and nothing else

const PLACE = 'tc-gift2';
export const ORDER = ['open', 'color', 'tilt', 'glass', 'lock', 'seal', 'grid'];   // the suggested order

const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* the page works without it */ } };

export const progress = { opened: false, keys: [], promises: [], unlocked: false, sent: false };
try {
  const old = JSON.parse(read(PLACE) || '{}') || {};
  progress.opened = old.opened === true;
  progress.unlocked = old.unlocked === true;
  progress.sent = old.sent === true;
  progress.keys = Array.isArray(old.keys) ? ORDER.filter(f => old.keys.includes(f)).slice(0, 3) : [];
  if (Array.isArray(old.keys)) progress.keys.sort((a, b) => old.keys.indexOf(a) - old.keys.indexOf(b));
  progress.promises = Array.isArray(old.promises) ? old.promises.filter(p => typeof p === 'string').slice(0, 3) : [];
} catch { /* unreadable: start fresh */ }
if (progress.keys.length > 2) progress.unlocked = true;

export function remember(change) { Object.assign(progress, change); write(PLACE, JSON.stringify(progress)); }
export function forget() { Object.assign(progress, { opened: false, keys: [], promises: [], unlocked: false, sent: false }); write(PLACE, null); }

// A line that is still to be confirmed counts as empty wherever it matters, and shows only in preview.
// Any mention counts, however it was typed: a missing colon must not send a draft to customers.
const DRAFT = /to be confirmed/i, MARK = /[\s"'“[(]*to be confirmed[\])]*[\s:.–—-]*/i;
const words = v => (typeof v === 'string' ? v.trim() : '');
const approved = v => (DRAFT.test(words(v)) ? '' : words(v));

// The last day of the offer. "2030-01-31" is read as that day where the customer is, not in London.
function lastDay(text) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const d = m ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(text);
  if (!text || isNaN(d) || (m && d.getMonth() !== m[2] - 1)) return null;
  d.setHours(23, 59, 59, 999);
  return d;
}

// From the printed link: ?c= is an opaque label, passed along and never looked up, ?d= is the mailing the card belongs to,
// ?v= is the version of the page to show, and ?plain=1 asks for pictures instead of live 3D.
const link = new URLSearchParams(location.search), clean = name => (link.get(name) || '').replace(/[^\w.-]/g, '').slice(0, 64);
export let code = clean('c');
export const drop = clean('d'), plain = link.get('plain') === '1';
// ?c=TEST goes all the way like any other card, and the request says that it is a test
export const isTest = () => /^test$/i.test(code);
// how they came: ch=email, id (Informed Delivery) or ref (a neighbor shared it). The printed card has none of these, only its code
const CHANNELS = ['mail', 'email', 'id', 'ref', 'direct'];
export let channel = CHANNELS.includes(clean('ch')) ? clean('ch') : code ? 'mail' : 'direct';
// a code typed in by hand, from a card that was not scanned. Printed codes are in capitals. False if there is nothing in it
export function useCode(text) {
  const typed = String(text).replace(/[^\w.-]/g, '').slice(0, 64).toUpperCase(); if (!/[A-Z0-9]/.test(typed)) return false;
  code = typed; if (channel === 'direct') channel = 'mail'; return true;
}

// a card shows the end date of its own mailing. A mailing that is not listed, or not approved yet, uses the general one
const drops = new Map(Object.entries(config.drops || {})), general = lastDay(approved(config.offerExpires));
const ends = lastDay(approved(drops.get(drop))) || general;
// without a date the offer is good for a number of days after it is claimed. That is a limit only once it is said on the page
const days = Number.isInteger(config.offerDays) && config.offerDays > 0 ? config.offerDays : 0, limit = copy.limit || {};
// the consent sentence may be left out. One that is still a draft holds the form back
const live = !!(approved(config.leadEndpoint) && (!words(config.consentText).trim() || approved(config.consentText)) && approved(config.offerTerms) && (general || (days && approved(limit.line))) && approved(config.privacyUrl));
// what may be shown: approved lines always, and in preview the ones still to be confirmed as well
export const line = v => (live ? approved(v) : words(v).replace(MARK, '').trim());
const shownEnd = lastDay(line(drops.get(drop))) || lastDay(line(config.offerExpires)), forDays = !shownEnd && !ends && days && line(limit.line) ? days : 0;

// ?v=b shows version b from js/config.js. A version that is not there, or that changes nothing, is the normal page: version a
const wanted = clean('v').toLowerCase(), versions = config.versions || {}, own = wanted !== 'a' && Object.prototype.hasOwnProperty.call(versions, wanted) && versions[wanted] || {}, normal = config.headStart !== false;
export const version = { line: line(own.line), button: line(own.button), question: own.question === false ? false : line(own.question), headStart: typeof own.headStart === 'boolean' ? own.headStart : normal };
export const changes = [version.line, version.button, version.question === false || version.question, version.headStart !== normal].filter(Boolean).length;
export const variant = changes ? wanted : 'a';

// The gift as a price: both amounts, the words that explain them and the line that says for which window, or nothing at all
const priceWords = copy.price || {}, amount = v => { const n = +line(String(v ?? '')).replace(/[$,\s]/g, ''); return n > 0 && isFinite(n) ? Math.round(n) : 0; }, dollars = n => '$' + n.toLocaleString('en-US');
function priced() {
  const was = amount((config.price || {}).regular), now = amount((config.price || {}).yours), [regular, yours, each, note] = ['regular', 'yours', 'each', 'note'].map(k => line(priceWords[k]));
  if (!now || now >= was || !regular || !yours || !each || !note) return null;
  const month = monthly(now);
  return { was, now, dollars, regular, yours, each, done: line(priceWords.done) || each, note, month, save: line(priceWords.save).replace('{save}', dollars(was - now)), start: line(priceWords.start), said: `${regular} ${dollars(was)}. ${yours} ${dollars(now)} ${each}${month ? `, ${month.each}` : ''}.` };
}
// the same price by the month: equal payments over the whole plan. Its rate and its conditions are always with it, or it is not there
export const payment = (price, years, apr) => { const r = apr / 1200, n = years * 12; return r ? price * r / (1 - Math.pow(1 + r, -n)) : price / n; };
function monthly(price) {
  const { years, apr, windows } = config.financing || {}, all = copy.monthly || {}, cents = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (!(years > 0) || !(apr >= 0) || !(windows >= 1) || !['each', 'plan', 'note'].every(k => line(all[k])) || !/\{pay\}/.test(all.each)) return null;
  const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], facts = { pay: cents(payment(price, years, apr)), all: cents(payment(price * windows, years, apr)), years, apr, payments: years * 12, windows: COUNT[windows] || windows };
  const [each, plan, note] = ['each', 'plan', 'note'].map(k => line(all[k]).replace(/\{(\w+)\}/g, (m, k) => facts[k] ?? m)); return { pay: facts.pay, each, plan, note };
}

// the last day can pass while the page stays open, on a phone that keeps its tabs for days
export const over = () => !!ends && Date.now() > ends.getTime();

export const settings = {
  price: priced(),
  live, leadEndpoint: approved(config.leadEndpoint), eventsEndpoint: approved(config.eventsEndpoint), phone: line(config.phone), call: { promise: line(config.callPromise), hours: config.callHours, later: line((copy.call || {}).later), picked: line((copy.call || {}).picked) }, scheduleUrl: line(config.scheduleUrl),
  labels: Object.fromEntries(Object.entries(config.labels || {}).map(([k, v]) => [k, line(v)])), version: words(config.pageVersion),
  terms: line(config.offerTerms), consent: line(config.consentText), licence: line(config.licenseLine), privacy: line(config.privacyUrl),
  endsLine: shownEnd ? `Offer ends ${shownEnd.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).replace(/ /g, '\u00a0')}.` : forDays ? line(limit.line).replace('{days}', forDays) : '',
  days: forDays, claimed: forDays ? line(limit.claimed).replace('{days}', forDays) : '',
  ended: over(),
  headStart: version.headStart,
  // the extras beside the window. Each is there only if its setting is
  rick: config.rick && config.rick.enabled !== false && line(config.rick.clip) ? { label: line(config.rick.label), buttonText: line(config.rick.buttonText) || 'Hear from Rick', clip: line(config.rick.clip), captions: line(config.rick.captions), chapters: config.rick.chapters || {} } : null,
  installVideo: line(config.installVideo), warranty: config.warranty === true, yours: config.yours === true
};

// how many lines someone still has to approve, for the bar at the top of the preview
const count = v => (typeof v === 'string' ? +DRAFT.test(v) : v && typeof v === 'object' ? Object.values(v).reduce((n, x) => n + count(x), 0) : 0);
export const unconfirmed = live ? 0 : count(config) + count(copy);
