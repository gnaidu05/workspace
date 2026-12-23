// The reminder window. It can finish the task or come back in five minutes.
import * as L from './logic.mjs';
import { mirror } from './bridge.mjs';

const q = Object.fromEntries(new URLSearchParams(location.search)), $ = (id) => document.getElementById(id), KEY = 'shapeday.v1';
$('what').textContent = q.title; $('when').textContent = q.message;
document.title = `${q.title}: Planmint`;
if (/^https?:\/\//i.test(q.url || '')) { $('link').href = q.url; $('link').hidden = false; $('link').onclick = () => setTimeout(() => window.close(), 100); }
$('ok').onclick = () => window.close();
$('later').hidden = !q.snooze;
$('later').onclick = async () => { await chrome.runtime.sendMessage({ op: 'snooze', item: q }); window.close(); };
$('done').hidden = !(q.kind === 'task' && q.id);
$('done').onclick = async () => {
  try {
    const state = L.cleanState(JSON.parse(localStorage.getItem(KEY)));
    state.items = L.setStatus(state.items, q.id, 'done', L.ymd(new Date()));
    localStorage.setItem(KEY, JSON.stringify(state));
    let focus = null; try { focus = JSON.parse(localStorage.getItem(`${KEY}.focus`)); } catch { /* none */ }
    if (focus?.id === q.id) { localStorage.removeItem(`${KEY}.focus`); focus = null; }
    await mirror(state, focus); await chrome.runtime.sendMessage('sync').catch(() => {});
    window.close();
  } catch { $('when').textContent = 'This could not be saved. Open the planner to finish it.'; }
};
document.onkeydown = (e) => { if (e.key === 'Escape') window.close(); };
