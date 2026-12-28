// "Send this gift to a neighbor": on the thank-you screen, and under the window once the gift is unlocked. The neighbor opens a
// box of their own, with the same offer. Nobody gets anything for sending it, and the link says nothing about who sent it.
import { copy, line, settings, drop, variant, isTest } from './state.js';
import { step } from './events.js';

const all = copy.neighbor || {}, [title, text, button, note, subject, message, copied, byHand] = ['title', 'text', 'button', 'note', 'subject', 'message', 'copied', 'byHand'].map(k => line(all[k]));

// the same page, mailing and version, without the code of the card. A test stays a test
export function giftLink(here = location) {
  const to = new URL(here.pathname.replace(/index\.html$/, ''), here.origin), q = to.searchParams;
  if (isTest()) q.set('c', 'TEST'); q.set('ch', 'ref'); if (drop) q.set('d', drop); if (variant && variant !== 'a') q.set('v', variant);
  return to.href;
}

export function createNeighbor({ card, again, announce }) {
  if (!button || !message || !copied || !byHand || settings.ended) return;
  const make = (tag, words, name = '') => { const el = document.createElement(tag); el.className = name; el.textContent = words; return el; };

  // the phone's own list of ways to send. Without one: copied, to paste into a message. Without that too: the link itself
  async function send(told) {
    step('share_tapped'); const url = giftLink(), say = (...parts) => { told.replaceChildren(...parts); told.hidden = false; };
    if (navigator.share) { try { await navigator.share({ ...(subject && { title: subject }), text: message, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(`${message} ${url}`); say(copied); announce(copied); }
    catch { const box = make('input', '', 'by-hand'); box.readOnly = true; box.value = url; box.setAttribute('aria-label', byHand); say(byHand, box); box.focus({ preventScroll: true }); box.select(); }
  }

  const told = make('p', '', 'pass-say'), go = make('button', button, 'pass-on'); go.type = 'button'; told.hidden = true; go.addEventListener('click', () => send(told));
  card.append(...[title && make('h3', title), text && make('p', text), go, told, note && make('p', note, 'small')].filter(Boolean)); card.hidden = false;

  const said = make('p', '', 'pass-say'), link = make('button', '', 'link'); link.type = 'button'; link.append(make('span', button)); said.hidden = true; link.addEventListener('click', () => send(said));
  again.append(link, said); again.hidden = false;
}
