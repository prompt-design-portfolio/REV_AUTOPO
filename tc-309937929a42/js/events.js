// Counting steps. Off in preview, and until eventsEndpoint is filled in: nothing is sent. Nothing is ever stored on the phone.
// The page itself remembers which steps were taken while it is open: a request for an estimate says so (js/lead.js).
// A count carries the step, where the visit came from and a random number for this visit. Never a name, a phone number or
// anything typed into the form. Every step and field is explained in docs/measurement.md, and a test keeps the two in line.
import { settings, code, channel, drop, variant, plain } from './state.js';
import { message } from './message.js';

export const visit = (() => { try { return crypto.randomUUID(); } catch { return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); } })();
const done = new Set();

export const STEPS = ['arrived', 'opened', 'question_shown', 'question_answered', 'key1', 'promise1', 'key2', 'promise2', 'key3', 'promise3', 'unlocked', 'proof_seen',
  'form_opened', 'form_error', 'send_failed', 'form_sent', 'skipped_to_form', 'call_tapped', 'schedule_tapped', 'share_tapped', 'code_added', 'no_3d', 'color_picked', 'house_seen', 'yours_chosen', 'yours_skipped',
  'people_opened', 'rick_played', 'rick_whole', 'rick_skipped', 'rick_finished', 'install_opened', 'install_finished', 'warranty_opened'];

export function step(name) {
  if (done.has(name)) return;
  done.add(name);
  if (!settings.live || !settings.eventsEndpoint) return;
  try {
    navigator.sendBeacon(settings.eventsEndpoint, JSON.stringify({ step: name, code, visit, time: new Date().toISOString(), variant, channel, drop, concern: message.answer, plain }));
  } catch { /* counting must never get in the way */ }
}
export const took = name => done.has(name);
export const recount = () => done.clear();
