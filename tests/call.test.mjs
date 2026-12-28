// The promise to call, by the hour in Maryland, and the offer that is good for a number of days.
import test from 'node:test';
import assert from 'node:assert/strict';
import { whenWeCall } from '../tc-309937929a42/js/call.js';
import { lead } from '../tc-309937929a42/js/lead.js';
import { visit, openBox, shows, load, finish, LIVE } from './site.mjs';
test.after(finish);

const config = (await load('js/config.js')).default, hours = config.callHours, now10 = "We'll call you within 10 minutes.", words = { promise: now10, later: "We'll call you {when}.", picked: "We'll call you in the {time}.", hours };
const at = (when, more = {}) => whenWeCall({ ...words, ...more, now: new Date(when) }).replace(/\u00a0/g, ' '), run = (name, t, body) => t.test(name, body);
const text = (page, where) => page.locator(where).evaluate(el => el.innerText.trim().replace(/\s+/g, ' '));

test('the settings are what Corey gave', () => { assert.equal(config.callPromise, now10); assert.equal(config.phone, '(240) 981-5701'); assert.equal(config.offerDays, 30); assert.equal(config.offerExpires, ''); });
test('ten minutes only while somebody is there', () => {
  for (const [when, said] of [
    ['2030-01-14T12:59:00Z', "We'll call you today after 8 AM."], ['2030-01-14T13:00:00Z', now10], ['2030-01-14T23:50:00Z', now10], ['2030-01-14T23:51:00Z', "We'll call you tomorrow after 8 AM."], ['2030-01-15T04:59:00Z', "We'll call you tomorrow after 8 AM."], ['2030-01-15T05:01:00Z', "We'll call you today after 8 AM."],
    ['2030-01-19T21:50:00Z', now10], ['2030-01-19T22:30:00Z', "We'll call you tomorrow after 9 AM."], ['2030-01-20T13:30:00Z', "We'll call you today after 9 AM."], ['2030-01-20T23:00:00Z', "We'll call you tomorrow after 8 AM."],
    ['2030-07-15T12:00:00Z', now10], ['2030-07-15T11:59:00Z', "We'll call you today after 8 AM."]      // summer time
  ]) assert.equal(at(when), said, when);
});
test('holidays, closed days and hours with a mistake in them', () => {
  const h = { ...hours, closed: ['2030-12-25'] }; assert.equal(at('2030-12-25T15:00:00Z', { hours: h }), "We'll call you tomorrow after 8 AM."); assert.equal(at('2030-12-25T01:00:00Z', { hours: h }), "We'll call you on Thursday after 8 AM.");
  assert.equal(at('2030-01-14T15:00:00Z', { hours: { wed: ['8:30', '17:00'] } }), "We'll call you on Wednesday after 8:30 AM."); for (const bad of [{}, { mon: 'all day' }, { mon: ['19:00', '8:00'] }, { mon: ['8', '25:00'] }]) assert.equal(at('2030-01-14T15:00:00Z', { hours: bad }), '');
  assert.equal(at('2030-01-14T03:00:00Z', { later: '' }), '', 'no words for it: nothing is promised'); assert.equal(at('2030-01-14T03:00:00Z', { hours: null }), now10); assert.equal(at('2030-01-14T15:00:00Z', { promise: '' }), '');
});
test('who picks the part of the day it already is keeps the ten minutes', () => {
  for (const [when, time, said] of [
    ['2030-01-14T15:10:00Z', 'Morning', now10], ['2030-01-14T16:59:00Z', 'Morning', now10], ['2030-01-14T17:00:00Z', 'Morning', "We'll call you in the morning."], ['2030-01-14T12:30:00Z', 'Morning', "We'll call you in the morning."],      // half past seven: nobody is there yet
    ['2030-01-14T17:00:00Z', 'Afternoon', now10], ['2030-01-14T15:10:00Z', 'Afternoon', "We'll call you in the afternoon."], ['2030-01-14T22:00:00Z', 'Afternoon', "We'll call you in the afternoon."],
    ['2030-01-14T22:00:00Z', 'Evening', now10], ['2030-01-14T23:51:00Z', 'Evening', "We'll call you in the evening."], ['2030-01-19T22:30:00Z', 'Evening', "We'll call you in the evening."]      // about to close, and closed
  ]) assert.equal(at(when, { time }), said, `${when} ${time}`);
  assert.equal(at('2030-01-14T15:10:00Z', { time: 'Morning', hours: null }), "We'll call you in the morning.", 'without hours nobody knows'); assert.equal(at('2030-01-14T15:10:00Z', { time: 'Morning', picked: '' }), now10);
});
test('who picks another time is not told ten minutes', () => { assert.equal(at('2030-01-14T15:00:00Z', { time: 'Evening' }), "We'll call you in the evening."); assert.equal(at('2030-01-14T15:00:00Z', { time: 'Evening', picked: '' }), ''); assert.equal(at('2030-01-14T15:00:00Z', { time: 'Evening', promise: '' }), ''); });
test('the last day to honor is counted in Maryland', () => {
  const l = (now, days) => lead({ typed: { suspect: [] }, seen: { tried: [], promises: [] }, link: {}, shown: { offer: 'X.', days }, now: new Date(now) });
  assert.equal(l('2030-01-15T14:00:00Z', 30).honorThrough, '2030-02-14'); assert.equal(l('2030-01-16T03:00:00Z', 30).honorThrough, '2030-02-14', 'still the 15th there'); assert.equal(l('2030-01-15T14:00:00Z', 0).honorThrough, ''); assert.ok(l('2030-01-15T14:00:00Z', 30).brief.some(b => b.endsWith('Honor it through February 14, 2030.')));
});

