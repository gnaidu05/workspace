import * as L from './logic.mjs';
import { createAccount } from './account-ui.mjs';
import { inExtension, inbox, mirror } from './bridge.mjs';
import { createHome } from './home.mjs';
import { SOUNDS, createPlayer, readSound, writeSound } from './sounds.mjs';
import { createTour, seen } from './tour.mjs';
import { MANTRAS, QUOTES, pickFor } from './words.mjs';
const { AREAS, REPEATS, ymd, toDate, addDays, toMin, fromMin } = L;

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => ymd(new Date());
const fmt = (ds, o) => toDate(ds).toLocaleDateString('en-US', o);
const short = (ds) => fmt(ds, { weekday: 'short', month: 'short', day: 'numeric' });
// Times follow the device: its time zone, and its 12 or 24 hour habit.
const zone = L.deviceZone;
const H12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 !== false;
const { zoneName } = L;
const local = () => state.items.map((i) => L.localize(i, zone()));
const stamp = (s) => { const tz = zone(); return { ...s, items: s.items.map((i) => (i.time && !i.tz ? { ...i, tz } : i)) }; };
const clock = (t) => { if (!H12) return t; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
const relDay = (ds) => ({ '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' }[L.daysBetween(today(), ds)] || short(ds));
const length = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);
const color = (i) => AREAS[i.area].color;
const link = (p) => (/^https?:\/\/\S+$/i.test(p) ? p : '');

/* ---------- saved state ---------- */
const KEY = 'shapeday.v1'; // the planner's first name; renaming this would hide everyone's saved plans
let state, account = null, saveFailed = false, firstTime = false;
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (raw === null) firstTime = true;
  if (raw === null) return { ...stamp(samples()), remind: inExtension };
  try { return stamp(L.cleanState(JSON.parse(raw))); } catch {
    // Keep the unreadable copy so starting fresh does not destroy it.
    try { localStorage.setItem(KEY + '.damaged', raw); } catch { /* full */ }
    return L.cleanState({});
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; } catch {
    if (!saveFailed) toast('This browser is not saving changes. Export a backup from the menu to keep them.');
    saveFailed = true;
  }
  mirror(state, focus); account?.changed();
}
const commit = () => { save(); render(); };

function samples() {
  const t = today(), d = (n) => addDays(t, n), wk = L.weekStart(t);
  const M = (title, n, time, dur, area, place = '', x = {}) => ({ kind: 'meeting', title, date: d(n), time, dur, area, place, ...x });
  const K = (title, n, status, area, x = {}) => ({ kind: 'task', title, date: n === null ? '' : d(n), status, area, doneOn: status === 'done' ? t : '', ...x });
  const items = [
    M('Team standup', 0, '09:30', 15, 'work', 'Online'),
    M('Design review', 0, '11:00', 60, 'work', 'Room 2'),
    M('Lunch with Sam', 0, '13:00', 60, 'personal', 'Corner cafe'),
    M('Project check-in', 0, '16:00', 30, 'work', 'Online'),
    M('Dentist', 1, '09:00', 45, 'health', 'High Street clinic'),
    M('Planning session', 1, '14:00', 90, 'work', 'Main hall'),
    M('Spanish class', 2, '18:00', 60, 'learning', 'Online', { repeat: 'weekly' }),
    M('Coffee with Lee', 4, '10:30', 45, 'personal'),
    K('Draft the project proposal', 0, 'ongoing', 'work', { important: true, steps: [{ text: 'Outline', done: true }, { text: 'Costs', done: true }, { text: 'Timeline' }, { text: 'Summary' }] }),
    K('Reply to supplier emails', 0, 'pending', 'work'),
    K('Pick up parcel', 0, 'pending', 'errands', { time: '17:30' }),
    K('Renew library books', -1, 'pending', 'errands'),
    K('Morning run', 0, 'done', 'health'),
    K('Pay phone bill', 0, 'done', 'personal'),
    K('Read chapter four', 1, 'pending', 'learning'),
    K('Book train tickets', 3, 'pending', 'personal', { important: true }),
    K('Water the plants', 2, 'pending', 'errands', { repeat: 'weekly' }),
    K('Sort old photos', null, 'pending', 'personal'),
  ].map((i) => ({ ...i, sample: true }));
  const days = (...n) => Object.fromEntries(n.map((x) => [d(-x), true]));
  return L.cleanState({
    items,
    habits: [{ name: 'Drink water', days: days(0, 1, 2, 4) }, { name: 'Read 20 minutes', days: days(1, 2, 3) }, { name: 'Stretch', days: days(2, 5) }].map((h) => ({ ...h, sample: true })),
    goals: [{ text: 'Send the proposal', week: wk, sample: true }, { text: 'Run three times', week: wk, done: true, sample: true }],
  });
}
state = load();

/* ---------- screen state ---------- */
const VIEWS = [['day', 'Day', 'pending'], ['week', 'Week', 'ongoing'], ['month', 'Month', 'tri'], ['board', 'Board', 'done']];
// A new tab opens on the calm start screen; the website opens on the planner.
const fromHash = () => { const h = location.hash.slice(1); return h === 'home' || VIEWS.some((v) => v[0] === h) ? h : inExtension ? 'home' : 'day'; };
let view = fromHash();
let cursor = today(), lastToday = cursor, filter = 'all', boardArea = '', fresh = '';
const player = createPlayer(); let humming = false, letGo = null;
let focus = null; // {id, end} while running, {id, left} while paused
try { const f = JSON.parse(localStorage.getItem(KEY + '.focus')); if (f && state.items.some((i) => i.id === f.id) && (f.end > 0 || f.left > 0)) focus = f; } catch { /* none */ }
const saveFocus = () => { try { focus ? localStorage.setItem(KEY + '.focus', JSON.stringify(focus)) : localStorage.removeItem(KEY + '.focus'); } catch { /* blocked */ } mirror(state, focus); hum(); };

const STATUS = { pending: 'Pending', ongoing: 'Ongoing', done: 'Done' };
// One shape per status, used everywhere: circle = pending, square = ongoing, star = done.
const STAR = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z';
const glyph = (k) => `<svg class="glyph g-${k}" viewBox="0 0 24 24" aria-hidden="true">${{
  pending: '<circle cx="12" cy="12" r="8.500"/>', ongoing: '<rect x="4" y="4" width="16" height="16" rx="3" transform="rotate(4 12 12)"/>',
  tri: '<path d="M12 3.500 21.500 20h-19z"/>', done: `<path d="${STAR}"/>` }[k]}</svg>`;

