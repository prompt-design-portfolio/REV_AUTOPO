// What the page remembers on this phone, and what the settings add up to.
// Only progress is kept: box opened, which features were tried, unlocked, request sent.
// Nothing a customer types is ever stored.

// index.html loads js/config.js. If it did not arrive, stop: the page loads itself once more. If it still
// cannot be read after that, a comma or quotation mark is missing in it, and the page runs as a preview.
const early = window.giftEarly;
if (!early.settings && (early.failed || !early.again)) throw new Error('js/config.js did not load');
const config = early.settings || {};

const PLACE = 'tc-gift', SOUND = 'tc-gift-sound';
export const ORDER = ['open', 'tilt', 'glass', 'lock', 'seal', 'grid'];   // the suggested order

const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* the page works without it */ } };

export const progress = { opened: false, keys: [], unlocked: false, sent: false };
try {
  const old = JSON.parse(read(PLACE) || '{}') || {};
  progress.opened = old.opened === true;
  progress.unlocked = old.unlocked === true;
  progress.sent = old.sent === true;
  progress.keys = Array.isArray(old.keys) ? ORDER.filter(f => old.keys.includes(f)).slice(0, 3) : [];
  if (Array.isArray(old.keys)) progress.keys.sort((a, b) => old.keys.indexOf(a) - old.keys.indexOf(b));
} catch { /* unreadable: start fresh */ }
if (progress.keys.length > 2) progress.unlocked = true;

export function remember(change) { Object.assign(progress, change); write(PLACE, JSON.stringify(progress)); }
export function forget() { Object.assign(progress, { opened: false, keys: [], unlocked: false, sent: false }); write(PLACE, null); }

export const sound = { get on() { return read(SOUND) !== 'off'; }, set on(yes) { write(SOUND, yes ? null : 'off'); } };

const words = v => (typeof v === 'string' ? v.trim() : '');

// The last day of the offer. "2030-01-31" is read as that day where the customer is, not in London.
function lastDay(text) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const d = m ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(text);
  if (!text || isNaN(d) || (m && d.getMonth() !== m[2] - 1)) return null;
  d.setHours(23, 59, 59, 999);
  return d;
}

const ends = lastDay(words(config.offerExpires));
export const settings = {
  leadEndpoint: words(config.leadEndpoint), eventsEndpoint: words(config.eventsEndpoint), phone: words(config.phone),
  terms: words(config.offerTerms), consent: words(config.consentText), licence: words(config.licenseLine), privacy: words(config.privacyUrl),
  endsLine: ends ? `Offer ends ${ends.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).replace(/ /g, '\u00a0')}.` : '',
  ended: !!ends && Date.now() > ends.getTime(),
  // the extras beside the window. Each is there only if its setting is
  rick: config.rick && config.rick.enabled !== false && words(config.rick.clip) ? { label: words(config.rick.label), buttonText: words(config.rick.buttonText) || 'Hear from Rick', clip: words(config.rick.clip), captions: words(config.rick.captions) } : null,
  installVideo: words(config.installVideo), warranty: config.warranty === true
};
settings.live = !!(settings.leadEndpoint && settings.consent && settings.terms && ends && settings.privacy);

const DRAFT = /^to be confirmed:\s*/i;
export function featureLine(name) {
  const line = words(config.features && config.features[name]);
  return DRAFT.test(line) ? (settings.live ? '' : line.replace(DRAFT, '')) : line;
}

// From the printed link: ?c= is an opaque label, passed along and never looked up. ?v=b asks for version B.
const link = new URLSearchParams(location.search);
export const code = (link.get('c') || '').replace(/[^\w.-]/g, '').slice(0, 64);
const b = config.variantB || {}, useB = (link.get('v') || '').toLowerCase() === 'b' && !!(words(b.line) || words(b.button));
export const variant = useB ? 'b' : 'a';
export const versionB = useB ? { line: words(b.line), button: words(b.button) } : null;
