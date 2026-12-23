// The toolbar button: add and finish plans without leaving the page you are on.
import * as L from './logic.mjs';
import { createAccount } from './account-ui.mjs';
import { mirror, inbox } from './bridge.mjs';

const $ = (s) => document.querySelector(s), KEY = 'shapeday.v1', zone = L.deviceZone, today = () => L.ymd(new Date());
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (s) => (/^https?:\/\/\S+$/i.test(s) ? s : '');
const time = (ds, t) => L.toDate(ds, t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (ds) => ({ '-1': 'Yesterday', 0: 'Today', 1: 'Tomorrow' }[L.daysBetween(today(), ds)] || L.toDate(ds).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));

let state, account = null, failed = false;
const load = () => { const raw = localStorage.getItem(KEY); if (raw === null) return { ...L.cleanState({}), remind: true }; try { return L.cleanState(JSON.parse(raw)); } catch { failed = true; return L.cleanState({}); } }; // unreadable: show nothing and save nothing
function save() {
  if (failed) return toast('Open the planner to fix a problem with your saved plans.');
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { return toast('This browser is not saving changes.'); }
  share(); account?.changed();
}
function share() {
  let focus = null; try { focus = JSON.parse(localStorage.getItem(`${KEY}.focus`)); } catch { /* none */ }
  if (!failed) mirror(state, focus);
}
const commit = () => { save(); render(); };
let hide; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(hide); hide = setTimeout(() => t.classList.remove('on'), 2500); }

function render() {
  const now = new Date(), t = today(), n = L.nextMeeting(state.items.filter((i) => !i.sample), now);
  const left = n && Math.ceil((L.toDate(n.ds, n.item.time) - now) / 6e4);
  $('#next').innerHTML = n && left <= 1440 ? `<p><b>${esc(n.item.title)}</b>${left < 60 ? `In ${left} min` : `${day(n.ds)}, ${time(n.ds, n.item.time)}`}</p>${link(n.item.place) ? `<a class="btn small dark" href="${esc(n.item.place)}" target="_blank" rel="noopener">Join</a>` : ''}` : '';
  const list = state.items.filter((i) => !i.sample).map((i) => L.localize(i, zone())).filter((i) => i.kind === 'task' && i.status !== 'done' && (i.status === 'ongoing' || (i.date && i.date <= t)))
    .sort((a, b) => (b.status === 'ongoing') - (a.status === 'ongoing') || b.important - a.important || a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
  $('#left').textContent = list.length ? `${list.length} to do today` : 'Nothing left today';
  $('#list').innerHTML = list.map((i) => `<li class="${i.status}"><button class="tick" data-done="${i.id}" aria-label="Done: ${esc(i.title)}" title="Done"></button><p>${esc(i.title)}${L.isOverdue(i, t) ? `<small class="late">Overdue, ${day(i.date)}</small>` : i.status === 'ongoing' ? '<small>Ongoing</small>' : i.time ? `<small>${time(i.date, i.time)}</small>` : ''}</p>${link(i.place) ? `<a class="btn small" href="${esc(i.place)}" target="_blank" rel="noopener" aria-label="Open link: ${esc(i.title)}">Open</a>` : ''}</li>`).join('');
  $('#remind').checked = state.remind;
}
function add(item) { state.items.push(item); commit(); toast(`Added: ${item.date ? day(item.date).toLowerCase() : 'someday'}${item.time ? `, ${time(item.date, item.time)}` : ''}`); }

state = load();
account = createAccount({
  esc, toast, getState: () => state, storageOk: () => !failed, reload: () => { state = load(); },
  setDoc: (doc) => { state = { ...state, ...doc }; commit(); },
  clearDevice: () => { state = { ...L.cleanState({}), remind: state.remind }; commit(); },
});
inbox((items) => { state = load(); state.items.push(...items.filter((n) => !state.items.some((i) => i.id === n.id))); commit(); return !failed; });
window.addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); render(); } });
render(); share();
setInterval(render, 30e3);

const parsed = () => { const r = L.parseQuick($('#q').value, today()); if (!r.date) r.date = today(); if (!r.time) r.kind = 'task'; return r; };
$('#q').oninput = () => { const r = parsed(); $('#hint').textContent = $('#q').value.trim() ? `${r.kind === 'task' ? 'Task' : 'Meeting'}, ${day(r.date).toLowerCase()}${r.time ? ` at ${time(r.date, r.time)}` : ''}` : ''; };
$('#add').onsubmit = (e) => {
  e.preventDefault(); const r = parsed(); if (!r.title) return $('#q').focus();
  add(L.cleanItem({ ...r, tz: zone() })); $('#q').value = ''; $('#hint').textContent = '';
};
$('#list').onclick = (e) => { const id = e.target.dataset.done; if (id) { state.items = L.setStatus(state.items, id, 'done', today()); commit(); } };
$('#remind').onchange = (e) => { state.remind = e.target.checked; save(); };
$('#try').onclick = () => chrome.runtime.sendMessage('try');
$('#open').onclick = $('#acctBtn').onclick = () => chrome.tabs.create({ url: 'index.html#day' });

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
if (link(tab?.url || '')) {
  $('#page').hidden = false; $('#page span').textContent = tab.title;
  $('#page').onclick = () => { add(L.capture({ title: tab.title, url: tab.url }, today(), zone())); $('#page').disabled = true; $('#page b').textContent = 'Added to today'; };
}
