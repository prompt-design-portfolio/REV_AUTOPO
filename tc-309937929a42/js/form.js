// The estimate form. Opens in place, in the same instant as the tap, so an iPhone brings up its keyboard.
// It sends only when every live setting is filled in. Otherwise it is a preview and sends nothing.
import { settings, code, copy, line } from './state.js';
import { message } from './message.js';
import { proof, reviewsFor, ticks } from './proof.js';
import { step } from './events.js';

// no area code starts with 0 or 1, so a 1 in front is always the country's
const digits = text => text.replace(/\D/g, '').replace(/^1/, '');
const complete = text => /^[2-9]\d{9}$/.test(digits(text));

export function createForm({ sheet, onOpen, onClose, onEnd, announce, buzz }) {
  const $ = id => document.getElementById(id);
  const form = $('form'), name = $('f-name'), phone = $('f-phone'), times = $('times'), send = $('send'), sendWords = send.textContent;
  let time = '', sending = false, closedKeyboard = false, isOpen = false, mark = 0;

  // what the settings put on the form; an empty setting shows nothing
  const fill = (id, text) => { const el = $(id); el.hidden = !text; el.textContent = text; };
  const callLine = () => {
    const a = document.createElement('a'); a.href = 'tel:' + settings.phone.replace(/[^\d+]/g, ''); a.textContent = settings.phone;
    const p = document.createDocumentFragment(); p.append('Or call us: ', a); return p;
  };
  fill('f-terms', settings.ended ? '' : [settings.terms, settings.endsLine].filter(Boolean).join(' '));
  fill('f-consent', settings.consent);
  fill('f-lic', settings.licence);
  // beside the green button: what it does not cost them, and who they are dealing with
  const trust = copy.trust || {}, put = (id, ...parts) => { const el = $(id), there = parts.filter(Boolean); el.hidden = !there.length; el.replaceChildren(...there); };
  fill('f-addr', line(trust.address));
  put('f-trust', ticks((Array.isArray(trust.lines) ? trust.lines : []).map(line).filter(Boolean), 'ticks'));
  if (settings.privacy) {
    const a = document.createElement('a'); a.href = settings.privacy; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Privacy policy';
    $('f-consent').append(' ', a); $('f-consent').hidden = false;
  }
  if (settings.phone) { $('f-call').hidden = false; $('f-call').append(callLine()); }
  $('f-offer').hidden = settings.ended; $('f-ended').hidden = !settings.ended;

  const wrong = (input, id, text) => { $(id).textContent = text; input.toggleAttribute('aria-invalid', !!text); if (text) input.setAttribute('aria-invalid', 'true'); };
  const checkName = () => { const ok = !!name.value.trim(); wrong(name, 'e-name', ok ? '' : 'Please enter your name.'); return ok; };
  const checkPhone = () => { const ok = complete(phone.value); wrong(phone, 'e-phone', ok ? '' : 'Please enter a 10-digit phone number.'); return ok; };
  name.addEventListener('input', () => { if ($('e-name').textContent) checkName(); });
  phone.addEventListener('input', () => {
    if ($('e-phone').textContent) checkPhone();
    // the number is complete: put the keyboard away once, so the rest of the form can be seen
    if (!closedKeyboard && complete(phone.value) && matchMedia('(pointer:coarse)').matches) {
      closedKeyboard = true; phone.blur();
      setTimeout(() => isOpen && send.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }), 250);
    }
  });
  name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); phone.focus(); } });
  times.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    time = b.getAttribute('aria-pressed') === 'true' ? '' : b.textContent;
    for (const x of times.children) x.setAttribute('aria-pressed', x.textContent === time);
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending || !isOpen) return;
    const a = checkName(), b = checkPhone();
    if (!a || !b) { (a ? phone : name).focus(); return; }
    $('e-form').textContent = ''; $('f-call').hidden = !settings.phone;
    if (!settings.live) { clear(); onEnd('preview'); return; }
    sending = true; send.textContent = 'Sending…'; send.setAttribute('aria-busy', 'true'); announce('Sending…');
    if (document.activeElement && document.activeElement !== send) document.activeElement.blur();
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
    let ok = false;
    try {
      const answer = await fetch(settings.leadEndpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: stop.signal,
        body: JSON.stringify({ name: name.value.trim(), phone: digits(phone.value), bestTime: time, code, submittedAt: new Date().toISOString() })
      });
      ok = answer.ok;
    } catch { ok = false; }
    clearTimeout(timer); sending = false; send.textContent = sendWords; send.removeAttribute('aria-busy');
    if (ok) { step('form_sent'); clear(); onEnd('sent'); buzz(40); return; }
    $('e-form').textContent = "We couldn't confirm your request went through. Please try again.";
    if (settings.phone) { const s = document.createElement('span'); s.append(callLine()); $('e-form').append(s); $('f-call').hidden = true; }
    if (isOpen) send.focus({ preventScroll: true });
    $('e-form').scrollIntoView({ block: 'center' });
  });

  function clear() {
    form.reset(); time = ''; closedKeyboard = false;
    for (const x of times.children) x.setAttribute('aria-pressed', 'false');
    wrong(name, 'e-name', ''); wrong(phone, 'e-phone', ''); $('e-form').textContent = ''; $('f-call').hidden = !settings.phone;
  }

  /* keep the form inside what the keyboard leaves free */
  const vv = window.visualViewport;
  function fit() {
    if (!isOpen || !vv) return;
    const up = vv.scale < 1.05 && window.innerHeight - vv.height > 120, top = Math.max(vv.offsetTop, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--banner')) || 0);
    sheet.classList.toggle('typing', up);
    if (up) { sheet.style.setProperty('--vt', top + 'px'); sheet.style.setProperty('--vh', Math.max(160, vv.offsetTop + vv.height - top) + 'px'); }
    else { sheet.style.removeProperty('--vt'); sheet.style.removeProperty('--vh'); }
  }
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }

  $('close').addEventListener('click', () => close());

  /* The second half of a double tap must not land on the form as it comes up (the same spot, a moment later), nor any tap on the form as it goes */
  let last = null, tap = null;
  addEventListener('pointerdown', e => { last = { x: e.clientX, y: e.clientY, at: e.timeStamp }; }, true);
  const stray = e => e.detail > 0 && (isOpen ? !!tap && e.timeStamp - tap.at < 600 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30 : sheet.contains(e.target));
  for (const kind of ['mousedown', 'click']) addEventListener(kind, e => { if (stray(e)) { e.preventDefault(); e.stopPropagation(); } }, true);

  /* the phone's Back button closes the form and stays on the page: the open form has a step of its own */
  let stepping = false;   // our own step back is on its way
  const held = () => !!(history.state && history.state.form);
  const hold = () => { if (!stepping && !held()) history.pushState({ form: 1 }, ''); };
  const release = () => { if (!stepping && held()) { stepping = true; history.back(); } };
  addEventListener('popstate', () => {
    if (stepping) { stepping = false; if (isOpen) hold(); }   // opened again in the meantime
    else if (sending) hold(); else close();
  });

  function open() {          // everything up to focus() must stay inside the tap
    if (isOpen) return;
    isOpen = true; mark++; tap = last;
    sheet.classList.remove('leaving'); sheet.hidden = false; form.scrollTop = 0; put('f-proof', proof(), ...reviewsFor(message.answer));
    (name.value.trim() && !complete(phone.value) ? phone : name).focus({ preventScroll: true });
    fit(); hold(); step('form_opened'); onOpen();
  }
  function leave() {
    isOpen = false; const mine = ++mark; release();
    if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur();
    sheet.classList.add('leaving');
    setTimeout(() => { if (mine === mark) { sheet.hidden = true; sheet.classList.remove('leaving'); sheet.style.removeProperty('--vt'); sheet.style.removeProperty('--vh'); } }, 280);
  }
  function close() { if (!isOpen || sending) return; leave(); onClose(); }
  return { open, close, leave, clear, get isOpen() { return isOpen; } };
}