/* ---------- header ---------- */
// Slots are placed by hand so the picture is composed at any count, not random.
const SLOTS = [[425, 178, 84], [478, 94, 78], [345, 120, 58], [690, 212, 90], [395, 40, 44], [365, 292, 74], [640, 98, 70], [540, 215, 70], [560, 30, 60], [300, 212, 50], [700, 70, 44], [250, 34, 44]];
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
function shape(id, col, n, isNew) {
  const [x, y, s] = SLOTS[n];
  const h = hash(id), r = s / 2, rot = (h % 50) - 25;
  const body = [
    `<circle r="${r}"/>`,
    `<rect x="${-r * 0.85}" y="${-r * 0.85}" width="${s * 0.85}" height="${s * 0.85}" rx="8"/>`,
    `<path d="M0 ${-r}L${r} ${r * 0.8}H${-r}Z"/>`,
    `<rect x="${-r * 1.2}" y="${-r * 0.4}" width="${s * 1.2}" height="${r * 0.8}" rx="${r * 0.4}"/>`,
    `<path fill-rule="evenodd" d="M${-r} 0a${r} ${r} 0 1 0 ${s} 0a${r} ${r} 0 1 0 ${-s} 0ZM${-r * 0.62} 0a${r * 0.62} ${r * 0.62} 0 1 0 ${s * 0.62} 0a${r * 0.62} ${r * 0.62} 0 1 0 ${-s * 0.62} 0Z"/>`,
    `<path transform="scale(${s / 22}) translate(-12 -12)" d="${STAR}" vector-effect="non-scaling-stroke"/>`,
  ][[2, 0, 5, 4, 1, 3][n % 6]] // by position, so neighbours always differ;
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><g class="${isNew ? 'drop' : ''}" fill="var(--${col})">${body}</g></g>`;
}
function doneOnDay(ds, now) {
  return L.itemsOn(state.items, ds).filter((i) => i.kind === 'meeting' && L.statusOf(i, ds, now) === 'done')
    .concat(local().filter((i) => i.kind === 'task' && i.status === 'done' && (i.doneOn || i.date) === ds));
}
function headerHTML(now) {
  const t = today(), wk = L.weekDays(cursor);
  const sameMonth = wk[0].slice(0, 7) === wk[6].slice(0, 7);
  const [main, mark, unit] = {
    day: [fmt(cursor, { weekday: 'long' }), fmt(cursor, { month: 'short', day: 'numeric' }), 'day'],
    week: ['Week of', fmt(wk[0], { month: 'short', day: 'numeric' }), 'week'],
    month: [fmt(cursor, { month: 'long' }), cursor.slice(0, 4), 'month'],
    board: ['Your', 'board', ''],
  }[view];
  const sub = { week: `${fmt(wk[0], { month: 'long', day: 'numeric' })} to ${fmt(wk[6], sameMonth ? { day: 'numeric' } : { month: 'long', day: 'numeric' })}` }[view];
  const away = view === 'day' ? cursor !== t : view === 'week' ? !wk.includes(t) : view === 'month' ? cursor.slice(0, 7) !== t.slice(0, 7) : false;
  $('#heading').innerHTML = `<div class="hello"><p>${L.greeting(now.getHours())}${state.me.name ? `, <button data-act="name" data-f="name" title="Change your name">${esc(state.me.name)}</button>` : '. <button class="ask" data-act="name" data-f="name">Add your name</button>'}</p><p class="mantra"><span class="sr">Today's mantra: </span>${pickFor(MANTRAS, t)}</p></div><h1>${main} <span class="mark">${mark}</span></h1>
    <div class="step">${unit ? `<button class="btn small" data-act="move" data-n="-1" data-f="prev" aria-label="Previous ${unit}">Back</button>
    <button class="btn small" data-act="move" data-n="1" data-f="next" aria-label="Next ${unit}">Next</button>` : ''}
    ${away ? '<button class="btn small yellow" data-act="today" data-f="today">Go to today</button>' : ''}${sub ? `<span class="muted">${sub}</span>` : ''}<span class="muted" title="Times are shown in this device&#39;s time zone, ${esc(zone())}">${clock(fromMin(now.getHours() * 60 + now.getMinutes()))} ${esc(zoneName(zone(), +now))}</span></div>`;
  const [text, who, from] = pickFor(QUOTES, t);
  $('#quote').innerHTML = `<blockquote>${esc(text)}</blockquote><figcaption><b>${esc(who)}</b>${from ? `, ${esc(from)}` : ''}</figcaption>`;
  const day = view === 'day' ? cursor : t, done = doneOnDay(day, now);
  const dots = (x, y) => Array.from({ length: 24 }, (_, i) => `<circle cx="${x + (i % 6) * 20}" cy="${y + Math.floor(i / 6) * 20}" r="4"/>`).join('');
  $('#art').innerHTML = `<svg viewBox="0 0 720 300" preserveAspectRatio="xMaxYMax slice" role="img" aria-label="${done.length} finished ${day === t ? 'today' : 'that day'}, one shape for each">
    <g fill="var(--ink)" opacity=".4" class="dotgrid">${dots(300, 40)}</g><g stroke="var(--ink)" stroke-width="3.500" stroke-linejoin="round">${done.slice(-SLOTS.length).map((i, n) => shape(i.id, color(i), n, i.id === fresh)).join('')}</g>
    <g class="ghost">${SLOTS.slice(0, 3).map((_, n) => (n < done.length ? '' : shape('ghost' + n, 'paper', n))).join('')}</g></svg>`;
  fresh = '';
  $('#nav').innerHTML = VIEWS.map(([k, n, g], i) => `<button data-act="view" data-v="${k}" data-f="nav-${k}" ${view === k ? 'aria-current="page"' : ''}>${glyph(g)}<span>${n}</span><kbd aria-hidden="true">${i + 1}</kbd></button>`).join('');
}
let timerKey = '';
const ongoingTask = () => state.items.filter((i) => i.kind === 'task' && i.status === 'ongoing').sort((a, b) => a.sample - b.sample)[0];
function tickTimer(now) {
  if (view === 'home') home.tick(now);
  let label, ms = null, act = '', task = '';
  const next = focus ? null : L.nextMeeting(state.items, now);
  if (focus) {
    const t = state.items.find((i) => i.id === focus.id);
    if (!t) { focus = null; saveFocus(); return tickTimer(now); }
    ms = focus.end ? focus.end - now : focus.left;
    if (ms <= 0) {
      state.items = state.items.map((i) => (i.id === t.id ? { ...i, focus: i.focus + 25 } : i));
      focus = null; saveFocus(); notify('Focus time is up', t.title); commit(); return tickTimer(now);
    }
    label = `Focusing on ${t.title}`;
    act = `<button class="btn small" data-act="focusPause">${focus.end ? 'Pause' : 'Resume'}</button><button class="btn small" data-act="focusStop">Stop</button><button class="btn small" data-act="sounds">Sound</button>`;
  } else if (next && toDate(next.ds, next.item.time) - now < 864e5) {
    ms = toDate(next.ds, next.item.time) - now; label = `until ${next.item.title}`;
  } else label = next ? `Next: ${next.item.title}, ${short(next.ds)}` : 'No meetings coming up';
  const going = focus ? null : ongoingTask();
  if (going) {
    task = `<span class="eyebrow">Ongoing</span><button class="title" data-act="edit" data-id="${going.id}" data-ds="${going.date}">${esc(going.title)}</button>`;
    act = `<button class="btn small dark" data-act="focus" data-id="${going.id}" aria-label="Focus for 25 minutes: ${esc(going.title)}">Focus 25 min</button><button class="btn small" data-act="done" data-id="${going.id}" aria-label="Done: ${esc(going.title)}">Done</button>`;
  }
  const s = ms === null ? 0 : Math.ceil(ms / 1000), two = (n) => String(Math.floor(n)).padStart(2, '0');
  const face = ms === null ? clock(fromMin(now.getHours() * 60 + now.getMinutes())) : `${two(s / 3600)}:${two((s / 60) % 60)}:${two(s % 60)}`;
  const key = [label, task, act, task && ms === null].join('|');
  if (key !== timerKey) { timerKey = key; // With no meeting to count down to, the ongoing task takes the whole box.
    $('#timer').innerHTML = `${task && ms === null ? '' : `<b id="face" role="timer"></b><span>${esc(label)}</span>`}${task ? `<p class="${ms === null ? 'solo' : ''}">${task}</p>` : ''}${act ? `<div>${act}</div>` : ''}`; }
  if ($('#face')) $('#face').textContent = face;
}

/* ---------- cards ---------- */
function meta(i, ds) {
  const t = today(), b = [];
  if (i.time) b.push(`<span class="mono">${clock(i.time)}</span>`);
  if (i.kind === 'meeting') b.push(`<span>${length(i.dur)}</span>`);
  if (L.isOverdue(i, t)) b.push(`<span class="tag pink">Overdue, ${short(i.date)}</span>`);
  else if (ds === 'show' && i.date) b.push(`<span>${relDay(i.date)}</span>`);
  else if (!i.date) b.push('<span>No date</span>');
  if (i.important) b.push('<span class="tag yellow">Important</span>');
  b.push(`<span class="area"><i style="background:var(--${color(i)})"></i>${AREAS[i.area].name}</span>`);
  if (i.repeat !== 'none') b.push(`<span>${REPEATS[i.repeat]}</span>`);
  if (i.focus) b.push(`<span>${length(i.focus)} focused</span>`);
  return `<p class="meta">${b.join('')}</p>`;
}
const act = (a, i, label, cls = '') => `<button class="btn small ${cls}" data-act="${a}" data-id="${i.id}" data-f="${a}-${i.id}" aria-label="${label}: ${esc(i.title)}">${label}</button>`;
function card(i, { ds = i.date, status = i.status, showDate = false, drag = false } = {}) {
  const meeting = i.kind === 'meeting', n = i.steps.filter((s) => s.done).length;
  const steps = !i.steps.length ? '' : status === 'ongoing' && !meeting
    ? `<ul class="steps">${i.steps.map((s, k) => `<li><label><input type="checkbox" data-act="stepDone" data-id="${i.id}" data-k="${k}" data-f="s-${i.id}-${k}" ${s.done ? 'checked' : ''}><span>${esc(s.text)}</span></label></li>`).join('')}</ul>`
    : `<p class="muted">${n} of ${i.steps.length} steps done</p>`;
  const btns = meeting ? (link(i.place) && status !== 'done' ? `<a class="btn small dark" href="${esc(link(i.place))}" target="_blank" rel="noopener">Join</a>` : '')
    : (link(i.place) ? `<a class="btn small" href="${esc(link(i.place))}" target="_blank" rel="noopener" aria-label="Open link: ${esc(i.title)}">Open link</a>` : '') + (status === 'pending' ? act('start', i, 'Start', 'blue') + act('done', i, 'Done')
    : status === 'ongoing' ? act('done', i, 'Done', 'green') + (focus?.id === i.id ? '' : act('focus', i, 'Focus')) + act('reopen', i, 'Not now') : act('reopen', i, 'Reopen'));
  return `<li class="card ${status}" ${drag ? `draggable="true" data-id="${i.id}"` : ''}>${glyph(status)}
    <div class="body"><button class="title" data-act="edit" data-id="${i.id}" data-ds="${ds}" data-f="t-${i.id}-${ds}"><span class="sr">${STATUS[status]}: </span>${esc(i.title)}</button>
    ${meta(i, showDate ? 'show' : ds)}${meeting && i.place && !link(i.place) ? `<p class="muted">${esc(i.place)}</p>` : ''}${steps}${btns ? `<div class="acts">${btns}</div>` : ''}</div></li>`;
}

/* ---------- day ---------- */
function banner(now) {
  const t = today();
  const live = L.itemsOn(state.items, t).find((i) => i.kind === 'meeting' && L.statusOf(i, t, now) === 'ongoing');
  const going = state.items.find((i) => i.id === focus?.id) || ongoingTask();
  const next = local().filter((i) => i.kind === 'task' && i.status === 'pending' && i.date && i.date <= t).sort((a, b) => b.important - a.important || a.date.localeCompare(b.date))[0];
  const wrap = (k, a, title, c, b) => `<section class="banner ${k}" aria-label="Right now">${glyph(k === 'live' ? 'tri' : 'ongoing')}<div><p>${a}</p><h2>${title}</h2><p>${c}</p></div><div class="acts">${b}</div></section>`;
  if (live) {
    const left = Math.ceil((toDate(t, live.time).getTime() + live.dur * 6e4 - now) / 6e4);
    return wrap('live', 'Meeting now', esc(live.title), `Ends in ${length(left)}${live.place && !link(live.place) ? `, ${esc(live.place)}` : ''}`,
      link(live.place) ? `<a class="btn dark" href="${esc(link(live.place))}" target="_blank" rel="noopener">Join</a>` : `<button class="btn dark" data-act="edit" data-id="${live.id}" data-ds="${t}" data-f="live">Open notes</button>`);
  }
  if (going) return wrap('', focus?.id === going.id ? 'Focusing' : 'Ongoing', esc(going.title), going.steps.length ? `${going.steps.filter((s) => s.done).length} of ${going.steps.length} steps done` : AREAS[going.area].name,
    `${focus?.id === going.id ? '' : `<button class="btn dark" data-act="focus" data-id="${going.id}" data-f="b-focus">Focus for 25 min</button>`}<button class="btn" data-act="done" data-id="${going.id}" data-f="b-done">Done</button>`);
  if (next) return wrap('', 'Nothing ongoing', esc(next.title), 'Up next on your list', `<button class="btn dark" data-act="start" data-id="${next.id}" data-f="b-start">Start</button>`);
  return wrap('', 'Nothing ongoing', 'Your list is clear', 'Add something when you are ready.', '<button class="btn dark" data-act="new" data-f="b-new">New task</button>');
}
function rail(now) {
  const cols = ['blue', 'pink', 'yellow', 'green', 'purple', 'orange'], t = today();
  const days = Array.from({ length: 7 }, (_, n) => addDays(cursor, n)).map((ds) => [ds, L.itemsOn(state.items, ds).filter((i) => i.time)]).filter(([, l]) => l.length);
  return `<aside class="panel rail" aria-labelledby="sch"><h2 id="sch">Schedule</h2>${days.map(([ds, list]) => `
    <h3 class="pill" style="background:var(--${cols[L.daysBetween(cursor, ds) % 6]})">${ds === t ? `Today, ${fmt(ds, { month: 'short', day: 'numeric' })}` : short(ds)}</h3><ul>${list.map((i) => {
      const s = L.statusOf(i, ds, now);
      return `<li class="${s}"><time datetime="${ds}T${i.time}">${clock(i.time)}</time><div><button class="title" data-act="edit" data-id="${i.id}" data-ds="${ds}" data-f="r-${i.id}-${ds}">${esc(i.title)}</button>${i.kind === 'meeting' && s === 'ongoing' ? '<b class="now">Now</b>' : ''}<small>${i.kind === 'task' ? 'Task' : link(i.place) ? 'Online' : esc(i.place)}</small></div></li>`;
    }).join('')}</ul>`).join('') || '<p class="muted">No meetings in the next 7 days.</p>'}
    <button class="btn small" data-act="newMeeting" data-f="nm">New meeting</button></aside>`;
}
function dayView(now) {
  const t = today(), isToday = cursor === t, order = { ongoing: 0, pending: 1, done: 2 };
  const list = local().filter((i) => i.kind === 'task' && (i.date === cursor || (isToday && (i.status === 'ongoing' || L.isOverdue(i, t) || (i.status === 'done' && i.doneOn === t)))))
    .sort((a, b) => order[a.status] - order[b.status] || L.isOverdue(b, t) - L.isOverdue(a, t) || b.important - a.important || (a.time || '99').localeCompare(b.time || '99'));
  const shown = list.filter((i) => filter === 'all' || i.status === filter);
  const late = isToday ? list.filter((i) => L.isOverdue(i, t)).length : 0;
  const someday = isToday && filter !== 'done' && filter !== 'ongoing' ? state.items.filter((i) => i.kind === 'task' && !i.date && i.status === 'pending') : [];
  const wk = L.weekDays(cursor), goals = state.goals.filter((g) => g.week === wk[0]);
  return `<div class="cols"><div class="main">${isToday ? banner(now) : ''}
    <div class="head"><h2>Tasks <span class="count">${list.length}</span></h2>
      <div class="seg" role="group" aria-label="Show">${['all', 'pending', 'ongoing', 'done'].map((f) => `<button data-act="filter" data-v="${f}" data-f="f-${f}" aria-pressed="${filter === f}">${f === 'all' ? 'All' : STATUS[f]}</button>`).join('')}</div></div>
    ${late ? `<p class="note"><span>${late} overdue</span><button class="btn small" data-act="sweep" data-f="sweep">Move to today</button></p>` : ''}
    ${shown.length ? `<ul class="cards">${shown.map((i) => card(i)).join('')}</ul>` : `<p class="empty">${list.length ? `No ${STATUS[filter].toLowerCase()} tasks.` : 'No tasks on this day. Type one in the box above to add it.'}</p>`}
    ${someday.length ? `<h2 class="sub">Someday</h2><ul class="cards">${someday.map((i) => card(i)).join('')}</ul>` : ''}
    <div class="extras">
      <section class="panel"><h2>Habits</h2><table class="habits"><thead><tr><th scope="col"><span class="sr">Habit</span></th>${wk.map((d) => `<th scope="col" class="${d === t ? 'is' : ''}"><abbr title="${fmt(d, { weekday: 'long' })}">${fmt(d, { weekday: 'narrow' })}</abbr></th>`).join('')}<th><span class="sr">Remove</span></th></tr></thead>
        <tbody>${state.habits.map((h, n) => { const k = L.streak(h.days, t); return `<tr><th scope="row">${esc(h.name)}<small>${k > 1 ? `${k} days in a row` : ''}</small></th>${wk.map((d) => `<td><button class="hb ${['green', 'pink', 'blue', 'orange', 'purple'].map((c) => 'c-' + c)[n % 5]}" data-act="habit" data-id="${h.id}" data-ds="${d}" data-f="h-${h.id}-${d}" aria-pressed="${!!h.days[d]}" aria-label="${esc(h.name)}, ${short(d)}" ${d > t ? 'disabled' : ''}></button></td>`).join('')}<td><button class="x" data-act="delHabit" data-id="${h.id}" aria-label="Remove ${esc(h.name)}">&times;</button></td></tr>`; }).join('')}</tbody></table>
        <form data-form="habit" class="mini"><input name="v" data-f="nh" maxlength="60" aria-label="New habit" placeholder="New habit" required><button class="btn small">Add</button></form></section>
      <section class="panel"><h2>Goals this week</h2><ul class="goals">${goals.map((g) => `<li><label><input type="checkbox" data-act="goal" data-id="${g.id}" data-f="g-${g.id}" ${g.done ? 'checked' : ''}><span>${esc(g.text)}</span></label><button class="x" data-act="delGoal" data-id="${g.id}" aria-label="Remove ${esc(g.text)}">&times;</button></li>`).join('') || '<li class="muted">Pick one to three things that matter most.</li>'}</ul>
        <form data-form="goal" class="mini"><input name="v" data-f="ng" maxlength="200" aria-label="New goal" placeholder="New goal" required><button class="btn small">Add</button></form></section>
      <section class="panel wide"><h2><label for="note">Notes for ${relDay(cursor).toLowerCase() === 'today' ? 'today' : relDay(cursor)}</label></h2><textarea id="note" data-ds="${cursor}" rows="4" maxlength="20000" placeholder="Anything you want to remember">${esc(state.notes[cursor] || '')}</textarea></section>
    </div></div>${rail(now)}</div>`;
}

/* ---------- week ---------- */
const HOUR = 52;
let range = [7, 21];
function weekView(now) {
  const t = today(), days = L.weekDays(cursor).map((ds) => ({ ds, list: L.itemsOn(state.items, ds) }));
  const timed = days.flatMap((d) => d.list.filter((i) => i.time));
  range = [Math.min(7, ...timed.map((i) => Math.floor(toMin(i.time) / 60))), Math.min(24, Math.max(21, ...timed.map((i) => Math.ceil((toMin(i.time) + i.dur) / 60))))];
  const [a, b] = range, y = (m) => ((m - a * 60) / 60) * HOUR;
  const chip = (i, ds, style = '', small = false) => { const s = L.statusOf(i, ds, now); return `<button class="block ${s} ${i.kind}${small ? ' tight' : ''}" style="--c:var(--${color(i)});${style}" data-act="edit" data-id="${i.id}" data-ds="${ds}" data-f="w-${i.id}-${ds}" ${i.kind === 'meeting' && i.repeat !== 'none' ? '' : 'draggable="true"'}><b>${esc(i.title)}</b>${i.time ? `<small>${clock(i.time)}</small>` : ''}<span class="sr">, ${STATUS[s]}</span></button>`; };
  return `<p class="hint"><span class="mouse">Drag to reschedule. Click an empty slot to add a meeting.</span><span class="touch">Tap a plan to move or edit it. Tap an empty slot to add a meeting.</span></p><div class="week" tabindex="0" role="region" aria-label="Week calendar"><div class="wgrid">
    <div class="corner"></div>${days.map(({ ds }) => `<button class="dayhead ${ds === t ? 'is' : ''}" data-act="openDay" data-ds="${ds}" data-f="d-${ds}">${fmt(ds, { weekday: 'short' })} <b>${+ds.slice(8)}</b></button>`).join('')}
    <div class="corner lab">Any time</div>${days.map(({ ds, list }) => `<div class="anytime" data-drop="${ds}">${list.filter((i) => !i.time).map((i) => chip(i, ds)).join('')}</div>`).join('')}
    <div class="hours" style="height:${(b - a) * HOUR}px">${Array.from({ length: b - a }, (_, n) => `<span style="top:${n * HOUR}px">${H12 ? `${(n + a) % 12 || 12}${n + a < 12 ? 'am' : 'pm'}` : fromMin((n + a) * 60)}</span>`).join('')}</div>
    ${days.map(({ ds, list }) => `<div class="daycol ${ds === t ? 'is' : ''}" data-drop="${ds}" data-slot="${ds}" style="height:${(b - a) * HOUR}px;--h:${HOUR}px">${L.layoutLanes(list.filter((i) => i.time).map((i) => { const s = toMin(i.time); return { i, start: s, end: Math.min(b * 60, s + Math.max(i.dur, 30)) }; })).map((k) => chip(k.i, ds, `top:${y(k.start) + 1}px;height:${y(k.end) - y(k.start) - 2}px;left:${(k.lane / k.lanes) * 100}%;width:${100 / k.lanes}%`, k.end - k.start < 60)).join('')}${ds === t && now.getHours() >= a && now.getHours() < b ? `<i class="nowline" style="top:${y(now.getHours() * 60 + now.getMinutes())}px"></i>` : ''}</div>`).join('')}
  </div></div>`;
}

/* ---------- month ---------- */
function monthView(now) {
  const t = today(), m = cursor.slice(0, 7);
  return `<p class="hint"><span class="mouse">Drag to another day, or pick a day to open it.</span><span class="touch">Tap a day to open it.</span></p><div class="month">${L.weekDays(cursor).map((d) => `<div class="mh">${fmt(d, { weekday: 'short' })}</div>`).join('')}${L.monthGrid(cursor).map((ds) => {
    const l = L.itemsOn(state.items, ds), top = l.slice(0, l.length > 3 ? 2 : 3);
    return `<div class="cell ${ds.slice(0, 7) === m ? '' : 'out'} ${ds === t ? 'is' : ''}" data-drop="${ds}"><button class="num" data-act="openDay" data-ds="${ds}" data-f="m-${ds}" aria-label="${short(ds)}, ${l.length} planned">${+ds.slice(8)}</button>
      ${top.map((i) => `<button class="chip ${L.statusOf(i, ds, now)}" style="--c:var(--${color(i)})" data-act="edit" data-id="${i.id}" data-ds="${ds}" data-f="c-${i.id}-${ds}" ${i.kind === 'meeting' && i.repeat !== 'none' ? '' : 'draggable="true"'}>${esc(i.title)}</button>`).join('')}
      ${l.length > top.length ? `<button class="more" data-act="openDay" data-ds="${ds}">${l.length - top.length} more</button>` : ''}<span class="dots" aria-hidden="true">${l.slice(0, 5).map((i) => `<i style="background:var(--${color(i)})"></i>`).join('')}</span></div>`;
  }).join('')}</div>`;
}

/* ---------- board ---------- */
function boardView(now) {
  const t = today(), from = addDays(t, -7), cols = { pending: [], ongoing: [], done: [] };
  for (const i of local()) {
    if (boardArea && i.area !== boardArea) continue;
    if (i.kind === 'task') { if (i.status !== 'done' || (i.doneOn || i.date) >= from) cols[i.status].push({ i, ds: i.date }); continue; }
    // A meeting appears once: live now, else its next time, else when it last ended.
    let hit = null;
    for (let n = 0; n < 62 && !hit; n++) { const ds = addDays(t, n), x = L.itemsOn([i], ds)[0]; if (x && L.statusOf(x, ds, now) !== 'done') hit = { i: x, ds }; }
    if (!hit) { const x = L.firstLocal(i, zone()); hit = { i: x, ds: x.date }; }
    if (hit.ds >= from) cols[L.statusOf(hit.i, hit.ds, now)].push(hit);
  }
  const key = (x) => (x.ds || '9999') + (x.i.time || '99');
  cols.pending.sort((a, b) => key(a).localeCompare(key(b))); cols.ongoing.sort((a, b) => key(a).localeCompare(key(b)));
  cols.done.sort((a, b) => (b.i.doneOn || b.ds).localeCompare(a.i.doneOn || a.ds));
  const hint = { pending: 'Nothing waiting.', ongoing: 'Press Start on a task to move it here.', done: 'Finished work from the last 7 days shows here.' };
  return `<div class="head"><p class="hint"><span class="mouse">Drag tasks between columns. Meetings move by themselves.</span><span class="touch">Use the buttons to move tasks. Meetings move by themselves.</span></p><div class="seg" role="group" aria-label="Area"><button data-act="area" data-v="" data-f="a-" aria-pressed="${!boardArea}">All</button>${Object.entries(AREAS).map(([k, v]) => `<button data-act="area" data-v="${k}" data-f="a-${k}" aria-pressed="${boardArea === k}">${v.name}</button>`).join('')}</div></div>
  <div class="board">${Object.entries(cols).map(([s, l]) => `<section class="lane ${s}" data-status="${s}" aria-labelledby="l-${s}"><h2 id="l-${s}">${glyph(s)}${STATUS[s]} <span class="count">${l.length}</span></h2>${l.length ? `<ul>${l.map(({ i, ds }) => card(i.kind === 'meeting' ? { ...i, date: ds } : i, { ds, status: s, showDate: true, drag: i.kind === 'task' })).join('')}</ul>` : `<p class="empty">${hint[s]}</p>`}</section>`).join('')}</div>`;
}

/* ---------- render ---------- */
let dragging = null;
function render() {
  const now = new Date(), a = document.activeElement, keep = a?.dataset?.f, old = $('.week'), pos = old && [old.scrollLeft, old.scrollTop];
  document.body.classList.toggle('athome', view === 'home'); $('#home').hidden = view !== 'home';
  if (view === 'home') { tickTimer(now); return home.render(new Date()); }
  headerHTML(now); tickTimer(now);
  const hasSample = [...state.items, ...state.habits, ...state.goals].some((x) => x.sample);
  $('#view').innerHTML = (hasSample ? '<p class="sample"><span class="dash">Example</span><span>Sample plans, so you can look around.</span><button class="btn small" data-act="clearSamples">Clear them</button></p>' : '')
    + { day: dayView, week: weekView, month: monthView, board: boardView }[view](now);
  if (keep) { const el = document.querySelector(`[data-f="${CSS.escape(keep)}"]`); if (el && el !== document.activeElement) el.focus({ preventScroll: true }); }
  const wk = $('.week');
  if (wk) {
    if (pos) [wk.scrollLeft, wk.scrollTop] = pos;
    else { const c = $('.daycol.is'); if (c) wk.scrollLeft = c.offsetLeft - 60; }
  }
}
function go(v, ds) {
  view = v; if (ds) cursor = ds;
  history.replaceState(null, '', '#' + v); render();
}

let toastTimer, undoFn = null;
function toast(msg, undo) {
  undoFn = undo || null; const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button class="btn small" data-act="undo">Undo</button>' : ''}`;
  el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 8000 : 5000);
}
function change(fn, msg) { // every edit that can lose something goes through here, so it can be undone
  const before = structuredClone(state); fn(); commit();
  const after = structuredClone(state);
  // Reverse only this edit, so anything that synced in since then stays.
  if (msg) toast(msg, () => { state = { ...state, ...L.mergeStates(after, before, state) }; commit(); toast('Undone'); });
}
function notify(title, body) {
  toast(`${title}: ${body}`);
  if (inExtension) return; // its background worker sends these, even with no page open
  if (state.remind && 'Notification' in window && Notification.permission === 'granted') { try { new Notification(title, { body, icon: 'icon.svg' }); } catch { /* the toast covers it */ } }
}
function status(id, s) {
  const t = state.items.find((i) => i.id === id); if (!t || t.kind !== 'task') return;
  const before = state.items, words = { done: 'Finished', ongoing: 'Started', pending: 'Moved to pending' };
  state.items = L.setStatus(state.items, id, s, today()); if (s === 'done') { fresh = id; if (focus?.id === id) { focus = null; saveFocus(); } }
  if (before !== state.items) { commit(); toast(`${words[s]}: ${t.title}`, s === 'done' ? () => { state.items = L.setStatus(state.items, id, t.status, today()); commit(); toast('Undone'); } : null); }
}

