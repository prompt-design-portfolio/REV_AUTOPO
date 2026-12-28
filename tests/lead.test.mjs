// The request itself, the short brief for the caller, and the sample receiver. No browser is needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { brief, lead } from '../tc-309937929a42/js/lead.js';
import { createReceiver } from '../docs/sample-receiver/receiver.mjs';

const seen = { concern: 'drafts', concernLabel: 'Drafts and cold rooms', tried: ['seal', 'lock', 'color'], color: 'Bronze', promises: ['comfort', 'peace', 'beauty'], visit: 'v-1', seconds: 96, rick: true, rickEnd: true, whole: false, film: false, warranty: true };
const input = { typed: { name: 'Sample Person', phone: '4105550123', bestTime: 'Morning', suspect: [] }, seen, link: { code: 'TEST', channel: 'mail', drop: 'spring1', variant: 'a', test: false }, shown: { version: '2.3', consent: 'Consent words.', offer: 'Half price per window. Offer ends January 31, 2090.', terms: 'Terms.', opener: 'You said drafts come first. Which room is the coldest?' }, now: new Date('2030-01-15T14:03:22.418Z') };

test('everything the plan asks for is sent, under the same names as in docs/lead-receiver.md', () => {
  const sent = lead(input), doc = fs.readFileSync(new URL('../docs/lead-receiver.md', import.meta.url), 'utf8'), example = JSON.parse(/```json\n([\s\S]*?)```/.exec(doc)[1]);
  assert.deepEqual(Object.keys(sent), Object.keys(example)); for (const k of Object.keys(sent)) { assert.equal(typeof sent[k], typeof example[k], k); assert.match(doc, new RegExp('\\| [^\\n]*`' + k + '`'), `${k} is explained`); }
  assert.equal(sent.consentText, 'Consent words.'); assert.equal(sent.secondsOnPage, 96); assert.equal(sent.submittedAt, '2030-01-15T14:03:22.418Z');
});
test('the brief is three or four plain lines, and ends with the opener', () => {
  assert.deepEqual(lead(input).brief, [
    "Would fix first: drafts and cold rooms. Tried on the window: Seal, Lock, Color. Liked the outside in Bronze. Looked at Rick's story and the warranty.",
    'Call: morning. From: Postcard, mailing spring1, card TEST.',
    'Offer: Half price per window. Offer ends January 31, 2090. Terms.',
    'Open with: "You said drafts come first. Which room is the coldest?"'
  ]);
  const bare = brief({ concernLabel: '', tried: [], bestTime: '', channel: 'direct', drop: '', code: '', offer: 'X.', opener: '' });
  assert.deepEqual(bare, ['Did not say what they would fix first. Went straight to the form.', 'Call: no preferred time. From: Opened the link directly.', 'Offer: X.']);
  assert.equal(brief({ concernLabel: 'Just looking', unsure: true, tried: ['open'], channel: 'ref', offer: 'X.' })[0], 'Just looking, in their own words. Tried on the window: Open.');
  for (const l of lead(input).brief) assert.ok(l.split(' ').length <= 30, l);
  const trial = lead({ ...input, link: { ...input.link, test: true } }); assert.equal(trial.test, true); assert.equal(trial.brief[0], 'THIS IS A TEST. Nobody needs a call.'); assert.equal(trial.brief.length, 5);
});

test('the sample receiver keeps to the page about it', async t => {
  const kept = [], alerts = []; let broken = false;
  const server = createReceiver({ origin: 'https://gift.example', store: l => { if (broken) throw new Error('full'); kept.push(l); }, alert: l => alerts.push(l) }); await new Promise(r => server.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${server.address().port}/`, post = body => fetch(at, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const good = lead(input);
  const asked = await fetch(at, { method: 'OPTIONS' }); assert.equal(asked.status, 204); assert.equal(asked.headers.get('access-control-allow-origin'), 'https://gift.example'); assert.match(asked.headers.get('access-control-allow-headers'), /content-type/i);
  const a = await post(good); assert.equal(a.status, 204); assert.equal(a.headers.get('access-control-allow-origin'), 'https://gift.example'); assert.equal(kept.length, 1); assert.ok(kept[0].receivedAt); assert.equal(kept[0].firstCallAt, null); assert.equal(alerts.length, 1);
  assert.equal((await post({ ...good, phone: '123' })).status, 422); assert.equal((await post('no json')).status, 400); assert.equal((await fetch(at)).status, 405);
  broken = true; assert.equal((await post(good)).status, 500, 'not stored: never a yes'); assert.equal((await post(good)).status, 500);
  assert.equal((await post(good)).status, 429, 'too many from one address'); server.close(); server.closeAllConnections();
});
