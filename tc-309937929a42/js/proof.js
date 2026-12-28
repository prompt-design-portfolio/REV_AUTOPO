// Why believe us: one line of facts beside each button that claims the offer, and the reviews on the form.
// The words are in js/copy.js. A fact that is empty, or not approved on a live page, is not there at all.
import { copy, line } from './state.js';

const p = copy.proof || {}, list = v => (Array.isArray(v) ? v : []);
const site = line(p.site), rating = line(p.rating), reviews = line(p.reviews);
// an average means nothing without the place it comes from
const facts = [reviews && (site && !rating ? `${reviews} on ${site}` : reviews), rating && site && `${rating} out of 5 on ${site}`, ...list(p.points).map(line)].filter(Boolean);
const quotes = list(p.quotes).map(q => q && { text: line(q.text), name: line(q.name), town: line(q.town), source: line(q.source), about: q.about, stars: Math.min(5, Math.max(0, Math.round(+q.stars || 0))), photo: line(q.photo), sees: line(q.sees) }).filter(q => q && q.text && q.name && q.source).slice(0, 3);

const el = (tag, name, text) => { const e = document.createElement(tag); if (name) e.className = name; if (text) e.textContent = text; return e; };
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 5.9 6.5 1-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-1z"/></svg>', TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.7 4.7L19 7.5"/></svg>';

export function ticks(words, name) {
  if (!words.length) return null;
  const ul = el('ul', name);
  for (const [i, w] of words.entries()) { const li = el('li', '', w); li.insertAdjacentHTML('afterbegin', name === 'proof' && i === 0 && reviews ? STAR : TICK); ul.append(li); }
  return ul;
}
export const proof = () => ticks(facts, 'proof');

// the review that fits their answer comes first
export function reviewsFor(answer) {
  return [...quotes].sort((a, b) => (b.about === answer && !!answer) - (a.about === answer && !!answer)).map(q => {
    const f = el('figure', 'quote'), by = el('figcaption'), who = el('p', 'who'), from = el('p', 'from', `From ${q.source}`);
    if (q.photo) { const i = new Image(); i.loading = 'lazy'; i.width = i.height = 288; i.alt = q.sees; i.src = q.photo; i.onerror = () => i.remove(); by.append(i); }
    who.append([q.name, q.town].filter(Boolean).join(', ')); const words = el('div');
    if (q.stars) { const s = el('p', 'stars'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${q.stars} out of 5 stars`); s.innerHTML = STAR.repeat(q.stars); words.append(s); }
    words.append(who, ' ', from); by.append(words); f.append(by, ' ', el('blockquote', '', q.text)); return f;
  });
}
