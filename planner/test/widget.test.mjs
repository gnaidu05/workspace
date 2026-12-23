import test from 'node:test';
import assert from 'node:assert/strict';
import { createWidget, createdAt, feed } from '../server/widget.mjs';

const KEY = 'k'.repeat(43), now = Date.parse('2026-12-23T12:00:00Z'), id = (iso) => Date.parse(iso).toString(36) + 'abc123';
const M = (o) => ({ id: 'm1', kind: 'meeting', title: 'Call', date: '2026-12-24', time: '10:00', tz: 'Asia/Kolkata', notes: 'private', place: 'https://meet.example/x', ...o });
const starts = (...items) => feed({ items }, now).meetings.map((m) => m.start);

test('only the key opens it, and the account is fixed', async () => {
  const asked = [], read = async (t, p) => { asked.push([t, p]); return [{ doc: JSON.stringify({ items: [{ id: 't1', kind: 'task', title: 'A' }] }) }]; };
  const get = (h, k) => h(new Request(`https://x/api/widget/${k}`)), h = createWidget({ key: KEY, userId: 'me', read });
  for (const k of ['', 'x', KEY + 'k', KEY.slice(1), '%', 'undefined']) assert.equal((await get(h, k)).status, 404, k);
  for (const key of [undefined, '', 'short']) assert.equal((await get(createWidget({ key, userId: 'me', read }), key ?? 'undefined')).status, 404);
  assert.equal(asked.length, 0);
  const r = await get(h, KEY); assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await r.json(), { meetings: [], tasks: [{ id: 't1', title: 'A' }] });
  assert.deepEqual(asked, [['SELECT doc FROM plans WHERE user_id = $1', ['me']]]);
  assert.equal((await get(createWidget({ key: KEY, read }), KEY)).status, 503);
});
test('only the asked-for fields, open tasks and coming meetings', () => {
  const mid = id('2026-12-20T09:30:00Z');
  assert.deepEqual(feed({ items: [M({ id: mid }), M({ id: 'old', date: '2026-12-22' }), { id: 'a', kind: 'task', title: 'Open', notes: 'n', date: '2026-12-01' }, { id: 'b', kind: 'task', title: 'Going', status: 'ongoing' }, { id: 'c', kind: 'task', title: 'Done', status: 'done' }, { id: 'd', kind: 'task', title: 'Example', sample: true }], notes: { '2026-12-23': 'secret' }, me: { name: 'Maya' } }, now), {
    meetings: [{ id: mid, title: 'Call', start: '2026-12-24T10:00:00+05:30', created: '2026-12-20T09:30:00.000Z' }],
    tasks: [{ id: 'a', title: 'Open' }, { id: 'b', title: 'Going' }],
  });
});
test('next start: repeats, skipped days, zones, far dates, order', () => {
  assert.deepEqual(starts(M({ date: '2026-12-01', repeat: 'daily', time: '17:29' })), ['2026-12-24T17:29:00+05:30']); // 17:30 there now
  assert.deepEqual(starts(M({ date: '2026-12-01', repeat: 'daily', time: '17:31' })), ['2026-12-23T17:31:00+05:30']);
  assert.deepEqual(starts(M({ date: '2026-12-01', repeat: 'daily', time: '17:31', skip: ['2026-12-23'] })), ['2026-12-24T17:31:00+05:30']);
  assert.deepEqual(starts(M({ date: '2026-12-24', repeat: 'weekly', skip: ['2026-12-24'] })), ['2026-12-31T10:00:00+05:30']);
  assert.deepEqual(starts(M({ date: '2028-07-01', tz: 'America/New_York' }), M({ tz: 'Europe/London' })), ['2026-12-24T10:00:00+00:00', '2028-07-01T10:00:00-04:00']);
});
test('created time comes from the id, or is null', () => {
  assert.equal(createdAt(id('2026-12-01T00:00:00Z'), now), '2026-12-01T00:00:00.000Z');
  for (const x of ['m1', 'meeting-from-file', 'zzzzzzzzzzzz']) assert.equal(createdAt(x, now), null);
});
