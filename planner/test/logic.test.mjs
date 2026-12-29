import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.mjs';
import { MANTRAS, QUOTES, pickFor } from '../words.mjs';

const T = '2026-12-23'; // a Wednesday
const q = (s) => L.parseQuick(s, T);
const pick = (s, ...k) => k.map((x) => q(s)[x]);
const item = (o) => L.cleanItem({ title: 'x', date: T, ...o });

test('quick add reads day, time, length, area and importance', () => {
  assert.deepEqual(q('Call Priya tomorrow 3pm 45m #work !'), { title: 'Call Priya', kind: 'meeting', date: '2026-12-24', time: '15:00', dur: 45, area: 'work', important: true, repeat: 'none' });
  assert.deepEqual(pick('Buy milk', 'title', 'kind', 'date', 'time'), ['Buy milk', 'task', '', '']);
  assert.deepEqual(pick('Design review fri 11-1pm', 'date', 'time', 'dur'), ['2026-12-25', '11:00', 120]);
  assert.deepEqual(pick('Lunch 1:30pm to 3pm', 'time', 'dur'), ['13:30', 90]);
  assert.deepEqual(pick('Gym at 6 for 1h30', 'time', 'dur', 'title'), ['18:00', 90, 'Gym']);
  assert.deepEqual(pick('Dentist jan 5 at 9:15', 'date', 'time', 'kind'), ['2027-01-05', '09:15', 'meeting']);
  assert.deepEqual(pick('Rent in 2 weeks', 'date'), ['2027-01-06']);
  assert.deepEqual(pick('12am launch', 'time', 'title'), ['00:00', 'Launch']);
});
test('quick add reads repeats', () => {
  assert.deepEqual(pick('Standup every weekday 9:30am', 'repeat', 'date', 'time', 'kind'), ['weekdays', T, '09:30', 'meeting']);
  assert.deepEqual(pick('Bins every monday', 'repeat', 'date', 'title'), ['weekly', '2026-12-28', 'Bins']);
  assert.deepEqual(pick('Plan week every wednesday', 'date'), [T]);
});
test('a weekday repeat added on a Saturday starts on Monday', () => {
  assert.equal(L.parseQuick('Standup every weekday 9am', '2026-12-26').date, '2026-12-28');
});
test('quick add leaves ordinary words and nonsense alone', () => {
  assert.equal(q('Buy sun cream').title, 'Buy sun cream');
  assert.equal(q('Read 1:1 notes').title, 'Read 1:1 notes');
  assert.deepEqual(pick('Fix 25:99 bug feb 31', 'date', 'time'), ['', '']);
  assert.equal(q('Email #unknown').title, 'Email #unknown');
  assert.equal(q('wednesday recap').date, '2026-12-30');
});
test('recurrence', () => {
  assert.equal(L.occursOn(item({ repeat: 'weekdays' }), '2026-12-26'), false);
  assert.equal(L.occursOn(item({ repeat: 'weekly' }), '2026-12-30'), true);
  assert.equal(L.occursOn(item({ repeat: 'daily', skip: ['2026-12-24'] }), '2026-12-24'), false);
  assert.equal(L.occursOn(item({ repeat: 'daily' }), '2026-12-22'), false);
  assert.equal(L.occursOn(item({ date: '2027-01-31', repeat: 'monthly' }), '2027-02-28'), true);
  assert.equal(L.addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(L.addMonths('2027-01-31', -2), '2026-11-30');
});
test('meeting status follows the clock', () => {
  const m = item({ kind: 'meeting', time: '10:00', dur: 30 });
  const at = (t) => L.statusOf(m, T, L.toDate(T, t));
  assert.deepEqual([at('09:59'), at('10:00'), at('10:29'), at('10:30')], ['pending', 'ongoing', 'ongoing', 'done']);
});
test('next meeting finds a repeat beyond today', () => {
  const m = item({ kind: 'meeting', time: '10:00', repeat: 'weekly' });
  assert.equal(L.nextMeeting([m], L.toDate(T, '11:00')).ds, '2026-12-30');
});
test('finishing a repeating task queues the next, reopening removes it', () => {
  const t = item({ id: 'a', repeat: 'daily', date: '2026-12-20', steps: [{ text: 's', done: true }] });
  const done = L.setStatus([t], 'a', 'done', T);
  assert.equal(done.length, 2);
  assert.deepEqual([done[1].date, done[1].status, done[1].steps[0].done], ['2026-12-24', 'pending', false]);
  const back = L.setStatus(done, 'a', 'pending', T);
  assert.deepEqual([back.length, back[0].status], [1, 'pending']);
});
test('overlapping blocks get separate lanes', () => {
  const o = L.layoutLanes([{ start: 0, end: 60 }, { start: 30, end: 90 }, { start: 60, end: 80 }, { start: 100, end: 120 }]);
  assert.deepEqual(o.map((b) => [b.lane, b.lanes]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
});
test('streak survives until today is over', () => {
  assert.equal(L.streak({ '2026-12-22': true, '2026-12-21': true }, T), 2);
  assert.equal(L.streak({ '2026-12-21': true }, T), 0);
});
test('bad saved data is cleaned, not trusted', () => {
  const s = L.cleanState({ items: [null, { title: ' ' }, { title: 'ok', id: '"><img>', area: 'constructor', date: '2026-02-31', kind: 'meeting', dur: 'x' }], habits: 'no', notes: { x: 'y' } });
  assert.equal(s.items.length, 1);
  assert.match(s.items[0].id, /^[\w-]+$/);
  assert.deepEqual([s.items[0].area, s.items[0].date, s.items[0].kind, s.items[0].dur], ['personal', '', 'task', 30]);
  assert.deepEqual([s.habits, s.notes], [[], {}]);
  assert.deepEqual(L.cleanState(undefined).items, []);
});
test('calendar export', () => {
  const ics = L.toICS([item({ id: 'm', kind: 'meeting', time: '23:45', dur: 30, title: 'A, b; c', repeat: 'weekdays' }), item({ id: 'n', date: '' })]);
  assert.match(ics, /DTSTART:20261223T234500\r\nDTEND:20261224T001500/);
  assert.match(ics, /SUMMARY:A\\, b\\; c/);
  assert.match(ics.replace(/\r\n /g, ''), /BYDAY=MO,TU,WE,TH,FR/);
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 1);
});
test('greeting follows the hour', () => {
  assert.deepEqual([3, 4, 11, 12, 16, 17, 23].map(L.greeting), ['Good evening', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening']);
});
test('a new mantra and quote each day, none repeated until all are used', () => {
  for (const list of [MANTRAS, QUOTES]) {
    const seen = Array.from({ length: list.length }, (_, n) => pickFor(list, L.addDays('2025-12-20', n)));
    assert.ok(seen.every(Boolean)); assert.equal(new Set(seen).size, list.length);
    assert.equal(new Set(list.map(String)).size, list.length);
  }
});
test('the name is cleaned and merges between devices', () => {
  assert.deepEqual([L.cleanState({ me: { name: '  Asha ', x: 1 } }).me, L.cleanState({ me: 5 }).me, L.cleanState({}).me], [{ name: 'Asha' }, {}, {}]);
  const d = (name) => L.cleanDoc({ me: { name } }), m = (b, x, y) => L.mergeDocs(d(b), d(x), d(y)).me.name;
  assert.deepEqual([m('', '', 'A'), m('', 'A', ''), m('A', 'A', 'B'), m('A', '', 'A'), m('A', 'B', 'C')], ['A', 'A', 'B', undefined, 'B']);
  assert.ok(!L.sameDoc(d('A'), d('B')) && L.sameDoc(d('A'), d('A')));
});
test('the packed extension matches its source', () => {
  const root = new URL('../', import.meta.url), zip = readFileSync(new URL('planmint-new-tab.zip', root)); // stored uncompressed, so bytes can be compared
  const files = ['app.mjs', 'logic.mjs', 'words.mjs', 'home.mjs', 'sounds.mjs', 'tour.mjs', 'bridge.mjs', 'account-ui.mjs', 'styles.css', 'icon.svg', ...['extension', 'fonts'].flatMap((d) => readdirSync(new URL(`${d}/`, root)).map((f) => `${d}/${f}`))];
  for (const f of files) assert.ok(zip.includes(readFileSync(new URL(f, root))), `${f} changed: run test/pack-extension.py`);
});
test('saving from a web page', () => {
  const c = (x) => { const i = L.capture(x, T, 'UTC'); return [i.title, i.kind, i.date, i.time]; }, url = 'https://www.example.com/a';
  assert.deepEqual(c({ text: 'Call with Dr Rao, Friday, 4pm.', url }), ['Call with Dr Rao', 'meeting', '2026-12-25', '16:00']);
  assert.deepEqual(c({ text: 'Submit the form by  Jan 5', url })[2], '2027-01-05');
  assert.deepEqual(c({ text: 'Weekly report, draft 2', url }), ['Weekly report, draft 2', 'task', T, '']);
  assert.deepEqual(c({ title: 'Monday meeting tips at 5pm', url }), ['Monday meeting tips at 5pm', 'task', T, '']);
  assert.deepEqual(c({ url }), ['example.com/a', 'task', T, '']);
  const long = L.capture({ text: 'word '.repeat(80), url }, T, 'UTC');
  assert.deepEqual([long.title.length, long.notes.length, long.place], [120, 399, url]);
});
test('shortcuts sync, and only web addresses are kept', () => {
  const l = (id, url = 'https://a.example/') => ({ id, url, title: id }), doc = (...links) => L.cleanDoc({ links });
  assert.deepEqual(doc(l('a'), l('b', 'javascript:alert(1)'), { id: 'c', url: 'https://c.example/', title: ' ' }).links, [l('a')]);
  assert.deepEqual(L.mergeDocs(doc(l('a')), doc(l('a'), l('b')), doc(l('c'))).links.map((x) => x.id).sort(), ['b', 'c']);
  assert.deepEqual(L.mergeStates({ items: [], habits: [], goals: [], notes: {} }, doc(l('a')), doc()).links, [l('a')]);
});
test("tomorrow's focus is remembered and syncs", () => {
  const i = L.cleanItem({ title: 'Plan', date: T, main: true });
  assert.equal(L.cleanDoc({ items: [i] }).items[0].main, true); assert.equal(L.cleanItem({ title: 'x' }).main, false);
});
test('background choice syncs beside the name', () => {
  const me = (m) => L.cleanDoc({ me: m }).me;
  assert.deepEqual(me({ name: ' A ', scene: 'sea', sky: 0 }), { name: 'A', scene: 'sea', sky: 0 });
  assert.deepEqual(me({ scene: 'constructor', sky: 9 }), {});
  assert.deepEqual(L.mergeDocs({ me: { name: 'A' } , items: [], habits: [], goals: [], notes: {} }, L.cleanDoc({ me: { name: 'A', scene: 'sea' } }), L.cleanDoc({ me: { name: 'B' } })).me, { name: 'B', scene: 'sea' });
});
test('focus sounds: audible, never clipped, no jump where they loop', async () => {
  const { SOUNDS, samples } = await import('../sounds.mjs');
  for (const k of Object.keys(SOUNDS)) {
    const a = samples(k, 8000), rms = Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length), step = (i) => Math.abs(a[i] - a[(i + 1) % a.length]);
    let worst = 0; for (let i = 0; i < a.length - 1; i++) worst = Math.max(worst, step(i));
    assert.ok(a.every((v) => Math.abs(v) <= 0.96), k); assert.ok(rms > 0.03 && rms < 0.5, `${k} ${rms}`); assert.ok(step(a.length - 1) <= worst, k);
  }
});
