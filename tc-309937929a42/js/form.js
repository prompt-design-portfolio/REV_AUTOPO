// The estimate form. Opens in place, in the same instant as the tap, so an iPhone brings up its keyboard.
// It sends only when every live setting is filled in. Otherwise it is a preview and sends nothing.
import { settings, code, channel, drop, variant, isTest, copy, line, over as isOver } from './state.js';
import { message } from './message.js';
import { proof, reviewsFor, ticks } from './proof.js';
import { step, took, visit } from './events.js';
import { lead } from './lead.js';
import { whenWeCall } from './call.js';

// no area code starts with 0 or 1, so a 1 in front is always the country's
const digits = text => text.replace(/\D/g, '').replace(/^1/, '');
const complete = text => /^[2-9]\d{9}$/.test(digits(text));

// a small Google script (docs/email-receiver) can take only plain text from a browser, and its yes is in the words, not in the status
const google = /^https:\/\/script\.google\.com\//.test(settings.leadEndpoint);

const SOONEST = 5000;      // milliseconds from arriving to sending. A robot is faster, and a person hardly ever

export function createForm({ sheet, tried, offer, extras, onOpen, onClose, onEnd, onExtra, announce, buzz }) {
  const $ = id => document.getElementById(id);
  const form = $('form'), name = $('f-name'), phone = $('f-phone'), times = $('times'), send = $('send'), sendWords = send.textContent;
  let time = '', sending = false, closedKeyboard = false, isOpen = false, mark = 0, opened = 0, blank = true, over = false, ended = settings.ended;

  // what the settings put on the form; an empty setting shows nothing
  const fill = (id, text) => { const el = $(id); el.hidden = !text; el.textContent = text; };
  const callLine = () => {
    const a = document.createElement('a'); a.href = 'tel:' + settings.phone.replace(/[^\d+]/g, ''); a.textContent = settings.phone; a.addEventListener('click', () => step('call_tapped'));
    const p = document.createDocumentFragment(); p.append('Or call us: ', a); return p;
  };
  // the conditions, and for which window the price is. An offer that is over has none
  const month = settings.price && settings.price.month;
  const terms = () => (ended ? '' : [settings.price && settings.price.note, settings.terms].filter(Boolean).join(' ')), byMonth = () => (ended || !month ? '' : `${month.plan} ${month.note}`);
  function sayOffer() { fill('f-terms', ended ? '' : [terms(), settings.endsLine].filter(Boolean).join(' ')); fill('f-month', byMonth()); $('f-offer').hidden = ended; $('f-ended').hidden = !ended; }
  sayOffer();
  fill('f-consent', settings.consent);
  fill('f-lic', settings.licence);
  // beside the green button: what it does not cost them, and who they are dealing with
  const trust = copy.trust || {}, put = (id, ...parts) => { const el = $(id), there = parts.filter(Boolean); el.hidden = !there.length; el.replaceChildren(...there); };
  fill('f-title', line(trust.heading)); fill('f-addr', line(trust.address));
  put('f-trust', ticks((Array.isArray(trust.lines) ? trust.lines : []).map(line).filter(Boolean), 'ticks'));
  if (settings.privacy) {
    const a = document.createElement('a'); a.href = settings.privacy; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Privacy policy';
    $('f-consent').append(' ', a); $('f-consent').hidden = false;
  }
  if (settings.phone) { $('f-call').hidden = false; $('f-call').append(callLine()); }
  const next = copy.next || {}, picks = settings.scheduleUrl && line(next.schedule);
  if (picks) {
    const a = document.createElement('a'), p = document.createElement('p'); a.href = settings.scheduleUrl; a.target = '_blank'; a.rel = 'noopener'; a.textContent = picks; a.addEventListener('click', () => step('schedule_tapped'));
    p.className = 'call'; p.id = 'f-schedule'; p.append(a); $('f-call').after(p);
  }
  // what happens next, under the button and again once the request is in
  const steps = (Array.isArray(next.steps) ? next.steps : []).map(line).filter(Boolean), nextTitle = line(next.title);
  const nextSteps = () => {
    if (!steps.length || !nextTitle) return [];
    const h = document.createElement('h3'), ol = document.createElement('ol'); h.textContent = nextTitle; ol.setAttribute('role', 'list');
    ol.append(...steps.map(s => { const li = document.createElement('li'), t = document.createElement('span'); t.textContent = s; li.append(t); return li; })); return [h, ol];
  };
  put('f-next', ...nextSteps()); put('th-next', ...nextSteps());
  // when somebody calls depends on the hour, and on the time they picked
  const promised = () => whenWeCall({ ...settings.call, time }), sayWhen = () => fill('f-promise', promised()); sayWhen();
  for (const k of ['name', 'phone']) if (settings.labels[k]) $('l-' + k).textContent = settings.labels[k];
  if (settings.labels.time) $('t-label').textContent = settings.labels.time;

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
    const b = e.target.closest('button'); if (!b || sending) return;
    time = b.getAttribute('aria-pressed') === 'true' ? '' : b.textContent;
    for (const x of times.children) x.setAttribute('aria-pressed', x.textContent === time);
    sayWhen();
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending || !isOpen) return;
    const a = checkName(), b = checkPhone();
    if (!a || !b) { step('form_error'); (a ? phone : name).focus(); return; }
    $('e-form').textContent = ''; $('f-call').hidden = !settings.phone;
    const told = promised(); if (!settings.live) { clear(); thank('preview', told); return; }
    // reasons to think of a robot. They go along with the request: a phone that fills in forms by itself can set them off too
    // Somebody who comes back to a form that is already filled in may be quick
    const suspect = [$('f-extra').value && 'hidden field', (performance.now() < SOONEST || (blank && performance.now() - opened < 1500)) && 'too fast'].filter(Boolean), now = new Date();
    busy(true); send.textContent = 'Sending…'; send.setAttribute('aria-busy', 'true'); announce('Sending…');
    if (document.activeElement && document.activeElement !== send) document.activeElement.blur();
    if (performance.now() < SOONEST) await new Promise(r => setTimeout(r, SOONEST - performance.now()));
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
    let ok = false;
    try {
      const answer = await fetch(settings.leadEndpoint, {
        method: 'POST', headers: { 'Content-Type': google ? 'text/plain;charset=utf-8' : 'application/json' }, signal: stop.signal,
        body: JSON.stringify(lead({
          now,
          typed: { name: name.value.trim(), phone: digits(phone.value), bestTime: time, suspect },
          seen: { ...said(), tried: tried(), color: message.color ? message.color.name : '', grid: message.grid && { pattern: message.grid.pattern.lead, style: message.grid.style ? message.grid.style.lead : '', none: !message.grid.style }, promises: message.seen, visit, seconds: Math.round(performance.now() / 1000), rick: took('rick_played') || took('rick_whole'), whole: took('rick_whole'), rickEnd: took('rick_finished'), film: took('install_opened'), warranty: took('warranty_opened') },
          link: { code, channel, drop, variant, test: isTest() }, shown: { version: settings.version, consent: settings.consent, offer: offer(ended), terms: terms(), month: byMonth(), promise: told, days: ended ? 0 : settings.days, opener: opener() }
        }))
      });
      ok = answer.ok && (!google || (await answer.json()).ok === true);
    } catch { ok = false; }
    clearTimeout(timer); busy(false); send.textContent = sendWords; send.removeAttribute('aria-busy');
    if (ok) { step('form_sent'); clear(); thank('sent', told); buzz(40); return; }
    step('send_failed'); $('e-form').textContent = "We couldn't confirm your request went through. Please try again.";
    if (settings.phone) { const s = document.createElement('span'); s.append(callLine()); $('e-form').append(s); $('f-call').hidden = true; }
    if (isOpen) send.focus({ preventScroll: true });
    $('e-form').scrollIntoView({ block: 'center' });
  });

  // while it is on its way nothing can be changed any more: a corrected number would not be in it
  function busy(is) { sending = is; name.readOnly = phone.readOnly = is; sheet.classList.toggle('busy', is); for (const b of [$('close'), ...times.children]) is ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled'); }

  // their answer on the gift tag, in the words that were on it, and what the caller could say first
  const answers = copy.answers || {}, mine = () => answers[message.answer] || {};
  const said = () => ({ concern: message.answer, concernLabel: line(mine().label) }), opener = () => line(mine().opener);

  /* the request is in: the form makes way for what happens next, in the same place */
  function thank(how, told) {
    const words = how === 'sent' ? "Thank you. We'll call you to set up your free estimate." : 'This is a preview. Nothing was sent.';
    over = true; quiet = performance.now() + 600; form.hidden = true; $('thanks').hidden = false; $('thanks').scrollTop = 0; $('th-title').textContent = words; fill('th-promise', told); fill('th-limit', ended ? '' : settings.claimed);
    sheet.classList.remove('typing'); sheet.setAttribute('aria-label', 'Thank you'); $('th-back').firstChild.textContent = extras.back;
    if (settings.phone) { const c = $('th-call'); c.hidden = false; c.replaceChildren(callLine()); }
    const list = extras.list(), title = line(next.more); $('th-more').hidden = !list.length; $('th-more').querySelector('h3').textContent = title; $('th-more').querySelector('h3').hidden = !title;
    $('th-more').querySelector('.cards').replaceChildren(...list.map(card => {
      const b = document.createElement('button'); b.type = 'button'; b.append(...[...card.children].map(c => c.cloneNode(true))); b.addEventListener('click', () => { if (isOpen) onExtra(card); }); return b;
    }));
    onEnd(how, words); $('th-title').focus({ preventScroll: true });
  }
  $('th-back').addEventListener('click', () => close());

  function clear() {
    form.reset(); time = ''; closedKeyboard = false;
    for (const x of times.children) x.setAttribute('aria-pressed', 'false');
    wrong(name, 'e-name', ''); wrong(phone, 'e-phone', ''); $('e-form').textContent = ''; $('f-call').hidden = !settings.phone; sayWhen();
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
  let last = null, tap = null, quiet = 0;      // quiet: until then no tap counts on the thank-you screen, which stands where the send button was
  addEventListener('pointerdown', e => { last = { x: e.clientX, y: e.clientY, at: e.timeStamp }; }, true);
  const early = e => over && !!last && last.at < quiet && $('thanks').contains(e.target);
  const stray = e => e.detail > 0 && (isOpen ? early(e) || !!tap && e.timeStamp - tap.at < 600 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30 : sheet.contains(e.target));
  form.addEventListener('input', () => { tap = null; });      // somebody who has typed is not tapping twice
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
    if (!ended && isOver()) expire();
    isOpen = true; mark++; tap = last; opened = performance.now(); blank = !name.value && !phone.value; over = false; form.hidden = false; $('thanks').hidden = true; sheet.setAttribute('aria-label', 'Get my free estimate'); sayWhen();
    sheet.classList.remove('leaving'); sheet.hidden = false; form.scrollTop = 0; put('f-proof', proof(), ...reviewsFor(message.answer));
    (name.value.trim() && !complete(phone.value) ? phone : name).focus({ preventScroll: true });
    fit(); hold(); step('form_opened'); onOpen();
  }
  // to: the page that comes in its place takes over the step in the history
  function leave(to) {
    isOpen = false; const mine = ++mark; if (to && held()) history.replaceState(to, ''); else release();
    if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur();
    sheet.classList.add('leaving');
    setTimeout(() => { if (mine === mark) { sheet.hidden = true; sheet.classList.remove('leaving'); sheet.style.removeProperty('--vt'); sheet.style.removeProperty('--vh'); } }, 280);
  }
  // the last day passed while the page was open: from here on the form says so, and keeps what they typed
  function expire() { ended = true; sayOffer(); }
  function close(to) { if (!isOpen || sending) return; leave(to); onClose(over); }
  return { open, close, clear, expire, get isOpen() { return isOpen; } };
}
