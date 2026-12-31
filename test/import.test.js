import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBulk, parseLine, maskPhones } from '../public/import.js';
import worker from '../worker/index.js';

const now = new Date(2026, 11, 30);
const pick = p => p && [p.name, p.type, p.day, p.month, p.year, p.phone, p.group];

test('common line formats', () => {
  assert.deepEqual(pick(parseLine('Ravi Kumar - 12/03/2004 - 98765 43210', '', now)), ['Ravi Kumar', 'birthday', 12, 3, 2004, '98765 43210', '']);
  assert.deepEqual(pick(parseLine("1. priya's birthday: 5th June", '', now)), ['Priya', 'birthday', 5, 6, null, '', '']);
  assert.deepEqual(pick(parseLine('Kiran, March 9, 1999, work', '', now)), ['Kiran', 'birthday', 9, 3, 1999, '', 'Work']);
  assert.deepEqual(pick(parseLine('Amma 09-01-78', '', now)), ['Amma', 'birthday', 9, 1, 1978, '', 'Family']);
  assert.deepEqual(pick(parseLine('Sai wedding 2019-01-22 +91 9876543210', '', now)), ['Sai', 'anniversary', 22, 1, 2019, '+91 9876543210', '']);
});
test('a year next to a phone number stays separate', () => {
  assert.deepEqual(pick(parseLine('Nanna 14 Aug 1974 9000000001', '', now)), ['Nanna', 'birthday', 14, 8, 1974, '9000000001', 'Family']);
  assert.deepEqual(pick(parseLine('Sai 05/02/2003 91 98765 43210.', '', now)), ['Sai', 'birthday', 5, 2, 2003, '91 98765 43210', '']);
  assert.equal(maskPhones('born 1974 9000000001').masked, 'born 1974 PH0');
});
test('headings, tables, contact files', () => {
  assert.equal(parseBulk('Family:\nMeena 4 Feb', now).people[0].group, 'Family');
  const t = parseBulk('Name,DOB,Phone,Group\n"Rao, K",01/02/2000,9876543210,friends', now).people[0];
  assert.deepEqual(pick(t), ['Rao, K', 'birthday', 1, 2, 2000, '9876543210', 'Friends']);
  const v = parseBulk('BEGIN:VCARD\nFN:Anu\nBDAY:--0704\nTEL;TYPE=CELL:+919000000000\nEND:VCARD', now).people[0];
  assert.deepEqual(pick(v), ['Anu', 'birthday', 4, 7, null, '+919000000000', '']);
});
test('unsure or impossible lines are left for the assistant', () => {
  const r = parseBulk('my roommate Teja was born on the 3rd of May and his number is 9876543210\nBad 31/02/2000\nno date here', now);
  assert.equal(r.people.length, 0);
  assert.equal(r.rest.length, 3);
});
test('phone numbers are masked, dates are not', () => {
  const { masked, phones } = maskPhones('Teja 03-05-2004 ph 98765 43210');
  assert.equal(masked, 'Teja 03-05-2004 ph PH0');
  assert.deepEqual(phones, ['98765 43210']);
});
test('parse endpoint: same origin only', async () => {
  const env = { AI: { run: async () => ({ response: { people: [{ name: 'Teja', type: 'birthday', day: 3, month: 5 }] } }) } };
  const ask = origin => worker.fetch(new Request('https://x/api/parse', { method: 'POST', headers: { origin }, body: JSON.stringify({ text: 'Teja' }) }), env);
  assert.equal((await ask('https://evil.example')).status, 403);
  assert.equal((await (await ask('https://x')).json()).people[0].name, 'Teja');
});