/* ---------- editor ---------- */
let editing = null;
function openEditor(item, ds) {
  editing = { item, ds: ds || item.date, isNew: !byId(item.id) };
  const away = item.time && item.tz && item.tz !== zone();
  const i = editing.shown = item.date ? L.firstLocal(item, zone()) : item, opt = (o, v) => Object.entries(o).map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n.name || n}</option>`).join('');
  const series = i.kind === 'meeting' && i.repeat !== 'none' && !editing.isNew;
  $('#editor').innerHTML = `<form id="ed" method="dialog" novalidate><button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button><h2>${editing.isNew ? 'New' : 'Edit'} <span id="kindWord">${i.kind}</span></h2>
    <div class="seg" role="radiogroup" aria-label="Type">${['task', 'meeting'].map((k) => `<label><input type="radio" name="kind" value="${k}" ${i.kind === k ? 'checked' : ''}><span>${k === 'task' ? 'Task' : 'Meeting'}</span></label>`).join('')}</div>
    <label class="fld">Title<input name="title" maxlength="200" value="${esc(i.title)}" autofocus></label>
    <div class="row"><label class="fld">Date<input type="date" name="date" value="${i.date}"></label><label class="fld">Time<input type="time" name="time" value="${i.time}"></label><label class="fld">Minutes<input type="number" name="dur" min="5" max="1440" step="5" value="${i.dur}"></label></div>
    ${away ? `<p class="muted">Set for ${clock(item.time)} ${esc(zoneName(item.tz, L.instant(item.date, item.time, item.tz)))}. Shown here in ${esc(zoneName(zone(), L.instant(item.date, item.time, item.tz)))}.</p>` : ''}
    <div class="row"><label class="fld">Area<select name="area">${opt(AREAS, i.area)}</select></label><label class="fld">Repeat<select name="repeat">${opt(REPEATS, i.repeat)}</select></label><label class="fld only-task">Status<select name="status">${opt(STATUS, i.status)}</select></label></div>
    <label class="fld ${i.kind === 'task' && i.place ? '' : 'only-meeting'}">Place or link<input name="place" maxlength="500" value="${esc(i.place)}"></label>
    <label class="fld only-task">Steps, one per line<textarea name="steps" rows="3">${esc(i.steps.map((s) => s.text).join('\n'))}</textarea></label>
    <label class="fld">Notes<textarea name="notes" rows="3" maxlength="5000">${esc(i.notes)}</textarea></label>
    <label class="chk"><input type="checkbox" name="important" ${i.important ? 'checked' : ''}><span>Important</span></label>
    ${series ? '<p class="muted">Changes apply to every repeat.</p>' : ''}<p class="err" id="err" role="alert"></p>
    <div class="acts"><button class="btn dark" value="save">Save</button><button class="btn" type="button" data-act="closeEd">Cancel</button>${editing.isNew ? '' : `<span class="grow"></span>${series ? '<button class="btn" type="button" data-act="skip">Skip this one</button>' : ''}<button class="btn pink" type="button" data-act="del">Delete${series ? ' all' : ''}</button>`}</div></form>`;
  const f = $('#ed'); f.dataset.kind = i.kind;
  f.onchange = (e) => { if (e.target.name === 'kind') { f.dataset.kind = e.target.value; $('#kindWord').textContent = e.target.value; } };
  f.onsubmit = (e) => { e.preventDefault(); saveEditor(f); };
  if (!$('#editor').open) $('#editor').showModal();
}
function saveEditor(f) {
  const d = Object.fromEntries(new FormData(f)), i = editing.item;
  const fail = (m, n) => { $('#err').textContent = m; f.elements[n].focus(); };
  if (!d.title.trim()) return fail('Add a title.', 'title');
  if (d.kind === 'meeting' && !d.date) return fail('Pick a date for this meeting.', 'date');
  if (d.kind === 'meeting' && !d.time) return fail('Pick a time for this meeting.', 'time');
  if (d.repeat !== 'none' && !d.date) return fail('Pick a date for the first one.', 'date');
  const old = [...i.steps], steps = d.steps.split('\n').map((s) => s.trim()).filter(Boolean).map((text) => { const k = old.findIndex((s) => s.text === text); return k < 0 ? { text, done: false } : old.splice(k, 1)[0]; });
  // Untouched times keep the zone they were set in; a new time belongs to this device's zone.
  const { shown } = editing, tz = zone(), moved = d.date !== shown.date || d.time !== shown.time;
  const when = moved ? { date: d.date, time: d.time, tz, skip: i.skip.map((s) => L.shift(i, s, tz).date) } : { date: i.date, time: i.time, tz: i.tz };
  const next = L.cleanItem({ ...i, ...d, important: 'important' in d, steps, status: i.status, sample: false, ...when });
  const now = byId(i.id), saved = now ? L.mergeRecord(i, next, now) : next; // keep edits that synced in while this was open
  $('#editor').close();
  if (now) state.items = state.items.map((x) => (x.id === i.id ? saved : x)); else state.items.push(saved);
  if (next.kind === 'task' && d.status !== i.status) { state.items = L.setStatus(state.items, i.id, d.status, today()); if (d.status === 'done') fresh = i.id; }
  commit(); toast(`Saved: ${next.title}`);
}
const blank = (o) => L.cleanItem({ title: 'x', dur: 30, area: 'work', tz: zone(), ...o });
const openNew = (o) => openEditor({ ...blank(o), title: '' });

/* ---------- search, menu, files ---------- */
function openFinder() {
  $('#finder').innerHTML = '<form method="dialog"><button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button><h2><label for="fq">Search</label></h2><input id="fq" type="search" placeholder="Title, place, note or area" autocomplete="off" autofocus><ul id="hits" class="cards one"></ul></form>';
  $('#finder form').addEventListener('submit', (e) => e.preventDefault());
  $('#fq').oninput = () => {
    const q = $('#fq').value.trim().toLowerCase(), now = new Date();
    const hit = q ? state.items.map((i) => (i.date ? L.firstLocal(i, zone()) : i)).filter((i) => [i.title, i.place, i.notes, AREAS[i.area].name, ...i.steps.map((s) => s.text)].join('\n').toLowerCase().includes(q)).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 30) : [];
    $('#hits').innerHTML = hit.map((i) => `<li class="card">${glyph(L.statusOf(i, i.date, now))}<div class="body"><button type="button" class="title" data-act="edit" data-id="${i.id}" data-ds="${i.date}">${esc(i.title)}</button>${meta(i, 'show')}</div></li>`).join('') || (q ? '<li class="muted">No matches. Try a shorter word.</li>' : '');
  };
  $('#finder').showModal();
}
// Chrome extensions only run in desktop browsers built on Chromium.
const canExtend = !inExtension && !!navigator.userAgentData?.brands.some((b) => b.brand === 'Chromium') && !navigator.userAgentData.mobile;
if (location.search === '?newtab') history.replaceState(null, '', location.pathname + location.hash); // sent by version 1.0 of the extension
function openInstall() {
  $('#installer').innerHTML = `<form method="dialog"><button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button><h2>Planmint for Chrome</h2>
    <p>Save any page or text as a task, get reminders even when Planmint is closed, and start each new tab with a calm page: the time, your one focus and your shortcuts. It takes about a minute to add.</p>
    <ol class="how"><li><a class="btn dark" href="planmint-new-tab.zip" download autofocus>Download the extension</a><p>Then unzip it: double-click on a Mac, or right-click and choose Extract All on Windows. Keep the folder, because Chrome runs the extension from it.</p></li>
    <li>Click <button type="button" class="tag mono" data-act="copyExt" title="Copy">chrome://extensions</button> to copy it, then paste it into the address bar and press Enter.</li>
    <li>Turn on <b>Developer mode</b>, at the top right.</li>
    <li>Click <b>Load unpacked</b> and choose the unzipped folder.</li>
    <li>Open a new tab. If Chrome asks about the change, choose <b>Keep it</b>. Then pin Planmint from the puzzle-piece button, so it is always one click away.</li></ol>
    <p class="muted">It works offline and shares your Planmint sign-in. It cannot see the other sites you visit. To stop using it, remove it on the same page.</p></form>`;
  $('#installer').showModal();
}
function openName() {
  $('#namer').innerHTML = `<form method="dialog"><button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button><h2><label for="myName">What should we call you?</label></h2><input id="myName" maxlength="40" autocomplete="given-name" placeholder="Your first name" value="${esc(state.me.name || '')}" autofocus><p class="muted">Used only to greet you. Leave it empty for no name.</p><div class="acts"><button class="btn dark">Save</button></div></form>`;
  $('#namer form').onsubmit = () => { const name = $('#myName').value.trim(); state.me = { ...state.me, name }; if (!name) delete state.me.name; commit(); };
  $('#namer').showModal();
}
function menu(open) {
  const m = $('#menu'); m.hidden = !open; $('#menuBtn').setAttribute('aria-expanded', open);
  if (open) m.innerHTML = `<button data-act="home">Start screen</button><button data-act="name">Your name: ${esc(state.me.name || 'not set')}</button>${canExtend ? '<button data-act="install">Get the Chrome extension</button>' : ''}<button data-act="remind">${inExtension ? 'Reminders' : 'Meeting reminders'}: ${state.remind ? 'on' : 'off'}</button><button data-act="sounds">Focus sounds</button><button data-act="tour">Show me around</button><button data-act="ics">Export to calendar (.ics)</button><button data-act="backup">Export backup</button><button data-act="restore">Import backup</button><p>Sign in to use the same plans on every device. Without an account they stay in this browser. Reminders appear 10 minutes before, ${inExtension ? 'even when Planmint is closed' : 'while this page is open'}. <a href="https://planmint.vercel.app/privacy.html" target="_blank" rel="noopener">Privacy</a></p>`;
}
function download(name, text, type) {
  const u = URL.createObjectURL(new Blob([text], { type })), a = Object.assign(document.createElement('a'), { href: u, download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
$('#file').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  let data; try { data = JSON.parse(await file.text()); } catch { data = null; }
  if (!Array.isArray(data?.items)) return toast('That file is not a Planmint backup. Choose the .json file you exported.');
  const next = stamp(L.cleanState(data)); if (!next.me.name) next.me = state.me; change(() => { state = next; }, `Imported ${next.items.length} plans`);
};

/* ---------- actions ---------- */
const byId = (id) => state.items.find((i) => i.id === id);
const ACT = {
  view: (d) => go(d.v), today: () => go(view, today()), openDay: (d) => go('day', d.ds),
  move: (d) => go(view, view === 'month' ? L.addMonths(cursor, +d.n) : addDays(cursor, d.n * (view === 'week' ? 7 : 1))),
  filter: (d) => { filter = d.v; render(); }, area: (d) => { boardArea = d.v; render(); },
  start: (d) => status(d.id, 'ongoing'), done: (d) => status(d.id, 'done'), reopen: (d) => status(d.id, 'pending'),
  edit: (d) => { const i = byId(d.id); if (i) { $('#finder').close(); openEditor(i, d.ds); } },
  new: () => openNew({ date: cursor }),
  newMeeting: () => openNew({ kind: 'meeting', date: cursor, time: fromMin(Math.min(1380, (new Date().getHours() + 1) * 60)) }),
  shut: (d, el) => el.closest('dialog').close(),
  closeEd: () => $('#editor').close(),
  del: () => { const { item } = editing; $('#editor').close(); change(() => { state.items = state.items.filter((i) => i.id !== item.id); }, `Deleted: ${item.title}`); },
  skip: () => { const { item, ds } = editing, occ = L.itemsOn([item], ds)[0]?.occ || ds; $('#editor').close(); change(() => { state.items = state.items.map((i) => (i.id === item.id ? { ...i, skip: [...i.skip, occ] } : i)); }, `Skipped ${item.title} on ${short(ds)}`); },
  stepDone: (d, el) => { state.items = state.items.map((i) => (i.id === d.id ? { ...i, steps: i.steps.map((s, k) => (k === +d.k ? { ...s, done: el.checked } : s)) } : i)); commit(); },
  sweep: () => { const t = today(); change(() => { state.items = state.items.map((i) => { const l = L.localize(i, zone()); return L.isOverdue(l, t) ? { ...i, date: t, time: l.time, tz: l.time && zone() } : i; }); }, 'Moved to today'); },
  habit: (d) => { state.habits = state.habits.map((h) => { if (h.id !== d.id) return h; const days = { ...h.days }; days[d.ds] ? delete days[d.ds] : (days[d.ds] = true); return { ...h, days }; }); commit(); },
  delHabit: (d) => change(() => { state.habits = state.habits.filter((h) => h.id !== d.id); }, 'Habit removed'),
  goal: (d, el) => { state.goals = state.goals.map((g) => (g.id === d.id ? { ...g, done: el.checked } : g)); commit(); },
  delGoal: (d) => change(() => { state.goals = state.goals.filter((g) => g.id !== d.id); }, 'Goal removed'),
  focus: (d) => { const i = byId(d.id); if (!i) return; focus = { id: i.id, end: Date.now() + 25 * 6e4 }; saveFocus(); if (i.status !== 'ongoing') state.items = L.setStatus(state.items, i.id, 'ongoing', today()); commit(); },
  focusPause: () => { focus = focus.end ? { id: focus.id, left: focus.end - Date.now() } : { id: focus.id, end: Date.now() + focus.left }; saveFocus(); view === 'home' ? render() : tickTimer(new Date()); },
  focusStop: () => { focus = null; saveFocus(); render(); },
  clearSamples: () => change(() => { for (const k of ['items', 'habits', 'goals']) state[k] = state[k].filter((x) => !x.sample); }, 'Samples cleared'),
  undo: () => { const f = undoFn; undoFn = null; f?.(); },
  install: () => { menu(false); openInstall(); }, tour: () => { menu(false); tour.open(); },
  copyExt: (d, el) => navigator.clipboard.writeText('chrome://extensions').then(() => { el.textContent = 'Copied'; setTimeout(() => { el.textContent = 'chrome://extensions'; }, 1500); }, () => getSelection().selectAllChildren(el)),
  links: () => home.editLinks(), backdrop: () => home.pickBackdrop(), sounds: () => { menu(false); openSounds(); }, home: () => { menu(false); go('home'); }, planner: () => go('day', today()),
  name: () => { menu(false); openName(); }, search: openFinder, account: () => { menu(false); account.open(); }, menu: () => menu($('#menu').hidden),
  remind: async () => {
    menu(false);
    if (!inExtension && !state.remind && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    state.remind = !state.remind; save();
    const ok = inExtension || 'Notification' in window && Notification.permission === 'granted';
    toast(!state.remind ? 'Reminders off' : ok ? 'Reminders on' : 'Reminders on, inside this page only. Allow notifications in your browser to get them elsewhere.');
  },
  ics: () => { menu(false); download('planmint.ics', L.toICS(state.items), 'text/calendar'); toast('Calendar file exported'); },
  backup: () => { menu(false); download(`planmint-${today()}.json`, JSON.stringify(state, null, 1), 'application/json'); toast('Backup exported'); },
  restore: () => { menu(false); $('#file').click(); },
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!e.target.closest('.tools')) menu(false);
  if (el) return ACT[el.dataset.act](el.dataset, el);
  const slot = e.target.closest('[data-slot]');
  if (slot) openNew({ kind: 'meeting', date: slot.dataset.slot, time: slotTime(slot, e.clientY) });
  if (e.target.matches('dialog')) { const r = e.target.getBoundingClientRect(); if (['finder', 'account', 'namer', 'installer', 'backdrop', 'soundbox', 'shortcuts'].includes(e.target.id) && !e.target.querySelector('.code') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) e.target.close(); }
});
document.addEventListener('submit', (e) => {
  const k = e.target.dataset.form; if (!k) return;
  e.preventDefault(); const v = e.target.elements.v.value.trim(); if (!v) return;
  if (k === 'habit') state.habits.push({ id: L.newId(), name: v, days: {}, sample: false });
  else state.goals.push({ id: L.newId(), text: v, week: L.weekStart(cursor), done: false, sample: false });
  commit();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'note') return;
  const { ds } = e.target.dataset; if (e.target.value) state.notes[ds] = e.target.value; else delete state.notes[ds]; save();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') menu(false);
  if (e.target.closest('input,textarea,select,dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key >= '1' && e.key <= '4') go(VIEWS[e.key - 1][0]);
  else if (e.key === '/') { e.preventDefault(); $(view === 'home' ? '#hs, #hq' : '#q')?.focus(); }
});

/* ---------- quick add ---------- */
let flip = false;
const quick = () => {
  const r = L.parseQuick($('#q').value, today());
  if (flip) r.kind = r.kind === 'task' ? 'meeting' : 'task';
  if (!r.date && view === 'day' && cursor !== today()) r.date = cursor; // adding while looking at another day
  return r;
};
function preview() {
  const box = $('#preview'); if (!$('#q').value.trim()) { box.innerHTML = ''; flip = false; return; }
  const r = quick();
  box.innerHTML = `<button type="button" class="tag" id="flip" aria-label="${r.kind}. Change type">${r.kind === 'task' ? 'Task' : 'Meeting'}, change</button><span class="tag ${r.date ? 'yellow' : ''}">${r.date ? relDay(r.date) : 'No date'}</span>${r.time ? `<span class="tag yellow">${clock(r.time)}, ${length(r.dur)}</span>` : ''}<span class="area"><i style="background:var(--${AREAS[r.area].color})"></i>${AREAS[r.area].name}</span>${r.important ? '<span class="tag pink">Important</span>' : ''}${r.repeat !== 'none' ? `<span class="tag">${REPEATS[r.repeat]}</span>` : ''}`;
  $('#flip').onclick = () => { flip = !flip; preview(); $('#flip').focus(); };
}
$('#q').oninput = preview;
$('#quick').onsubmit = (e) => {
  e.preventDefault(); if (!$('#q').value.trim()) return $('#q').focus();
  const r = quick();
  // Not enough to save yet: finish it in the editor instead of guessing.
  if (!r.title || (r.kind === 'meeting' && (!r.time || !r.date))) openEditor({ ...blank({ ...r, title: 'x' }), kind: r.kind, title: r.title });
  else { const i = L.cleanItem({ ...r, tz: zone() }); change(() => state.items.push(i), `Added: ${i.title}, ${i.date ? relDay(i.date).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase()) : 'no date'}`); }
  $('#q').value = ''; preview();
};

/* ---------- drag ---------- */
const slotTime = (col, y, off = 0) => fromMin(Math.round((range[0] * 60 + ((y - off - col.getBoundingClientRect().top) / HOUR) * 60) / 15) * 15);
document.addEventListener('dragstart', (e) => {
  const el = e.target.closest?.('[draggable=true]'); if (!el) return;
  dragging = { id: el.dataset.id, off: e.clientY - el.getBoundingClientRect().top, timed: !!el.closest('.daycol') };
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', el.dataset.id); document.body.classList.add('dragging');
});
const target = (e) => dragging && e.target.closest?.('[data-drop],[data-status]');
document.addEventListener('dragover', (e) => { const t = target(e); document.querySelectorAll('.over').forEach((x) => x !== t && x.classList.remove('over')); if (t) { e.preventDefault(); t.classList.add('over'); } });
document.addEventListener('dragend', () => { dragging = null; document.body.classList.remove('dragging'); document.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); });
document.addEventListener('drop', (e) => {
  const t = target(e); if (!t) return; e.preventDefault();
  const { id, off, timed } = dragging, i = local().find((x) => x.id === id); dragging = null; document.body.classList.remove('dragging'); if (!i) return;
  if (t.dataset.status) return status(id, t.dataset.status);
  const patch = { date: t.dataset.drop, time: i.time };
  if (t.dataset.slot) patch.time = slotTime(t, e.clientY, timed ? off : 0);
  else if (t.classList.contains('anytime')) { if (i.kind === 'meeting') return toast('A meeting needs a time. Drop it on an hour instead.'); patch.time = ''; }
  if (patch.date === i.date && patch.time === i.time) return render();
  patch.tz = patch.time && zone();
  change(() => { state.items = state.items.map((x) => (x.id === id ? { ...x, ...patch, sample: false } : x)); }, `Moved ${i.title} to ${short(patch.date)}${patch.time ? `, ${clock(patch.time)}` : ''}`);
});

/* ---------- account ---------- */
const typing = () => !!document.activeElement?.closest('#view input:not([type=checkbox]), #view textarea, #home input');
// Background redraws wait while someone is typing, dragging or mid-press, so nothing is swapped out under them.
let pressed = false, waiting = false;
function refresh() { waiting = !!dragging || pressed || typing(); if (!waiting) render(); }
const settle = () => setTimeout(() => { if (waiting) refresh(); });
document.addEventListener('pointerdown', () => { pressed = true; }, true);
for (const n of ['pointerup', 'pointercancel', 'dragend']) document.addEventListener(n, () => { pressed = false; settle(); }, true);
document.addEventListener('focusout', settle);
function setDoc(doc) { // plans arriving from the account
  state = stamp({ ...state, ...doc }); save();
  const n = $('#note');
  if (n && n === document.activeElement) { const v = state.notes[n.dataset.ds] || ''; if (n.value !== v) { const at = n.selectionStart; n.value = v; n.setSelectionRange(at, at); } }
  refresh();
}
account = createAccount({
  esc, toast, setDoc, getState: () => state, storageOk: () => !saveFailed,
  reload: () => { let raw = null; try { raw = localStorage.getItem(KEY); } catch { /* blocked */ } if (raw !== null) state = load(); },
  clearDevice: () => { state = { ...L.cleanState({}), remind: state.remind }; focus = null; saveFocus(); undoFn = null; $('#toast').classList.remove('on'); save(); render(); },
});

/* ---------- focus sounds ---------- */
// In the extension the background worker plays them, so they go on while you work in other tabs.
// Here on the website this tab plays, and a lock keeps two open tabs from playing at once.
function hum() {
  const { kind, volume } = readSound(), on = !inExtension && !!focus?.end && !!kind;
  if (on && humming) return player.play(kind, volume);
  if (on && !letGo) {
    let go; const until = new Promise((r) => { go = r; }); letGo = go;
    navigator.locks.request('planmint.sound', () => { if (letGo !== go) return; humming = true; hum(); return until; });
  } else if (!on && letGo) { letGo(); letGo = null; humming = false; if (!$('#soundbox').open) player.stop(); }
}
function openSounds() {
  const d = $('#soundbox'), s = readSound();
  d.innerHTML = `<form method="dialog"><button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button><h2>Focus sounds</h2><p class="muted">Plays while the focus timer runs${inExtension ? ', even when you move to another tab' : ', as long as this tab stays open'}.</p>
    <div class="sounds" role="group" aria-label="Sound"><button type="button" class="btn" data-sound="" aria-pressed="${!s.kind}">Off</button>${Object.entries(SOUNDS).map(([k, n]) => `<button type="button" class="btn" data-sound="${k}" aria-pressed="${s.kind === k}">${n}</button>`).join('')}</div>
    <label class="fld">Volume<input type="range" id="vol" min="5" max="100" value="${Math.round(s.volume * 100)}"></label></form>`;
  const set = (patch) => {
    const next = { ...readSound(), ...patch }; writeSound(next); mirror(state, focus);
    // A taste of the sound, unless the timer is already playing it.
    if (next.kind && !focus?.end) player.play(next.kind, next.volume); else if (!next.kind || inExtension) player.stop();
    hum();
  };
  d.onclick = (e) => { const b = e.target.closest('[data-sound]'); if (!b) return; set({ kind: b.dataset.sound }); d.querySelectorAll('[data-sound]').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
  $('#vol').oninput = (e) => set({ volume: e.target.value / 100 });
  d.onclose = () => { if (inExtension || !humming) player.stop(); render(); };
  d.showModal();
}
document.addEventListener('pointerdown', () => player.wake()); // browsers hold sound back until the page is used

/* ---------- start screen ---------- */
const home = createHome({
  $, esc, clock, link, toast, commit, getState: () => state, getFocus: () => focus,
  begin: (id) => { state.items = L.setStatus(state.items, id, 'ongoing', today()); commit(); },
});

/* ---------- walkthrough ---------- */
const tour = createTour({
  box: $('#tour'), go: (v) => go(v, today()), getView: () => view,
  facts: () => ({ canSignIn: !$('#acctBtn').hidden, hasSample: [...state.items, ...state.habits, ...state.goals].some((x) => x.sample) }),
  onClose: (done) => { if (done) $(view === 'home' ? '#hq' : '#q')?.focus({ preventScroll: true }); else toast('To see this again, open the planner, press Menu, then Show me around.'); },
});

/* ---------- clock ---------- */
const told = new Set(); let minute = new Date().getMinutes();
setInterval(() => {
  const now = new Date(); tickTimer(now);
  if (now.getMinutes() === minute) return; minute = now.getMinutes();
  if (state.remind && !inExtension) {
    const n = L.nextMeeting(state.items, now);
    if (n) { const left = toDate(n.ds, n.item.time) - now, k = n.item.id + n.ds + n.item.time; if (left <= 6e5 && !told.has(k)) { told.add(k); notify(`Starts in ${Math.ceil(left / 6e4)} min`, n.item.title); } }
  }
  const t = today(); if (t !== lastToday) { if (cursor === lastToday) cursor = t; lastToday = t; }
  if ($('#menu').hidden) refresh();
}, 1000);
window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { state = load(); render(); } });
window.addEventListener('focus', refresh); // the device may have changed time zone
window.addEventListener('hashchange', () => { const v = fromHash(); if (v !== view) { view = v; render(); } });
render();
if (firstTime && !seen()) tour.open();
mirror(state, focus); hum();
inbox((items) => { state = load(); state.items.push(...items.filter((n) => !state.items.some((i) => i.id === n.id))); save(); refresh(); return !saveFailed; });