const always = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, ['0:00', '23:59']])), days = { ...LIVE, offerExpires: '', offerDays: 30, callPromise: now10, callHours: always };
// a Monday in Maryland, ten past ten in the morning
const morning = () => { const Real = Date, gap = new Real('2030-01-14T15:10:00Z') - Real.now(); window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + gap); } static now() { return Real.now() + gap; } }; };
const toForm = async page => { await openBox(page); await page.click('#shortcut'); await page.waitForTimeout(400); }, type = async page => { await page.fill('#f-name', 'Test Person'); await page.fill('#f-phone', '4105550123'); };
test('on the page', { concurrency: 4 }, async t => {
  await Promise.all([
    run('30 days is limit enough to go live. It is said with the terms and on the thank-you screen, and sent along', t, async () => {
      const { page, sent, trouble, close } = await visit({ words: 'approved', calm: true, settings: days }); assert.equal(await shows(page, '#banner'), false); await toForm(page); assert.equal(await text(page, '#f-terms'), 'Terms for the test. Good for 30 days after you claim it.');
      await type(page); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 15000 }); assert.equal(await text(page, '#th-limit'), 'Your offer is good for 30 days from today.'); assert.match(await text(page, '#th-promise'), /^We'll call you /);
      assert.match(sent[0].offer, /Good for 30 days after you claim it\.$/); assert.match(sent[0].honorThrough, /^20\d\d-\d\d-\d\d$/); assert.match(sent[0].callPromise, /^We'll call you/); assert.equal(await page.evaluate(() => /\b20[2-9]\d\b/.test(document.body.innerText)), false, 'no date anywhere'); assert.deepEqual(trouble, []); await close();
    }),
    run('without words for the limit, or without a limit, it stays a preview', t, async () => {
      for (const [settings, copy] of [[days, { limit: { line: 'TO BE CONFIRMED: Good for {days} days after you claim it.' } }], [days, { limit: null }], [{ ...days, offerDays: 0 }, {}], [{ ...days, offerDays: '30' }, {}]]) { const { page, close } = await visit({ words: 'approved', calm: true, settings, copy }); assert.equal(await shows(page, '#banner'), true); await close(); }
    }),
    run('a date takes its place', t, async () => { const { page, close } = await visit({ words: 'approved', calm: true, settings: { ...days, offerExpires: '2090-01-31' } }); await toForm(page); assert.match(await text(page, '#f-terms'), /Offer ends January 31, 2090\.$/); assert.doesNotMatch(await text(page, '#f-terms'), /30 days/); await close(); }),
    run('the promise follows the time they pick, and stays when that is now', t, async () => {
      const { page, sent, close } = await visit({ words: 'approved', calm: true, settings: { ...days, callHours: hours }, before: morning }); await toForm(page); const said = () => text(page, '#f-promise'), pick = n => page.click(`#times button:nth-child(${n})`);
      assert.equal(await said(), now10); await pick(3); assert.equal(await said(), "We'll call you in the evening."); await pick(3); assert.equal(await said(), now10); await pick(1); assert.equal(await said(), now10, 'ten in the morning, and they picked the morning');
      await type(page); await page.click('#send'); await page.waitForSelector('#thanks:visible', { timeout: 15000 }); assert.equal(await text(page, '#th-promise'), now10); assert.equal(sent[0].callPromise.replace(/\u00a0/g, ' '), now10); assert.equal(sent[0].bestTime, 'Morning'); await close();
    }),
    ...[[true, 'thanks'], [false, 'error']].map(([ok, ends]) => run(`a Google script that says ok: ${ok}`, t, async () => {
      const { page, close } = await visit({ words: 'approved', calm: true, settings: { ...days, leadEndpoint: 'https://script.google.com/macros/s/test/exec' } }), got = [];
      await page.route('https://script.google.com/**', r => { got.push([r.request().method(), r.request().headers()['content-type'], r.request().postData()]); return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok }) }); });
      await toForm(page); await type(page); await page.click('#send'); if (ok) await page.waitForSelector('#thanks:visible', { timeout: 15000 }); else { await page.waitForFunction(() => /couldn't confirm/.test(document.querySelector('#e-form').textContent), null, { timeout: 15000 }); assert.equal(await page.inputValue('#f-name'), 'Test Person'); }
      assert.equal(got.length, 1); assert.equal(got[0][0], 'POST'); assert.match(got[0][1], /^text\/plain/); assert.equal(JSON.parse(got[0][2]).phone, '4105550123'); await close();
    }))
  ]);
});
