// A read-only feed of one account's plans, for a widget. The key in the address is the only way in.
// `read(text, params)` resolves to rows and must not be able to write.
import { createHash, timingSafeEqual } from 'node:crypto';
import { cleanDoc, instant, nextOccurrence, wallAt, addDays } from '../logic.mjs';

const sha = (s) => createHash('sha256').update(s).digest();
const MIN = 6e4;

// 2026-12-24T10:00:00+05:30
function withOffset(ms, tz) {
  const { date, time } = wallAt(ms, tz), off = Math.round((Date.parse(`${date}T${time}:00Z`) - ms) / MIN), a = Math.abs(off), p2 = (n) => String(n).padStart(2, '0');
  return `${date}T${time}:00${off < 0 ? '-' : '+'}${p2(Math.floor(a / 60))}:${p2(a % 60)}`;
}
// An id starts with the moment it was made (see newId). Null for an id that came from somewhere else.
export function createdAt(id, now) {
  const ms = /^[0-9a-z]{9,14}$/.test(id) ? parseInt(id.slice(0, 8), 36) : 0;
  return ms > Date.UTC(2026, 0, 1) && ms < now + 864e5 ? new Date(ms).toISOString() : null;
}
// The next start still to come; a repeating meeting is listed once.
function nextStart(m, now) {
  const tz = m.tz || 'UTC', at = (ds) => instant(ds, m.time, tz);
  if (at(m.date) > now && !m.skip.includes(m.date)) return at(m.date);
  if (m.repeat === 'none') return null;
  const today = wallAt(now, tz).date;
  let ds = nextOccurrence(m, addDays(m.date > today ? m.date : today, -1));
  if (ds && at(ds) <= now) ds = nextOccurrence(m, ds);
  return ds && at(ds);
}
export function feed(doc, now = Date.now()) {
  const { items } = cleanDoc(doc);
  return {
    meetings: items.filter((i) => i.kind === 'meeting').map((m) => ({ m, ms: nextStart(m, now) })).filter((x) => x.ms).sort((a, b) => a.ms - b.ms)
      .map(({ m, ms }) => ({ id: m.id, title: m.title, start: withOffset(ms, m.tz || 'UTC'), created: createdAt(m.id, now) })),
    tasks: items.filter((i) => i.kind === 'task' && i.status !== 'done').map(({ id, title }) => ({ id, title })),
  };
}

export function createWidget({ key, userId, read }) {
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } });
  return async function handle(req) {
    let given = ''; try { given = decodeURIComponent(new URL(req.url).pathname.split('/').pop()); } catch { /* not a key */ }
    // Hashing first makes the comparison take the same time whatever was sent.
    if (!key || key.length < 32 || !timingSafeEqual(sha(given), sha(key))) return reply(404, { error: 'Not found.' });
    if (!userId || !read) return reply(503, { error: 'The widget is not set up yet.' });
    try {
      const [p] = await read('SELECT doc FROM plans WHERE user_id = $1', [userId]);
      return reply(200, feed(p ? JSON.parse(p.doc) : {}));
    } catch (e) { console.error(e?.message); return reply(500, { error: 'Something went wrong. Try again.' }); }
  };
}
