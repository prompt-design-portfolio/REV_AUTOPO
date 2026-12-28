// Counting steps. Off until eventsEndpoint is filled in: nothing is sent and nothing is stored.
// A count carries the step, the card's code, a random number for this visit, the time and the
// version of the card. Never a name, a phone number or anything typed.
import { settings, code, variant } from './state.js';

const visit = (() => { try { return crypto.randomUUID(); } catch { return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); } })();
const done = new Set();

// steps: arrived, opened, key1, key2, key3, unlocked, form_opened, form_sent, skipped_to_form, no_3d,
// rick_played, rick_finished, rick_skipped, rick_whole, people_opened, install_opened, install_finished, warranty_opened
export function step(name) {
  if (!settings.eventsEndpoint || done.has(name)) return;
  done.add(name);
  try {
    navigator.sendBeacon(settings.eventsEndpoint, JSON.stringify({ step: name, code, visit, time: new Date().toISOString(), variant }));
  } catch { /* counting must never get in the way */ }
}
export const recount = () => done.clear();
