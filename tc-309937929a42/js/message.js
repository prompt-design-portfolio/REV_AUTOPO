// What the page says and suggests, depending on the answer on the gift tag. The words are in js/copy.js.
// The answer lives until the tab is closed. It is never written where a later visit would find it.
import { copy, line, progress, settings, version, ORDER } from './state.js';
import { CURES, cures } from './cures.js';

const PLACE = 'tc-gift2-answer', PAINT = 'tc-gift2-color', BARS = 'tc-gift2-grid', PROMISES = ['comfort', 'beauty', 'peace'], QUIET = 'looking';
const all = copy.answers || {};
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// the three keys of an answer, if its settings make sense: real moves, and each promise once
const plan = id => {
  const keys = (has(all, id) && Array.isArray(all[id].keys) ? all[id].keys : []).filter(k => k && MOVES.includes(k.move) && PROMISES.includes(k.promise));
  return keys.filter((k, i) => keys.findIndex(o => o.promise === k.promise) === i);
};

// what a part gives when it is moved out of turn
const GIVES = { open: 'comfort', tilt: 'comfort', glass: 'comfort', seal: 'comfort', lock: 'peace', grid: 'beauty', color: 'beauty' };
const own = move => plan(given || QUIET).find(k => k.move === move);

// the colors of the outside, and the one they tried last
const paints = copy.color || {};
export const colorNote = line(paints.note);
export const colors = (colorNote && Array.isArray(paints.list) ? paints.list : [])      // never without the words that they are approximate
  .map(c => ({ ...c, name: line(c && c.name) })).filter(c => c.id && c.name && /^#[0-9a-f]{6}$/i.test(c.shade));
export const houses = Object.entries(paints.houses || {}).map(([id, name]) => ({ id, name: line(name) })).filter(h => h.name);
export const houseWords = line(paints.house), houseTag = line(paints.houseTag);
export const WHITE = colors.find(c => c.id === 'white') || { id: 'white', shade: '#f2f1ed' };      // what the window comes in, also while that name is not approved
export const MOVES = ORDER.filter(f => f !== 'color' || colors.length);      // no colors to show: no color among the moves
let painted = '';
try { painted = sessionStorage.getItem(PAINT) || ''; } catch { /* the page works without it */ }

// Make it yours: the patterns and styles of the grid, and the ones they picked. Nothing at all while a word it needs is not approved
const own1 = copy.yours || {}, named = list => (Array.isArray(list) ? list : []).map(o => ({ id: o && o.id, name: line(o && o.name), says: line(o && o.says), lead: line(o && o.lead) || line(o && o.name) })).filter(o => o.id && o.name);
const yoursWords = Object.fromEntries(['title', 'text', 'skip', 'done', 'pattern', 'style', 'other'].map(k => [k, line(own1[k])])), patterns = named(own1.patterns), styles = named(own1.styles);
export const yours = settings.yours && !settings.ended && ['title', 'skip', 'done', 'pattern', 'style'].every(k => yoursWords[k]) && patterns.some(p => p.id !== 'none') && styles.length ? { ...yoursWords, patterns, styles } : null;
let bars = [];
try { bars = (sessionStorage.getItem(BARS) || '').split(' '); } catch { /* the page works without it */ }

// the question, or nothing when it is not ready to be asked
const answers = Object.keys(all).map(id => ({ id, label: line(all[id].label), quiet: id === QUIET })).filter(a => a.label);
const ask = version.question === false ? '' : version.question || line(copy.question);
export const question = ask && answers.filter(a => !a.quiet).length > 1 ? { ask, answers } : null;

let given = '';
try { given = sessionStorage.getItem(PLACE) || ''; } catch { /* the page works without it */ }
if (!has(all, given)) given = '';

export const message = {
  // what they said they would fix first: the name of the answer, or nothing
  get answer() { return given; },
  set answer(id) { given = has(all, id) ? id : ''; try { given ? sessionStorage.setItem(PLACE, given) : sessionStorage.removeItem(PLACE); } catch { /* as above */ } },
  // is there a question to put to this visitor now?
  get due() { return !!question && !given && !settings.ended && !progress.unlocked && !progress.sent; },

  // the next move to suggest: first the ones that suit the answer, then the rest
  next(tried) { return [...plan(given || QUIET).map(k => k.move), ...MOVES].find(move => !tried.includes(move)); },
  // is what they told us still wrong with the window? It shows there until the right part has been moved
  get cured() { return !given || !CURES[given] || progress.keys.some(part => cures(given, part)); },
  get trouble() { return given && CURES[given] ? { id: given, see: line(all[given].see) } : { id: '', see: '' }; },
  // may this part speak about their trouble now? Most lines are only true once it has been put right
  fits(move) { return message.cured || (all[given].anytime || []).includes(move); },
  // said before a part is moved: what it has to do with their answer. The first one speaks of the trouble itself
  ask(move) { const plan1 = plan(given || QUIET), key = plan1.find(k => k.move === move), first = !!key && key === plan1[0] && given && given !== QUIET; return key && (first && CURES[given] ? !message.cured : message.fits(move)) ? line(key.ask) : ''; },
  // the promise a part earns. Nobody is promised the same thing twice: then the key comes with its line and no name
  promise(move, earned) { const p = (own(move) || {}).promise || GIVES[move]; return p && !earned.includes(p) ? p : ''; },
  // what is said when it is earned
  said(move, promise) { const id = given && message.fits(move) ? given : QUIET, key = plan(id).find(k => k.move === move), also = all[id]?.also || {}; return { name: line((copy.promises || {})[promise]), line: line(key ? key.line : also[move]) }; },
  // the promises earned so far that were really on the screen, and not only counted
  get seen() { return progress.promises.filter(p => p && line((copy.promises || {})[p])); },
  // the color they gave the outside, or nothing
  get color() { return colors.find(c => c.id === painted) || null; },
  set color(id) { painted = id; try { id ? sessionStorage.setItem(PAINT, id) : sessionStorage.removeItem(PAINT); } catch { /* as above */ } },
  // the grid they gave it: { pattern, style }, each with its name, or nothing. Without bars there is no style
  get grid() { const pattern = yours && yours.patterns.find(p => p.id === bars[0]), style = pattern && yours.styles.find(s => s.id === bars[1]); return !pattern || (pattern.id !== 'none' && !style) ? null : { pattern, style: pattern.id === 'none' ? null : style }; },
  get skippedGrid() { return bars[0] === 'skipped'; },
  setGrid(pattern = '', style = '') { bars = [pattern, style]; try { pattern ? sessionStorage.setItem(BARS, bars.join(' ')) : sessionStorage.removeItem(BARS); } catch { /* as above */ } },
  // their answer, said back on the offer card
  get back() { return given ? line(all[given].back) : ''; },
  headStart: settings.headStart ? settings.price && settings.price.start || line(copy.headStart) : '',
  boxOpened: settings.headStart ? line(copy.boxOpened) : '',
  onward: f => line((copy.onward || {})[f])
};
