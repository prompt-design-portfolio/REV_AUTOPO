// The script for a Google Sheet, run against stand-ins for Google's own parts. It has not run at Google itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { lead } from '../tc-309937929a42/js/lead.js';

const code = fs.readFileSync(new URL('../docs/email-receiver/receiver.gs', import.meta.url), 'utf8');
function google({ to = 'leads@example.com', mailFails = false } = {}) {
  const rows = [], mails = [], logs = [], g = { mailFails, rows, mails, logs }; let held = 0;
  const sheet = { appendRow: r => rows.push([...r]), setFrozenRows() {}, getLastRow: () => rows.length, getRange: (r, c, h = 1, w = 1) => ({ setValue: v => { rows[r - 1][c - 1] = v; }, getValues: () => rows.slice(r - 1, r - 1 + h).map(x => x.slice(c - 1, c - 1 + w)) }) }; let made = false;
  const world = {
    console: { error: m => logs.push(m) }, LockService: { getScriptLock: () => ({ waitLock() { held++; }, releaseLock() { held = 0; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType() { return this; }, getContent: () => t }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: () => (made ? sheet : null), insertSheet: () => { made = true; return sheet; }, getUrl: () => 'https://sheet.example' }) },
    MailApp: { sendEmail: m => { if (g.mailFails) throw new Error('quota'); mails.push(m); } }, Utilities: { formatDate: () => 'Monday' }
  };
  vm.createContext(world); vm.runInContext(code + `\nSEND_TO = ${JSON.stringify(to)};`, world);
  g.post = body => JSON.parse(world.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent()).ok; g.tryIt = () => world.tryIt(); g.held = () => held; return g;
}
const real = (typed = {}) => lead({ typed: { name: 'Sample Person', phone: '4105550123', bestTime: '', suspect: [], ...typed }, seen: { concern: 'drafts', concernLabel: 'Drafts and cold rooms', tried: ['seal'], promises: ['comfort'], visit: 'v-1', seconds: 40 }, link: { code: 'TEST', channel: 'mail', drop: '', variant: 'a' }, shown: { version: '2.4', consent: 'Consent words.', offer: 'Gift price $1,400 a window.', terms: 'Terms.', promise: "We'll call you within 10 minutes.", days: 30, opener: 'Which room is the coldest?' }, now: new Date('2030-01-15T14:03:22.418Z') });

test('the copy in the public repository has no address in it', () => { assert.match(code, /^var SEND_TO = '';$/m); assert.doesNotMatch(code, /[\w.]+@[\w]+\.\w/); });
test('a request becomes a row and an email that can be acted on', () => {
  const g = google(); assert.equal(g.post(real()), true); assert.equal(g.rows.length, 2); assert.equal(g.rows[0].length, g.rows[1].length); assert.equal(g.rows[1][1], 'yes'); assert.equal(g.held(), 0);
  const [m] = g.mails; assert.equal(m.to, 'leads@example.com'); assert.equal(m.subject, 'New estimate request, Sample Person, (410) 555-0123');
  for (const w of ['(410) 555-0123', "They were told: We'll call you within 10 minutes.", 'drafts and cold rooms', 'Honor it through February 14, 2030.', 'Which room is the coldest?', 'https://sheet.example']) assert.ok(m.body.includes(w), w);
  for (const w of ['Consent words.', '2030-02-14', 'TEST', 'v-1']) assert.ok(g.rows[1].includes(w), w);
});
test('a second tap is one lead, and a corrected one is sent again', () => {
  const g = google(); g.post(real()); assert.equal(g.post(real()), true); assert.equal(g.mails.length, 1); assert.equal(g.rows.length, 2);
  for (const change of [{ phone: '4105550124' }, { bestTime: 'Evening' }]) assert.equal(g.post(real(change)), true); assert.equal(g.mails.length, 3);
});
test('no email means no thank-you, the row stays, and a new try goes through', () => {
  const g = google({ mailFails: true }); assert.equal(g.post(real()), false); assert.equal(g.rows[1][1], 'not yet'); assert.equal(g.logs.length, 1); assert.doesNotMatch(g.logs[0], /Sample|555/); g.mailFails = false; assert.equal(g.post(real()), true); assert.equal(g.mails.length, 1);
});
test('what is not a request is refused, and nothing typed turns into a formula or a second subject', () => {
  const g = google(); for (const bad of ['', 'no json', '{}', 'null', { name: 'A', phone: '123' }, { name: ' ', phone: '4105550123' }, 'x'.repeat(20001)]) assert.equal(g.post(bad), false, String(bad).slice(0, 20)); assert.equal(g.mails.length + g.rows.length, 0);
  assert.equal(g.post(real({ name: '=HYPERLINK("http://bad.example")\nBcc: x', suspect: ['too fast'] })), true); assert.ok(g.rows[1].every(c => typeof c !== 'string' || !/^\s*[=+\-@]/.test(c))); assert.match(g.mails[0].subject, /^Check first: New estimate request, HYPERLINK/); assert.doesNotMatch(g.mails[0].subject, /\n/);
  assert.equal(google({ to: '' }).post(real()), false);
});
test('the test run by hand works, and says when it did not', () => { const g = google(); g.tryIt(); assert.match(g.mails[0].body, /only a test/); assert.throws(() => google({ to: '' }).tryIt(), /SEND_TO/); assert.throws(() => google({ mailFails: true }).tryIt(), /did not work/); });
