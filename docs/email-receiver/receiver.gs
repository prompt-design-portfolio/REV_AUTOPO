// LEADS BY EMAIL AND STEP COUNTS, for the time until there is a real receiver (docs/lead-receiver.md).
// Paste this into a Google Sheet: Extensions, Apps Script. The steps are in docs/email-receiver/README.md.
// Every request becomes a row in the sheet first, and then an email. Only when both worked does the page say thank you.
// Step counts (docs/measurement.md) go to a sheet of their own, and the sheet called Numbers adds them up.

// Who gets the requests. Fill this in only in Google, never in the copy on GitHub: that one is public.
var SEND_TO = '';

var COLUMNS = ['Received', 'Emailed', 'Name', 'Phone', 'Best time', 'They were told', 'Brief', 'Honor offer through', 'Offer', 'Terms', 'Would fix first', 'Came from', 'Mailing', 'Card', 'Looks like a robot', 'Visit', 'Consent text', 'Sent by the phone at', 'Everything', 'Test'];
var MOST = 20000;      // characters. A real request is far smaller

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = e && e.postData && e.postData.contents || '';
    if (!body || body.length > MOST) return say(false);
    var lead = JSON.parse(body);
    if (lead && lead.step !== undefined) return say(count(lead, lock));
    if (!SEND_TO || !lead || typeof lead.name !== 'string' || !lead.name.trim() || !/^[2-9]\d{9}$/.test(lead.phone)) return say(false);
    lock.waitLock(9000);
    var sheet = leads(), now = new Date();
    if (already(sheet, lead)) return say(true);      // the same tap twice: it is in the sheet, and the email is out
    sheet.appendRow(row(lead, now)); SpreadsheetApp.flush();
    var at = sheet.getLastRow();
    MailApp.sendEmail(letter(lead, now));
    sheet.getRange(at, 2).setValue('yes');
    return say(true);
  } catch (problem) {
    console.error('A request did not get through: ' + (problem && problem.message));      // no name and no number in the log
    return say(false);
  } finally { lock.releaseLock(); }
}

function say(ok) { return ContentService.createTextOutput(JSON.stringify({ ok: ok })).setMimeType(ContentService.MimeType.JSON); }

function leads() {
  var book = SpreadsheetApp.getActiveSpreadsheet(), sheet = book.getSheetByName('Leads');
  if (!sheet) { sheet = book.insertSheet('Leads'); sheet.appendRow(COLUMNS); sheet.setFrozenRows(1); }
  return sheet;
}

// the same person, with nothing changed, whose email went out
function already(sheet, lead) {
  var last = sheet.getLastRow(), from = Math.max(2, last - 49); if (last < 2) return false;
  return sheet.getRange(from, 1, last - from + 1, COLUMNS.length).getValues().some(function (r) {
    return r[1] === 'yes' && lead.visit && String(r[15]) === text(lead.visit) && plain(r[3]) === lead.phone && String(r[2]) === text(lead.name) && String(r[4]) === text(lead.bestTime);
  });
}
function plain(v) { return String(v).replace(/\D/g, ''); }

// what somebody typed is never a formula, and never more than a cell should hold
function text(v) { var s = v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v); return s.replace(/^[\s=+\-@]+/, '').slice(0, 5000); }
// a code or a name that looks like a number or a date stays as it is: the mark in front tells Google Sheets so, and is not shown
function asText(v) { var s = text(v); return s ? "'" + s : ''; }
function list(v) { return Array.isArray(v) ? v.map(text) : []; }
function pretty(phone) { return '(' + phone.slice(0, 3) + ') ' + phone.slice(3, 6) + '-' + phone.slice(6); }

function row(lead, now) {
  return [now, 'not yet', text(lead.name), pretty(lead.phone), text(lead.bestTime), text(lead.callPromise), list(lead.brief).join('\n'), text(lead.honorThrough), text(lead.offer), text(lead.offerTerms), text(lead.concern), text(lead.channel), asText(lead.drop), asText(lead.code),
    list(lead.suspect).join(', '), text(lead.visit), text(lead.consentText), text(lead.submittedAt), text(lead), lead.test === true ? 'yes' : 'no'];
}

