import test from 'node:test';
import assert from 'node:assert/strict';
import { problems } from './check-staged.mjs';
const one = (file, text = '') => problems([file], () => text);
// built from pieces so that this file passes the check itself
const phone = ['410', '867', '1234'].join('-'), mail = ['jane.doe', 'homeowner-mail.com'].join('@');

test('data files are refused by name', () => {
  for (const f of ['tools/split/list.csv', 'x/Homes.XLSX', 'codes.txt', 'tools/gift-qr/codes-b.txt', 'leads-january.json', 'a/assignment.json', '.env', 'tools/score/list.csv'])
    assert.equal(one(f).length, 1, f);
});
test('made-up sample rows are allowed only in a sample folder', () => {
  assert.deepEqual(one('tools/split/sample/sample-homes.csv', 'code,county\nABC,Howard'), []);
  assert.equal(one('tools/split/sample/homes.csv').length, 1);
});
test('a real-looking phone number, email address or key is refused, even in a sample', () => {
  assert.equal(one('tools/split/sample/sample-homes.csv', phone).length, 1);
  assert.equal(one('docs/x.md', `Call ${phone}`).length, 1);
  assert.equal(one('docs/x.md', mail).length, 1);
  assert.equal(one('js/x.js', 'AKIA' + 'ABCDEFGHIJKLMNOP').length, 1);
});
test('the company line, 555 test numbers and example addresses are fine', () => {
  assert.deepEqual(one('docs/x.md', '(301) 450-6862, 410-555-0123, someone@example.com'), []);
});
