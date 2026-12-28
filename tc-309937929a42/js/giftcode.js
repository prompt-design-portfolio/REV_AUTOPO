// "Have a gift code?" on the first screen, for somebody who typed the address on the card instead of scanning it.
// The code goes along with their steps and their request, just as if they had scanned it. It changes nothing on the page,
// is never looked up, and is not kept on the phone. A neighbor who was sent the gift has no card, and is not asked.
import { copy, line, code, channel, useCode } from './state.js';

export function createGiftCode({ have, box, announce }) {
  const all = copy.code || {}, [ask, label, use, added] = ['ask', 'label', 'use', 'added'].map(k => line(all[k]));
  if (code || channel === 'ref' || !ask || !label || !use || !added) return;
  const input = box.querySelector('input'), wrong = box.querySelector('.err');
  have.textContent = ask; have.hidden = false; box.querySelector('label').textContent = label; box.querySelector('.go').textContent = use;

  const say = text => { wrong.textContent = text; text ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid'); };
  function close() { box.hidden = true; say(''); input.value = ''; have.focus({ preventScroll: true }); }
  have.addEventListener('click', () => { if (code) return; box.hidden = false; input.focus({ preventScroll: true }); });
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('.shut')) close(); });
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;      // the keyboard stays in the box while it is open
    const stops = [...box.querySelectorAll('input,button')], last = stops.length - 1, at = stops.indexOf(document.activeElement);
    if (e.shiftKey ? at <= 0 : at === last) { e.preventDefault(); stops[e.shiftKey ? last : 0].focus(); }
  });
  input.addEventListener('input', () => { if (wrong.textContent) say(''); });
  box.addEventListener('submit', e => {
    e.preventDefault();
    if (!useCode(input.value)) { say('Please enter the code from your card.'); input.focus(); return; }
    have.textContent = added; have.classList.add('done'); have.setAttribute('aria-disabled', 'true'); close(); announce(added);
  });
}