function letter(lead, now) {
  var name = text(lead.name).replace(/\s+/g, ' ').slice(0, 80), robot = list(lead.suspect);
  return {
    to: SEND_TO, name: 'Gift page',
    subject: (lead.test === true ? 'TEST, nobody to call: ' : '') + (robot.length ? 'Check first: ' : '') + 'New estimate request, ' + name + ', ' + pretty(lead.phone),
    body: [
      name, pretty(lead.phone), '',
      'They were told: ' + (text(lead.callPromise) || 'We will call you.'),
      'Came in: ' + Utilities.formatDate(now, 'America/New_York', "EEEE, MMMM d 'at' h:mm a") + ' Eastern', '',
      list(lead.brief).join('\n\n'),
      robot.length ? '\nThis may be a robot: ' + robot.join(', ') + '. Look before you call.' : '', '',
      'Everything they sent is in the sheet: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
    ].join('\n')
  };
}

// Run this once by hand, from the bar at the top: Google asks for permission, and a sample request arrives by email.
function tryIt() {
  if (!SEND_TO) throw new Error('Fill in SEND_TO at the top first.');
  var answer = doPost({ postData: { contents: JSON.stringify({ name: 'Sample Person', phone: '4105550123', bestTime: '', callPromise: 'This is only a test.', visit: 'test-' + Date.now(), brief: ['This is a test of the gift page. Nobody needs a call.'], suspect: [] }) } });
  if (answer.getContent() !== '{"ok":true}') throw new Error('It did not work. Open Executions on the left to see why.');
}

/* ---- step counts ---- */
var STEP_COLUMNS = ['Received', 'Step', 'Visit', 'Card', 'Came from', 'Mailing', 'Version', 'Would fix first', 'Without 3D', 'Test', 'Sent by the phone at'];
// the way through the page, in order, and then what people do on the side. In the words of the sheet called Numbers
var WAY = [['arrived', 'Came to the page'], ['opened', 'Opened the box'], ['question_shown', 'Saw the question'], ['question_answered', 'Answered it'], ['key1', 'Earned key 1'], ['key2', 'Earned key 2'], ['key3', 'Earned key 3'], ['unlocked', 'Unlocked the gift'], ['form_opened', 'Opened the form'], ['form_sent', 'Sent a request']];
var ASIDE = [['skipped_to_form', 'Went to the form before the unlock'], ['promise1', 'Saw promise 1'], ['promise2', 'Saw promise 2'], ['promise3', 'Saw promise 3'], ['proof_seen', 'Saw the ratings line or a review'], ['form_error', 'Was asked to correct the form'], ['send_failed', 'Sent, but it did not arrive'], ['call_tapped', 'Tapped the phone number'], ['schedule_tapped', 'Tapped Pick a time'], ['share_tapped', 'Shared it with a neighbor'], ['code_added', 'Typed in a gift code'], ['no_3d', 'Their phone could not show 3D'], ['color_picked', 'Picked a color for the outside'], ['house_seen', 'Saw it on a home'], ['yours_chosen', 'Made it theirs: picked a grid or a color'], ['yours_skipped', 'Skipped Make it yours'], ['people_opened', 'Opened Meet us'], ['rick_played', 'Played Rick'], ['rick_whole', 'Played his whole story'], ['rick_skipped', 'Stopped Rick early'], ['rick_finished', 'Heard Rick to the end'], ['install_opened', 'Opened the installation film'], ['install_finished', 'Watched it to the end'], ['warranty_opened', 'Opened the warranty']];
var CAME = { mail: 'Postcard', email: 'Email', id: 'Informed Delivery', ref: 'Neighbor', direct: 'Direct' };

