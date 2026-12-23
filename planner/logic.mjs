// Pure planner rules: dates, recurrence, quick-add parsing, calendar export.
// No DOM and no storage in here, so it can all be tested with `node --test`.

export const AREAS = {
  work: { name: 'Work', color: 'blue' },
  personal: { name: 'Personal', color: 'pink' },
  health: { name: 'Health', color: 'green' },
  learning: { name: 'Learning', color: 'purple' },
  errands: { name: 'Errands', color: 'orange' },
};
export const REPEATS = {
  none: 'Does not repeat', daily: 'Every day', weekdays: 'Every weekday',
  weekly: 'Every week', monthly: 'Every month',
};
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const p2 = (n) => String(n).padStart(2, '0');

/* ---------- dates: days are 'YYYY-MM-DD' strings in local time ---------- */
export const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toDate = (ds, time = '00:00') => {
  const [y, m, d] = ds.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi);
};
export const addDays = (ds, n) => { const d = toDate(ds); d.setDate(d.getDate() + n); return ymd(d); };
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const weekStart = (ds) => addDays(ds, -((toDate(ds).getDay() + 6) % 7)); // Monday
export const weekDays = (ds) => { const s = weekStart(ds); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };
export const addMonths = (ds, n) => {
  const [y, m, d] = ds.split('-').map(Number);
  const last = new Date(y, m + n, 0).getDate();
  return ymd(new Date(y, m - 1 + n, Math.min(d, last)));
};
export const monthGrid = (ds) => {
  const s = weekStart(ds.slice(0, 8) + '01');
  return Array.from({ length: 42 }, (_, i) => addDays(s, i));
};
export const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const fromMin = (m) => { m = Math.max(0, Math.min(1439, m)); return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`; };
export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && ymd(toDate(s)) === s;
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/* ---------- time zones ----------
   A timed plan keeps the zone it was made in. Each device converts it to its
   own zone for display, so a 3pm London call reads 8:30pm in Kolkata. */
const zones = new Map();
function zoneFormat(tz) {
  if (!zones.has(tz)) {
    let f = null;
    try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }); } catch { /* unknown zone */ }
    zones.set(tz, f);
  }
  return zones.get(tz);
}
export const isZone = (tz) => typeof tz === 'string' && tz.length > 0 && tz.length < 64 && !!zoneFormat(tz);
// The short name people use (IST, GMT, EST), at that moment, since summer time changes it.
// Browsers only know a zone's short name in the English of places that use it, so ask a few.
const ENGLISH = ['en-US', 'en-GB', 'en-IN', 'en-AU', 'en-ZA'];
const NO_SUMMER_TIME = { 'Asia/Tokyo': 'JST', 'Asia/Seoul': 'KST', 'Asia/Singapore': 'SGT', 'Asia/Hong_Kong': 'HKT', 'Asia/Karachi': 'PKT', 'Asia/Manila': 'PHT', 'Asia/Jakarta': 'WIB' };
export function zoneName(tz, ms = Date.now()) {
  if (NO_SUMMER_TIME[tz]) return NO_SUMMER_TIME[tz];
  const names = ENGLISH.map((l) => new Intl.DateTimeFormat(l, { timeZone: tz, timeZoneName: 'short' }).formatToParts(ms).find((p) => p.type === 'timeZoneName').value);
  const n = names.find((s) => !/\d/.test(s)) || names[0]; // no common name: GMT+5:45
  return n === 'GMT+0' ? 'GMT' : n; // how Chrome writes London in winter
}
export const deviceZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export function wallAt(ms, tz) {
  const p = Object.fromEntries(zoneFormat(tz).formatToParts(ms).map((x) => [x.type, +x.value]));
  return { date: `${p.year}-${p2(p.month)}-${p2(p.day)}`, time: `${p2(p.hour)}:${p2(p.minute)}` };
}
const asUTC = ({ date, time }) => Date.parse(`${date}T${time}:00Z`);
export function instant(date, time, tz) {
  const want = asUTC({ date, time });
  let ms = want;
  for (let i = 0; i < 2; i++) ms += want - asUTC(wallAt(ms, tz)); // second pass settles clock changes
  return ms;
}
// Where the occurrence planned for `ds` lands on this device's calendar.
export function shift(item, ds, zone) {
  if (!item.time || !item.tz || item.tz === zone) return { date: ds, time: item.time };
  return wallAt(instant(ds, item.time, item.tz), zone);
}
const movable = (i) => i.kind === 'meeting' && i.repeat !== 'none';
// One-off plans in this device's time. Repeating meetings convert per occurrence, in itemsOn.
export const localize = (item, zone) => (movable(item) ? item : { ...item, ...shift(item, item.date, zone) });
export const firstLocal = (item, zone) => ({ ...item, ...shift(item, item.date, zone) });

/* ---------- recurrence ---------- */
export function occursOn(item, ds) {
  if (!item.date || ds < item.date || item.skip?.includes(ds)) return false;
  if (ds === item.date) return true;
  const a = toDate(item.date), b = toDate(ds);
  switch (item.repeat) {
    case 'daily': return true;
    case 'weekdays': return b.getDay() % 6 !== 0;
    case 'weekly': return a.getDay() === b.getDay();
    case 'monthly': {
      const last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
      return b.getDate() === Math.min(a.getDate(), last);
    }
    default: return false;
  }
}
export function nextOccurrence(item, after) {
  for (let i = 1; i <= 366; i++) { const d = addDays(after, i); if (occursOn(item, d)) return d; }
  return null;
}
// Everything on a day in `zone`, timed things in order, untimed first.
// Meetings repeat in place; a repeating task exists once, at its next date.
// `occ` is the day of that occurrence in the plan's own zone.
export function itemsOn(items, ds, zone = deviceZone()) {
  const out = [];
  for (const i of items) {
    if (!i.date) continue;
    if (!movable(i)) { const l = localize(i, zone); if (l.date === ds) out.push({ ...l, occ: i.date }); continue; }
    if (!i.tz || i.tz === zone) { if (occursOn(i, ds)) out.push({ ...i, occ: ds }); continue; }
    for (const occ of [addDays(ds, -1), ds, addDays(ds, 1)]) {
      if (!occursOn(i, occ)) continue;
      const s = shift(i, occ, zone);
      if (s.date === ds) out.push({ ...i, time: s.time, occ });
    }
  }
  return out.sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title));
}
// A meeting's status follows the clock; a task's status is set by hand.
export function statusOf(item, ds, now) {
  if (item.kind !== 'meeting') return item.status;
  const start = toDate(ds, item.time), end = new Date(start.getTime() + item.dur * 6e4);
  return now < start ? 'pending' : now < end ? 'ongoing' : 'done';
}
export function nextMeeting(items, now, zone = deviceZone()) {
  const today = ymd(now);
  for (let i = 0; i < 60; i++) {
    const ds = addDays(today, i);
    const item = itemsOn(items, ds, zone).find((x) => x.kind === 'meeting' && toDate(ds, x.time) > now);
    if (item) return { item, ds };
  }
  return null;
}
export const isOverdue = (i, today) => i.kind === 'task' && i.status !== 'done' && !!i.date && i.date < today;

export function streak(days, today) {
  let n = 0, d = days[today] ? today : addDays(today, -1);
  while (days[d]) { n++; d = addDays(d, -1); }
  return n;
}

// Side-by-side lanes for blocks that overlap. In: [{start,end}], out: same + lane, lanes.
export function layoutLanes(blocks) {
  const out = blocks.map((b) => ({ ...b })).sort((a, b) => a.start - b.start || b.end - a.end);
  let group = [], end = -1;
  const close = () => { const n = Math.max(0, ...group.map((g) => g.lane + 1)); group.forEach((g) => (g.lanes = n)); group = []; };
  for (const b of out) {
    if (b.start >= end) { close(); end = -1; }
    let lane = 0;
    while (group.some((g) => g.lane === lane && g.end > b.start)) lane++;
    b.lane = lane; group.push(b); end = Math.max(end, b.end);
  }
  close();
  return out;
}

/* ---------- quick add ---------- */
export function parseQuick(text, today) {
  const r = { title: '', kind: 'task', date: '', time: '', dur: 30, area: 'personal', important: false, repeat: 'none' };
  let s = ` ${text} `;
  const take = (re, fn) => { const m = s.match(re); if (m && fn(m) !== false) { s = s.replace(m[0], ' '); return true; } return false; };
  const upcoming = (dow) => addDays(today, ((dow - toDate(today).getDay() + 7) % 7) || 7);
  const dow = (w) => DAYS.findIndex((d) => d.startsWith(w.toLowerCase().slice(0, 3)));
  const DAY = '(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?';

  take(/\s#([a-z]+)(?=\s)/i, (m) => {
    const k = Object.keys(AREAS).find((a) => a.startsWith(m[1].toLowerCase()));
    if (!k) return false; r.area = k; r.areaSet = true;
  });
  take(/\s!+(?:high|important)?(?=\s)/i, () => { r.important = true; });

  // repeats
  if (!take(/\s(?:every weekday|weekdays)(?=\s)/i, () => { r.repeat = 'weekdays'; })
    && !take(/\s(?:every day|daily)(?=\s)/i, () => { r.repeat = 'daily'; })
    && !take(/\s(?:every week|weekly)(?=\s)/i, () => { r.repeat = 'weekly'; })
    && !take(/\s(?:every month|monthly)(?=\s)/i, () => { r.repeat = 'monthly'; }))
    take(new RegExp(`\\severy (${DAY})(?=\\s)`, 'i'), (m) => {
      r.repeat = 'weekly';
      const d = dow(m[1]); r.date = toDate(today).getDay() === d ? today : upcoming(d);
    });

  // length
  take(/\s(?:for )?(\d+)h(\d{1,2})m?(?=\s)/i, (m) => { r.dur = +m[1] * 60 + +m[2]; })
    || take(/\s(?:for )?(\d+(?:\.\d+)?) ?(?:h|hrs?|hours?)(?=\s)/i, (m) => { r.dur = Math.round(m[1] * 60); })
    || take(/\s(?:for )?(\d+) ?(?:m|mins?|minutes?)(?=\s)/i, (m) => { r.dur = +m[1]; });
  r.dur = Math.max(5, Math.min(1440, r.dur));

  // time
  const clock = (h, mi, ap) => {
    h = +h; mi = +(mi || 0);
    if (mi > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
    if (ap) h = (h % 12) + (/p/i.test(ap) ? 12 : 0);
    return h * 60 + mi;
  };
  take(/\s(?:at |from )?(\d{1,2})(?::(\d\d))? ?(am|pm)? ?(?:-|–|to) ?(\d{1,2})(?::(\d\d))? ?(am|pm)(?=\s)/i, (m) => {
    const b = clock(m[4], m[5], m[6]); let a = clock(m[1], m[2], m[3] || m[6]);
    if (a === null || b === null) return false;
    if (!m[3] && a >= b) a -= 720; // "11-1pm" starts in the morning
    if (a < 0 || b <= a) return false;
    r.time = fromMin(a); r.dur = b - a;
  }) || take(/\s(?:at )?(\d{1,2})(?::(\d\d))? ?(am|pm)(?=\s)/i, (m) => {
    const a = clock(m[1], m[2], m[3]); if (a === null) return false; r.time = fromMin(a);
  }) || take(/\s(?:at )?(\d{1,2}):(\d\d)(?=\s)/, (m) => {
    const a = clock(m[1], m[2]); if (a === null) return false; r.time = fromMin(a);
  }) || take(/\s(?:at )?noon(?=\s)/i, () => { r.time = '12:00'; })
    || take(/\sat (\d{1,2})(?=\s)/i, (m) => {
      const h = +m[1]; if (h > 23) return false; r.time = fromMin((h >= 1 && h <= 7 ? h + 12 : h) * 60);
    });

  // day
  const md = (d, mon) => {
    const mi = MONTHS.indexOf(mon.toLowerCase().slice(0, 3)), y = +today.slice(0, 4);
    let ds = `${y}-${p2(mi + 1)}-${p2(d)}`;
    if (ds < today) ds = `${y + 1}${ds.slice(4)}`;
    if (!isDay(ds)) return false; r.date = ds;
  };
  const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
  take(/\s(?:on )?(\d{4}-\d\d-\d\d)(?=\s)/, (m) => { if (!isDay(m[1])) return false; r.date = m[1]; })
    || take(/\s(?:tomorrow|tmrw|tmr)(?=\s)/i, () => { r.date = addDays(today, 1); })
    || take(/\stoday(?=\s)/i, () => { r.date = today; })
    || take(/\sin (\d{1,3}) (day|week)s?(?=\s)/i, (m) => { r.date = addDays(today, m[1] * (/w/i.test(m[2]) ? 7 : 1)); })
    || take(new RegExp(`\\s(?:on )?${MON} (\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`, 'i'), (m) => md(m[2], m[1]))
    || take(new RegExp(`\\s(?:on )?(\\d{1,2})(?:st|nd|rd|th)? ${MON}(?=\\s)`, 'i'), (m) => md(m[1], m[2]))
    || take(new RegExp(`\\s(?:on |next |this )(${DAY})(?=\\s)`, 'i'), (m) => { r.date = upcoming(dow(m[1])); })
    // Bare "sat" and "sun" are ordinary words, so those two need the full day name.
    || take(/\s(mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs?|rsday)?|fri(?:day)?|saturday|sunday)(?=\s)/i, (m) => { r.date = upcoming(dow(m[1])); });

  if (!r.date && (r.time || r.repeat !== 'none')) r.date = today;
  while (r.repeat === 'weekdays' && toDate(r.date).getDay() % 6 === 0) r.date = addDays(r.date, 1);
  if (r.time && /\b(meet(ing)?|call|sync|stand-?up|1:1|interview|appointment|review|lunch|dinner|coffee|demo|workshop|class|dentist|doctor)\b/i.test(s)) r.kind = 'meeting';
  if (!r.areaSet && r.kind === 'meeting' && !/\b(lunch|dinner|coffee|dentist|doctor|appointment|class)\b/i.test(s)) r.area = 'work';
  delete r.areaSet;
  r.title = s.replace(/\s+/g, ' ').trim();
  r.title = r.title.charAt(0).toUpperCase() + r.title.slice(1);
  return r;
}

// Turns something saved from a web page into a plan. A day or time in the selected words is used;
// anything less clear keeps the words exactly as they were and goes to today.
export function capture({ text = '', title = '', url = '' }, today, zone) {
  text = text.replace(/\s+/g, ' ').trim();
  const r = text && text.length <= 160 ? parseQuick(text.replace(/[,;.](?=\s|$)/g, ' '), today) : {};
  const clear = r.title && r.repeat === 'none' && (r.date || r.time);
  const plain = text || title.trim() || url.replace(/^https?:\/\/(www\.)?/, '');
  return cleanItem({
    ...(clear ? { ...r, kind: r.time ? r.kind : 'task' } : { title: plain.length > 120 ? `${plain.slice(0, 119)}…` : plain, date: today }),
    notes: plain.length > 120 || clear ? plain : '', place: url.length <= 500 ? url : '', tz: zone,
  });
}

/* ---------- stored data ---------- */
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);
const dayMap = (v) => Object.fromEntries(Object.entries(obj(v)).filter(([k, x]) => isDay(k) && x));
const safeId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : newId());

export function cleanItem(x) {
  x = obj(x);
  const title = str(x.title, 200).trim();
  if (!title) return null;
  const time = isTime(x.time) ? x.time : '', date = isDay(x.date) ? x.date : '';
  const kind = x.kind === 'meeting' && time && date ? 'meeting' : 'task';
  return {
    id: safeId(x.id), kind, title, date, time,
    tz: time && isZone(x.tz) ? x.tz : '',
    dur: Math.max(5, Math.min(1440, Math.round(+x.dur) || 30)),
    area: Object.hasOwn(AREAS, x.area) ? x.area : 'personal',
    important: !!x.important,
    main: !!x.main, // chosen the evening before as the main focus of its date
    repeat: date && Object.hasOwn(REPEATS, x.repeat) ? x.repeat : 'none',
    status: ['pending', 'ongoing', 'done'].includes(x.status) ? x.status : 'pending',
    place: str(x.place, 500), notes: str(x.notes, 5000),
    steps: arr(x.steps).slice(0, 50).map((s) => ({ text: str(s?.text, 200), done: !!s?.done })).filter((s) => s.text),
    skip: arr(x.skip).filter(isDay),
    focus: Math.max(0, +x.focus || 0),
    doneOn: isDay(x.doneOn) ? x.doneOn : '',
    spawned: typeof x.spawned === 'string' ? x.spawned : '',
    sample: !!x.sample,
  };
}
// Accepts anything (an old save, someone's backup file) and returns a usable state.
export const SCENES = ['hills', 'mountains', 'sea', 'arches', 'town', 'desert', 'garden'];
const cleanMe = (m) => {
  const name = str(m.name, 40).trim();
  return { ...(name && { name }), ...(SCENES.includes(m.scene) && { scene: m.scene }), ...([0, 1, 2, 3, 4].includes(m.sky) && { sky: m.sky }) };
};
export function cleanState(x) {
  x = obj(x);
  return {
    v: 1,
    items: arr(x.items).map(cleanItem).filter(Boolean),
    habits: arr(x.habits).map((h) => ({ id: safeId(h?.id), name: str(h?.name, 60).trim(), days: dayMap(h?.days), sample: !!h?.sample })).filter((h) => h.name),
    goals: arr(x.goals).map((g) => ({ id: safeId(g?.id), text: str(g?.text, 200).trim(), week: g?.week, done: !!g?.done, sample: !!g?.sample })).filter((g) => g.text && isDay(g.week)),
    notes: Object.fromEntries(Object.entries(obj(x.notes)).filter(([k, v]) => isDay(k) && typeof v === 'string' && v).map(([k, v]) => [k, v.slice(0, 20000)])),
    me: cleanMe(obj(x.me)),
    links: arr(x.links).map((l) => ({ id: safeId(l?.id), url: str(l?.url, 500), title: str(l?.title, 24).trim() })).filter((l) => l.title && /^https?:\/\/\S+$/i.test(l.url)).slice(0, 10),
    remind: !!x.remind,
  };
}

export const greeting = (hour) => (hour >= 4 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening');

// Change a task's status. Finishing a repeating task queues the next one; undoing removes it.
export function setStatus(items, id, status, today) {
  const t = items.find((i) => i.id === id);
  if (!t || t.kind !== 'task' || t.status === status) return items;
  let out = items;
  const patch = { status, doneOn: status === 'done' ? today : '', spawned: '' };
  if (status === 'done' && t.repeat !== 'none') {
    const date = nextOccurrence(t, t.date > today ? t.date : today);
    // The id comes from the date, so two devices finishing the same task queue one copy, not two.
    const id = `${t.id.replace(/_\d{8}$/, '').slice(0, 31)}_${(date || '').replace(/-/g, '')}`;
    if (date && !items.some((i) => i.id === id)) {
      const next = { ...t, id, date, status: 'pending', doneOn: '', spawned: '', focus: 0, steps: t.steps.map((s) => ({ ...s, done: false })) };
      patch.spawned = next.id; out = [...out, next];
    }
  } else if (t.status === 'done' && t.spawned) {
    out = out.filter((i) => !(i.id === t.spawned && i.status === 'pending'));
  }
  return out.map((i) => (i.id === id ? { ...i, ...patch } : i));
}

/* ---------- merging devices ----------
   Three-way: `base` is what both sides last agreed on, so a change is anything
   that differs from it. No clocks are compared. An edit beats a delete, and
   when both sides changed the same field, this device's value is kept. */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function mergeMap(base, mine, theirs, clash) {
  const out = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const b = base[k], m = mine[k], t = theirs[k];
    const v = same(m, b) ? t : same(t, b) || same(m, t) ? m : clash(b, m, t);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export function mergeRecord(base, mine, theirs) {
  if (mine === undefined) return theirs;
  if (theirs === undefined) return mine;
  const out = mergeMap(base || {}, mine, theirs, (b, m, t) => (isMap(m) && isMap(t) ? mergeMap(b || {}, m, t, (_, x) => x) : m));
  // A date, its time and its zone only make sense together.
  if ('tz' in mine) {
    const when = (x) => [x?.date, x?.time, x?.tz];
    const { date, time, tz } = same(when(mine), when(base)) ? theirs : mine;
    Object.assign(out, { date, time, tz });
  }
  return out;
}
// Applies whatever changed between `base` and `mine` on top of `theirs`.
export function mergeStates(base, mine, theirs) {
  const by = (l) => Object.fromEntries(l.map((x) => [x.id, x]));
  const list = (k) => Object.values(mergeMap(by(base[k] || []), by(mine[k]), by(theirs[k]), mergeRecord));
  return {
    items: list('items'), habits: list('habits'), goals: list('goals'), links: list('links'), me: mergeMap(base.me || {}, mine.me || {}, theirs.me || {}, (_, m, t) => m ?? t),
    notes: mergeMap(base.notes, mine.notes, theirs.notes, (_, m, t) => (m === undefined ? t : t === undefined || m.includes(t) ? m : t.includes(m) ? t : `${m}\n${t}`)),
  };
}
export const mergeDocs = (base, mine, theirs) => cleanDoc(mergeStates(base, mine, theirs));
// The part of the state that belongs to the account: no samples, no per-device settings.
export function cleanDoc(x) {
  const { items, habits, goals, notes, me, links } = cleanState(x), real = (l) => l.filter((i) => !i.sample);
  return { items: real(items), habits: real(habits), goals: real(goals), notes, me, links };
}
export const sameDoc = (a, b) => {
  const flat = (d) => [...['items', 'habits', 'goals'].map((k) => d[k].map((x) => JSON.stringify(x.days ? { ...x, days: Object.keys(x.days).sort() } : x)).sort()), Object.entries(d.notes).sort(), d.me?.name || ''];
  return same(flat(a), flat(b));
};

/* ---------- accounts ---------- */
// Checked in the form first, then again on the server. Returns what to fix, or ''.
export function credentialProblem(username, password) {
  if (!/^[a-z0-9][a-z0-9._@+-]{2,59}$/.test(username.trim().toLowerCase())) return 'Use a username of 3 to 60 letters, numbers, dots or dashes, with no spaces.';
  if (password.length < 10) return 'Use a password of at least 10 characters.';
  if (password.length > 200) return 'Use a password of at most 200 characters.';
  return '';
}

/* ---------- calendar file ---------- */
export function toICS(items, stamp = new Date(), zone = deviceZone()) {
  const e = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = (l) => { const c = Array.from(l), o = []; while (c.length) o.push(c.splice(0, o.length ? 35 : 36).join('')); return o.join('\r\n '); };
  const local = (d) => `${ymd(d).replace(/-/g, '')}T${p2(d.getHours())}${p2(d.getMinutes())}00`;
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Planmint//Planner//EN'];
  for (const raw of items) {
    const i = raw.date ? { ...firstLocal(raw, zone), skip: raw.skip.map((d) => shift(raw, d, zone).date) } : raw;
    if (!i.date || (i.kind === 'task' && i.status === 'done')) continue;
    L.push('BEGIN:VEVENT', `UID:${i.id}@shapeday`, `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d+/g, '')}`);
    if (i.time) {
      const s = toDate(i.date, i.time);
      L.push(`DTSTART:${local(s)}`, `DTEND:${local(new Date(s.getTime() + i.dur * 6e4))}`);
    } else L.push(`DTSTART;VALUE=DATE:${i.date.replace(/-/g, '')}`);
    const dom = +i.date.slice(8);
    const rule = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY',
      monthly: dom > 28 ? `FREQ=MONTHLY;BYMONTHDAY=${Array.from({ length: dom - 27 }, (_, k) => 28 + k)};BYSETPOS=-1` : 'FREQ=MONTHLY' }[i.repeat];
    if (rule) L.push(`RRULE:${rule}`);
    for (const d of i.skip) L.push(i.time ? `EXDATE:${local(toDate(d, i.time))}` : `EXDATE;VALUE=DATE:${d.replace(/-/g, '')}`);
    L.push(`SUMMARY:${e(i.title)}`);
    if (i.place) L.push(`LOCATION:${e(i.place)}`);
    if (i.notes) L.push(`DESCRIPTION:${e(i.notes)}`);
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
