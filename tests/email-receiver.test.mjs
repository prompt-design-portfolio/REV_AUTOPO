// The script for a Google Sheet, run against stand-ins for Google's own parts. It has not run at Google itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { lead } from '../tc-309937929a42/js/lead.js';

const code = fs.readFileSync(new URL('../docs/email-receiver/receiver.gs', import.meta.url), 'utf8');
function google({ to = 'leads@example.com', mailFails = false } = {}) {
  const mails = [], logs = [], g = { mailFails, mails, logs, sheets: {}, menu: [] }; let held = 0;
  // what looks like a number turns into one, unless a mark in front says that it is text
  const cell = v => (typeof v !== 'string' ? v : v[0] === "'" ? v.slice(1) : /^\d[\d.]*(e\d+)?$/i.test(v) ? Number(v) : v);
  const paper = rows => ({    rows, appendRow: r => rows.push(Array.from(r, v => cell(v))), setFrozenRows() {}, setFrozenColumns() {}, clear() { rows.length = 0; }, getLastRow: () => rows.length,
    getRange: (r, c, h = 1, w = 1) => ({ setValue: v => { rows[r - 1][c - 1] = v; }, getValues: () => rows.slice(r - 1, r - 1 + h).map(x => x.slice(c - 1, c - 1 + w)), setValues: v => { assert.equal(v.length, h); v.forEach((x, i) => { assert.equal(x.length, w, x[0]); rows[r - 1 + i] = [...x]; }); } })
  });
  Object.defineProperty(g, 'rows', { get: () => (g.sheets.Leads ? g.sheets.Leads.rows : []) });
  const world = {
    console: { error: m => logs.push(m) }, LockService: { getScriptLock: () => ({ waitLock() { held++; }, releaseLock() { held = 0; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType() { return this; }, getContent: () => t }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: n => g.sheets[n] || null, insertSheet: n => (g.sheets[n] = paper([])), getUrl: () => 'https://sheet.example' }), getUi: () => ({ createMenu: () => ({ addItem(...a) { g.menu.push(a); return this; }, addToUi() {} }) }) },
    MailApp: { sendEmail: m => { if (g.mailFails) throw new Error('quota'); mails.push(m); } }, Utilities: { formatDate: () => 'Monday' }
  };
  vm.createContext(world); vm.runInContext(code + `\nSEND_TO = ${JSON.stringify(to)};`, world);
  g.post = body => JSON.parse(world.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent()).ok; g.tryIt = () => world.tryIt(); g.open = () => world.onOpen(); g.knows = JSON.parse(vm.runInContext('JSON.stringify(WAY.concat(ASIDE))', world)); g.held = () => held; return g;
}
const real = (typed = {}, test = false) => lead({ typed: { name: 'Sample Person', phone: '4105550123', bestTime: '', suspect: [], ...typed }, seen: { concern: 'drafts', concernLabel: 'Drafts and cold rooms', tried: ['seal'], promises: ['comfort'], visit: 'v-1', seconds: 40 }, link: { code: '7E4223', channel: 'mail', drop: '2027-01', variant: 'a', test }, shown: { version: '2.4', consent: 'Consent words.', offer: 'Gift price $1,400 a window.', terms: 'Terms.', promise: "We'll call you within 10 minutes.", days: 30, opener: 'Which room is the coldest?' }, now: new Date('2030-01-15T14:03:22.418Z') });