function count(c, lock) {
  if (typeof c.step !== 'string' || typeof c.visit !== 'string' || !/^[a-z0-9_]{2,30}$/.test(c.step) || !/^[\w-]{8,64}$/.test(c.visit)) return false;
  steps(lock).appendRow([new Date(), c.step, asText(c.visit), asText(c.code).slice(0, 65), text(c.channel).slice(0, 10), asText(c.drop).slice(0, 65), asText(c.variant).slice(0, 65), text(c.concern).slice(0, 20), c.plain === true ? 'yes' : 'no', /^test$/i.test(c.code) ? 'yes' : 'no', text(c.time).slice(0, 30)]);
  return true;
}
// counts wait for nobody, so that they never hold up a request. Only making the sheet, once, does
function steps(lock) {
  var book = SpreadsheetApp.getActiveSpreadsheet(), sheet = book.getSheetByName('Steps');
  if (!sheet) { lock.waitLock(9000); sheet = book.getSheetByName('Steps'); }
  if (!sheet) { sheet = book.insertSheet('Steps'); sheet.appendRow(STEP_COLUMNS); sheet.setFrozenRows(1); }
  return sheet;
}

// One line for each visit: which steps it took, and what is known about it by its last step. Tests are left out
function visits(rows) {
  var all = {};
  rows.forEach(function (r) {
    if (r[9] === 'yes') return;
    var v = all[r[2]] = all[r[2]] || { took: {}, card: '' };
    v.took[r[1]] = true; v.card = String(r[3]) || v.card; v.from = CAME[r[4]] || String(r[4]); v.mailing = String(r[5]) || 'No name'; v.version = String(r[6]) || 'a'; v.first = String(r[7]) || v.first || '';
  });
  return Object.keys(all).map(function (k) { return all[k]; });
}
function groups(all, what) {
  var names = []; all.forEach(function (v) { if (names.indexOf(v[what]) < 0) names.push(v[what]); });
  return names.sort();
}
// The whole sheet called Numbers, as rows. Its columns: everyone, then each way people came, each mailing and each version
function numbers(rows) {
  var all = visits(rows), cuts = [['Everyone', all]];
  [['from', ''], ['mailing', 'Mailing '], ['version', 'Version ']].forEach(function (w) {
    var names = groups(all, w[0]); if (w[0] !== 'from' && names.length < 2) return;
    names.forEach(function (n) { cuts.push([w[1] + n, all.filter(function (v) { return v[w[0]] === n; })]); });
  });
  var having = function (visits, step) { return visits.filter(function (v) { return v.took[step]; }).length; };
  var line = function (s) { return [s[1]].concat(cuts.map(function (c) { return having(c[1], s[0]); })); };
  var share = function (s) { return [s[1]].concat(cuts.map(function (c) { var came = having(c[1], 'arrived'); return came ? Math.round(having(c[1], s[0]) / came * 1000) / 10 : ''; })); };
  var cards = function (visits, step) { var seen = {}; visits.forEach(function (v) { if (v.card && (!step || v.took[step])) seen[v.card] = true; }); return Object.keys(seen).length; };
  var empty = cuts.map(function () { return ''; }), title = function (t) { return [t].concat(cuts.map(function (c) { return c[0]; })); };
  var out = [title('Visits')].concat(WAY.map(line), [[''].concat(empty), title('Out of 100 who came')], WAY.map(share), [[''].concat(empty), title('On the side, in visits')], ASIDE.map(line),
    [[''].concat(empty), title('Homes, by the code on the card'), ['Homes that came'].concat(cuts.map(function (c) { return cards(c[1]); })), ['Homes that sent a request'].concat(cuts.map(function (c) { return cards(c[1], 'form_sent'); })),
      [''].concat(empty), title('Sent a request, by what they would fix first')], groups(all, 'first').map(function (f) {
      return [f || 'No answer'].concat(cuts.map(function (c) { var these = c[1].filter(function (v) { return (v.first || '') === f; }); return having(these, 'form_sent') + ' of ' + these.length; }));
    }));
  return out;
}
function update() {
  var book = SpreadsheetApp.getActiveSpreadsheet(), from = book.getSheetByName('Steps'); if (!from || from.getLastRow() < 2) return;
  var rows = numbers(from.getRange(2, 1, from.getLastRow() - 1, STEP_COLUMNS.length).getValues()), sheet = book.getSheetByName('Numbers') || book.insertSheet('Numbers');
  sheet.clear(); sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows); sheet.setFrozenRows(1); sheet.setFrozenColumns(1);
}
// the numbers are fresh each time the sheet is opened, and from the menu while it is open
function onOpen() { SpreadsheetApp.getUi().createMenu('Gift page').addItem('Update the numbers', 'update').addToUi(); update(); }
