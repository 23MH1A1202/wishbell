import test from 'node:test';
import assert from 'node:assert/strict';
import { nextOccurrence, daysUntil, milestone, buildReminders, waNumber, toICS } from '../public/dates.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const ymd = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()];
const p = (month, day, year = 2004, extra = {}) => ({ id: 'a', name: 'Ravi', type: 'birthday', month, day, year, ...extra });

test('today counts as 0, yesterday rolls to next year', () => {
  assert.equal(daysUntil(nextOccurrence(p(12, 26), at(2026, 12, 26, 23)), at(2026, 12, 26, 23)), 0);
  assert.deepEqual(ymd(nextOccurrence(p(12, 25), at(2026, 12, 26))), [2027, 12, 25]);
});
test('new year birthday is reminded on 31 December with the right age', () => {
  const [eve] = buildReminders([p(1, 1)], '09:00', at(2026, 12, 26));
  assert.deepEqual(ymd(new Date(eve.at)), [2026, 12, 31]);
  assert.match(eve.title, /^Tomorrow: Ravi's birthday/);
  assert.match(eve.body, /turns 23/);
});
test('29 February', () => {
  assert.deepEqual(ymd(nextOccurrence(p(2, 29), at(2027, 1, 1))), [2027, 2, 28]);
  assert.deepEqual(ymd(nextOccurrence(p(2, 29), at(2028, 1, 1))), [2028, 2, 29]);
});
test('added after the reminder time on the eve: still delivered that day', () => {
  const now = at(2026, 12, 26, 21);
  const [first] = buildReminders([p(12, 27)], '09:00', now);
  assert.ok(first.at < now.getTime() && first.expires > now.getTime());
  assert.match(first.tag, /:eve$/);
});
test('ordinals and unknown year', () => {
  assert.equal(milestone(p(5, 5, 2015, { type: 'anniversary' }), at(2027, 5, 5)), '12th anniversary');
  assert.equal(milestone(p(5, 5, null), at(2027, 5, 5)), '');
});
test('WhatsApp numbers', () => {
  for (const s of ['98765 43210', '098765-43210', '+91 98765 43210', '919876543210']) assert.equal(waNumber(s), '919876543210');
});
test('calendar rules around February', () => {
  assert.match(toICS([p(3, 1)], '09:00', at(2026, 12, 26)), /BYMONTH=2;BYMONTHDAY=-1/);
  assert.match(toICS([p(2, 29)], '09:00', at(2026, 12, 26)), /BYMONTH=2;BYMONTHDAY=-2/);
});
