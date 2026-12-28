// LEADS BY EMAIL, for the time until there is a real receiver (docs/lead-receiver.md).
// Paste this into a Google Sheet: Extensions, Apps Script. The steps are in docs/email-receiver/README.md.
// Every request becomes a row in the sheet first, and then an email. Only when both worked does the page say thank you.

// Who gets the requests. Fill this in only in Google, never in the copy on GitHub: that one is public.
var SEND_TO = '';

var COLUMNS = ['Received', 'Emailed', 'Name', 'Phone', 'Best time', 'They were told', 'Brief', 'Honor offer through', 'Offer', 'Terms', 'Would fix first', 'Came from', 'Mailing', 'Card', 'Looks like a robot', 'Visit', 'Consent text', 'Sent by the phone at', 'Everything'];
var MOST = 20000;      // characters. A real request is far smaller

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = e && e.postData && e.postData.contents || '';
    if (!SEND_TO || !body || body.length > MOST) return say(false);
    var lead = JSON.parse(body);
    if (!lead || typeof lead.name !== 'string' || !lead.name.trim() || !/^[2-9]\d{9}$/.test(lead.phone)) return say(false);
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
function list(v) { return Array.isArray(v) ? v.map(text) : []; }
function pretty(phone) { return '(' + phone.slice(0, 3) + ') ' + phone.slice(3, 6) + '-' + phone.slice(6); }

function row(lead, now) {
  return [now, 'not yet', text(lead.name), pretty(lead.phone), text(lead.bestTime), text(lead.callPromise), list(lead.brief).join('\n'), text(lead.honorThrough), text(lead.offer), text(lead.offerTerms), text(lead.concern), text(lead.channel), text(lead.drop), text(lead.code),
    list(lead.suspect).join(', '), text(lead.visit), text(lead.consentText), text(lead.submittedAt), text(lead)];
}

function letter(lead, now) {
  var name = text(lead.name).replace(/\s+/g, ' ').slice(0, 80), robot = list(lead.suspect);
  return {
    to: SEND_TO, name: 'Gift page',
    subject: (robot.length ? 'Check first: ' : '') + 'New estimate request, ' + name + ', ' + pretty(lead.phone),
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
