import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.mjs';

const it = (o) => L.cleanItem({ id: 'a', title: 'x', date: '2026-12-23', ...o });
const doc = (o) => L.cleanDoc(o);

test('a plan made in one zone shows in the zone of the device', () => {
  const m = it({ kind: 'meeting', time: '15:00', tz: 'Europe/London' });
  assert.deepEqual(L.shift(m, m.date, 'Asia/Kolkata'), { date: '2026-12-23', time: '20:30' });
  assert.deepEqual(L.shift(m, m.date, 'Asia/Tokyo'), { date: '2026-12-24', time: '00:00' });
  assert.equal(L.itemsOn([m], '2026-12-24', 'Asia/Tokyo')[0].time, '00:00');
  assert.equal(L.itemsOn([m], '2026-12-23', 'Asia/Tokyo').length, 0);
});
test('untimed plans stay on their day everywhere', () => {
  assert.equal(L.itemsOn([it({ tz: 'Asia/Tokyo' })], '2026-12-23', 'America/New_York').length, 1);
});
test('repeats follow the clock changes of their own zone', () => {
  const m = it({ kind: 'meeting', time: '09:00', tz: 'America/New_York', date: '2027-03-01', repeat: 'weekly' });
  const at = (d) => L.itemsOn([m], d, 'Europe/London')[0].time;
  assert.deepEqual([at('2027-03-08'), at('2027-03-15'), at('2027-03-29')], ['14:00', '13:00', '14:00']);
  const late = it({ kind: 'meeting', time: '20:00', tz: 'America/New_York', repeat: 'weekly' });
  const hit = L.itemsOn([late], '2026-12-31', 'Asia/Kolkata')[0];
  assert.deepEqual([hit.time, hit.occ], ['06:30', '2026-12-30']);
});
test('a wall time and its instant agree around clock changes', () => {
  for (const [d, t] of [['2027-03-14', '01:59'], ['2027-03-14', '03:00'], ['2027-11-07', '03:00']])
    assert.deepEqual(L.wallAt(L.instant(d, t, 'America/New_York'), 'America/New_York'), { date: d, time: t });
});
test('changes to different things on two devices are all kept', () => {
  const base = doc({ items: [it(), it({ id: 'b' })], habits: [{ id: 'h', name: 'Run', days: { '2026-12-21': true } }] });
  const mine = doc({ ...base, items: [it({ title: 'renamed' }), it({ id: 'b' }), it({ id: 'c' })], habits: [{ id: 'h', name: 'Run', days: { '2026-12-21': true, '2026-12-22': true } }] });
  const theirs = doc({ ...base, items: [it({ status: 'done' }), it({ id: 'd' })], habits: [{ id: 'h', name: 'Run', days: { '2026-12-23': true } }] });
  const m = L.mergeDocs(base, mine, theirs), a = m.items.find((i) => i.id === 'a');
  assert.deepEqual([a.title, a.status], ['renamed', 'done']);
  assert.deepEqual(m.items.map((i) => i.id).sort(), ['a', 'c', 'd']); // b deleted there, untouched here
  assert.deepEqual(Object.keys(m.habits[0].days).sort(), ['2026-12-22', '2026-12-23']);
});
test('an edit beats a delete', () => {
  const base = doc({ items: [it()] }), gone = doc({}), edit = doc({ items: [it({ title: 'y' })] });
  assert.equal(L.mergeDocs(base, gone, edit).items[0].title, 'y');
  assert.equal(L.mergeDocs(base, edit, gone).items[0].title, 'y');
  assert.equal(L.mergeDocs(base, gone, base).items.length, 0);
});
test('date, time and zone move together', () => {
  const b = it({ time: '09:00', tz: 'Europe/London' });
  const m = L.mergeRecord(b, { ...b, title: 'm' }, { ...b, date: '2026-12-25', time: '10:00', tz: 'Asia/Tokyo' });
  assert.deepEqual([m.title, m.date, m.time, m.tz], ['m', '2026-12-25', '10:00', 'Asia/Tokyo']);
  const n = L.mergeRecord(b, { ...b, time: '11:00' }, { ...b, date: '2026-12-25', tz: 'Asia/Tokyo' });
  assert.deepEqual([n.date, n.time, n.tz], ['2026-12-23', '11:00', 'Europe/London']);
});
test('both versions of a note survive', () => {
  const n = (s) => doc({ notes: s ? { '2026-12-23': s } : {} });
  assert.equal(L.mergeDocs(n('a'), n('a b'), n('a c')).notes['2026-12-23'], 'a b\na c');
  assert.equal(L.mergeDocs(n('a'), n(''), n('a c')).notes['2026-12-23'], 'a c');
});
test('finishing the same repeating task on two devices queues it once', () => {
  const base = doc({ items: [it({ repeat: 'daily' })] });
  const done = () => doc({ items: L.setStatus(base.items, 'a', 'done', '2026-12-23') });
  assert.equal(L.mergeDocs(base, done(), done()).items.length, 2);
  const again = L.setStatus(done().items, 'a_20261224', 'done', '2026-12-24');
  assert.deepEqual(again.map((i) => i.id), ['a', 'a_20261224', 'a_20261225']);
});
test('samples and device settings never leave the device; order does not matter', () => {
  const d = doc({ items: [it({ sample: true }), it({ id: 'b' }), it({ id: 'c' })], remind: true });
  assert.deepEqual([d.items.length, 'remind' in d], [2, false]);
  assert.ok(L.sameDoc(d, { ...d, items: [...d.items].reverse() }));
});
test('zones use their short names, following summer time', () => {
  const winter = Date.UTC(2026, 11, 23), summer = Date.UTC(2026, 6, 1), z = (tz, ms = winter) => L.zoneName(tz, ms);
  assert.deepEqual(['Asia/Calcutta', 'Asia/Kolkata', 'Europe/London', 'America/New_York', 'Asia/Tokyo', 'UTC', 'Asia/Kathmandu'].map((t) => z(t)), ['IST', 'IST', 'GMT', 'EST', 'JST', 'UTC', 'GMT+5:45']);
  assert.deepEqual([z('Europe/London', summer), z('America/New_York', summer)], ['BST', 'EDT']);
});
