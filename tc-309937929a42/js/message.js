// What the page says and suggests, depending on the answer on the gift tag. The words are in js/copy.js.
// The answer lives until the tab is closed. It is never written where a later visit would find it.
import { copy, line, progress, settings, version, ORDER } from './state.js';

const PLACE = 'tc-gift2-answer', PROMISES = ['comfort', 'beauty', 'peace'], QUIET = 'looking';
const all = copy.answers || {};
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// the three keys of an answer, if its settings make sense: real moves, and each promise once
const plan = id => {
  const keys = (has(all, id) && Array.isArray(all[id].keys) ? all[id].keys : []).filter(k => k && ORDER.includes(k.move) && PROMISES.includes(k.promise));
  return keys.filter((k, i) => keys.findIndex(o => o.promise === k.promise) === i);
};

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
  next(tried) { return [...plan(given || QUIET).map(k => k.move), ...ORDER].find(move => !tried.includes(move)); },
  // the promise the next key earns. It follows the answer and not the part that was moved, so nobody is promised the same thing twice
  promise(earned) { return [...plan(given || QUIET).map(k => k.promise), ...PROMISES].find(p => !earned.includes(p)); },
  // what is said when it is earned
  said(promise) {
    const key = plan(given || QUIET).find(k => k.promise === promise);
    return { name: line((copy.promises || {})[promise]), line: key ? line(key.line) : '' };
  },
  // the promises earned so far that were really on the screen, and not only counted
  get seen() { return progress.promises.filter(p => message.said(p).name); },
  // their answer, said back on the offer card
  get back() { return given ? line(all[given].back) : ''; },
  headStart: settings.headStart ? settings.price && settings.price.start || line(copy.headStart) : '',
  boxOpened: settings.headStart ? line(copy.boxOpened) : ''
};