test('the copy in the public repository has no address in it', () => { assert.match(code, /^var SEND_TO = '';$/m); assert.doesNotMatch(code, /[\w.]+@[\w]+\.\w/); });
test('a request becomes a row and an email that can be acted on', () => {
  const g = google(); assert.equal(g.post(real()), true); assert.equal(g.rows.length, 2); assert.equal(g.rows[0].length, g.rows[1].length); assert.equal(g.rows[1][1], 'yes'); assert.equal(g.held(), 0);
  const [m] = g.mails; assert.equal(m.to, 'leads@example.com'); assert.equal(m.subject, 'New estimate request, Sample Person, (410) 555-0123');
  for (const w of ['(410) 555-0123', "They were told: We'll call you within 10 minutes.", 'drafts and cold rooms', 'Honor it through February 14, 2030.', 'Which room is the coldest?', 'https://sheet.example']) assert.ok(m.body.includes(w), w);
  assert.equal(m.body.split('They were told').length, 2, 'said once'); assert.equal(m.body.split('10 minutes').length, 2);
  for (const w of ['Consent words.', '2030-02-14', '7E4223', '2027-01', 'v-1', 'no']) assert.ok(g.rows[1].includes(w), w);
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

/* ---- step counts ---- */
const beat = (step, visit, more = {}) => ({ step, code: '', visit: visit.padEnd(8, '0'), time: '2030-01-15T14:03:22.418Z', variant: 'a', channel: 'direct', drop: '', concern: '', plain: false, ...more });
test('a request marked as a test says so in the subject and the sheet', () => {
  const g = google(); g.post(real({}, true)); assert.match(g.mails[0].subject, /^TEST, nobody to call: New estimate/); assert.match(g.mails[0].body, /THIS IS A TEST\. Nobody needs a call\./); assert.equal(g.rows[1].at(-1), 'yes');
});
test('it knows every step the page can count', () => {
  const page = fs.readFileSync(new URL('../tc-309937929a42/js/events.js', import.meta.url), 'utf8').match(/STEPS = \[([^\]]+)\]/)[1].match(/[a-z_0-9]+(?=')/g);
  assert.deepEqual(google().knows.map(k => k[0]).sort(), [...page].sort());
});
test('counts go to their own sheet, send no email, and need no address', () => {
  const g = google({ to: '' }); assert.equal(g.post(beat('arrived', 'one', { code: '7E4223', channel: 'mail', drop: '2027-01', variant: 'b', concern: 'noise', plain: true })), true);
  assert.equal(g.mails.length, 0); assert.equal(g.sheets.Leads, undefined); assert.equal(g.held(), 0); assert.deepEqual(g.sheets.Steps.rows[1].slice(1), ['arrived', 'one00000', '7E4223', 'mail', '2027-01', 'b', 'noise', 'yes', 'no', '2030-01-15T14:03:22.418Z']); assert.equal(g.sheets.Steps.rows[0].length, g.sheets.Steps.rows[1].length);
  for (const bad of [beat('=HYPERLINK', 'one'), beat('x y', 'one'), { step: 'arrived' }, beat('arrived', '=1+1+1+1'), { step: 1 }]) assert.equal(g.post(bad), false); assert.equal(g.sheets.Steps.rows.length, 2);
});
test('the numbers: visits, shares, homes and answers, with tests left out', () => {
  const g = google(); g.open(); assert.equal(g.sheets.Numbers, undefined, 'nothing to add up yet');
  const go = (visit, steps, more) => steps.forEach(s => g.post(beat(s, visit, more)));
  go('a', ['arrived', 'opened', 'opened', 'form_sent'], { code: 'K7', channel: 'mail', drop: 'spring1', concern: 'noise' }); go('b', ['arrived', 'opened'], { code: 'K7', channel: 'mail', drop: 'spring1' });
  go('c', ['arrived'], {}); go('c', ['code_added', 'opened'], { code: 'M3', channel: 'mail' });      // came by hand, and typed the code in
  go('d', ['arrived', 'opened', 'call_tapped'], { channel: 'email', drop: 'spring2', variant: 'b', concern: 'looking' }); go('t', ['arrived', 'form_sent'], { code: 'test', channel: 'mail' });
  g.open(); const n = g.sheets.Numbers.rows, find = (what, after = 'Visits') => n.slice(n.findIndex(r => r[0] === after)).find(r => r[0] === what);
  assert.deepEqual(n[0], ['Visits', 'Everyone', 'Email', 'Postcard', 'Mailing No name', 'Mailing spring1', 'Mailing spring2', 'Version a', 'Version b']);
  assert.deepEqual(find('Came to the page').slice(1), [4, 1, 3, 1, 2, 1, 3, 1]); assert.deepEqual(find('Opened the box').slice(1, 4), [4, 1, 3]); assert.deepEqual(find('Sent a request').slice(1, 4), [1, 0, 1]);
  assert.deepEqual(find('Sent a request', 'Out of 100 who came').slice(1, 4), [25, 0, 33.3]); assert.deepEqual(find('Tapped the phone number').slice(1, 4), [1, 1, 0]);
  assert.deepEqual(find('Homes that came').slice(1, 4), [2, 0, 2]); assert.deepEqual(find('Homes that sent a request').slice(1, 4), [1, 0, 1]); assert.deepEqual(find('noise').slice(1, 4), ['1 of 1', '0 of 0', '1 of 1']); assert.equal(find('No answer')[1], '0 of 2');
  g.open(); assert.equal(g.sheets.Numbers.rows.length, n.length, 'adding up again changes nothing'); assert.deepEqual(g.menu[0], ['Update the numbers', 'update']);
});
