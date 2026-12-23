// Runs without any Planmint page open: right-click saving, reminders and the number on the toolbar button.
import * as L from './logic.mjs';

const get = (k) => chrome.storage.local.get(k);
const today = () => L.ymd(new Date());
const link = (s) => (/^https?:\/\/\S+$/i.test(s) ? s : '');
const time = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const open = () => chrome.tabs.create({ url: 'index.html#day' });

// One thing at a time, so two events never send the same reminder.
let queue = Promise.resolve();
const inTurn = (fn) => (queue = queue.then(fn).catch((e) => console.error(e)));

async function tell(key, title, message) {
  const { told = [] } = await get('told');
  if (told.includes(key)) return;
  await chrome.storage.local.set({ told: [...told, key].slice(-60) });
  await chrome.notifications.create(`${key}|`, { type: 'basic', iconUrl: 'icon-128.png', title, message });
}

// Reminders open in Planmint's own small window: a computer can hide system notifications without saying so.
async function remind(key, title, message, url = '', more = {}) {
  const { told = [] } = await get('told');
  if (told.includes(key)) return;
  await chrome.storage.local.set({ told: [...told, key].slice(-60) });
  const width = 440, height = 260, page = { type: 'popup', focused: true, width, height, url: `reminder.html?${new URLSearchParams({ title, message, url, ...more })}` };
  const near = await chrome.windows.getLastFocused().catch(() => null);
  const spot = near?.state !== 'minimized' && near?.width ? { left: Math.max(0, near.left + near.width - width - 24), top: Math.max(0, near.top + 80) } : {};
  try { await chrome.windows.create({ ...page, ...spot }).catch(() => chrome.windows.create(page)); } catch {
    await chrome.notifications.create(`${key}|${url}`, { type: 'basic', iconUrl: 'icon-128.png', title, message, requireInteraction: true, ...(url && { buttons: [{ title: 'Open link' }] }) });
  }
}

// The one hidden page Chrome allows. It syncs, so reminders know about plans added elsewhere with no
// Planmint page open, and it plays focus sounds. Its jobs run one at a time.
let jobs = Promise.resolve(), waiting = false, synced = () => {};
const job = (fn) => (jobs = jobs.then(fn).catch((e) => console.error(e)));
async function hidden() { // true when it had to be opened
  if (await chrome.offscreen.hasDocument()) return false;
  await chrome.offscreen.createDocument({ url: 'sync.html', reasons: ['LOCAL_STORAGE', 'AUDIO_PLAYBACK'], justification: 'Syncs saved plans so reminders are up to date, and plays focus sounds.' });
  return true;
}
async function wanted() { const { plans } = await get('plans'); return plans?.focus?.end > Date.now() && plans.sound?.kind ? plans.sound : null; }
const hide = async () => { if (!(await wanted()) && await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument(); };
function sync() {
  if (waiting) return; waiting = true;
  job(async () => {
    waiting = false;
    const over = new Promise((r) => { synced = r; setTimeout(r, 25e3); });
    if (!(await hidden())) await chrome.runtime.sendMessage('sync-now').catch(() => {});
    await over; await hide();
  });
}
const sound = () => job(async () => {
  const s = await wanted();
  if (s) { await hidden(); await chrome.runtime.sendMessage({ op: 'sound', ...s }).catch(() => {}); } else if (await chrome.offscreen.hasDocument()) {
    await chrome.runtime.sendMessage({ op: 'hush' }).catch(() => {}); await new Promise((r) => setTimeout(r, 1200)); await hide(); // time to fade out
  }
});
chrome.runtime.onMessage.addListener((m, from, answer) => {
  if (['get', 'set', 'remove'].includes(m?.op) && from.url === chrome.runtime.getURL('sync.html')) { chrome.storage.local[m.op](m.arg).then((r) => answer(r ?? null)); return true; }
  if (m?.op === 'snooze' && from.url?.startsWith(chrome.runtime.getURL('reminder.html'))) {
    inTurn(async () => {
      const { snoozed = [] } = await get('snoozed'), due = Date.now() + 5 * 6e4;
      await chrome.storage.local.set({ snoozed: [...snoozed, { ...m.item, due }].slice(-20) }); chrome.alarms.create('snooze', { when: due });
    }).then(() => answer(true)); return true;
  }
  if (m === 'synced') synced();
  else if (m === 'sync') sync();
  else if (m === 'try') inTurn(() => remind(`t:${Date.now()}`, 'Reminders are working', 'This is how a reminder looks', '', { snooze: 1 }));
});

const phrase = (kind, at, now) => {
  const left = Math.ceil((at - now) / 6e4), [soon, late] = kind === 'meeting' ? ['Starts', 'Started'] : ['Due', 'Was due'];
  return left > 0 ? `${soon} in ${left} min, at ${time(new Date(+at))}` : `${late} at ${time(new Date(+at))}`;
};

async function check() {
  const all = await get(null), plans = all.plans || { items: [] }, now = new Date(), t = today(), zone = L.deviceZone();
  const waiting = Object.entries(all).filter(([k]) => k.startsWith('in:')).map(([, i]) => i);
  const items = [...plans.items, ...waiting.filter((w) => !plans.items.some((i) => i.id === w.id))];

  let soon = Infinity;
  for (const ds of [t, L.addDays(t, 1)]) for (const i of L.itemsOn(items, ds, zone)) {
    if (!i.time || (i.kind === 'task' && i.status === 'done')) continue;
    const at = L.toDate(ds, i.time), left = Math.ceil((at - now) / 6e4);
    if (left < -10) continue;
    if (left > 0 && i.kind === 'meeting') soon = Math.min(soon, left);
        // Late is better than never, such as after the computer was asleep.
    if (left <= 10 && plans.remind) await remind(`r:${i.id}:${+at}`, i.title, phrase(i.kind, at, now), link(i.place), { id: i.id, kind: i.kind, at: +at, snooze: 1 });
  }
  if (plans.focus && plans.focus.end <= now) await remind(`f:${plans.focus.end}`, 'Focus time is up', plans.focus.title);

  const ready = (all.snoozed || []).filter((z) => z.due <= now);
  if (ready.length) await chrome.storage.local.set({ snoozed: all.snoozed.filter((z) => z.due > now) });
  for (const { due, message, title, url, ...z } of ready) {
    // Stay quiet if it was finished, moved or deleted in the meantime.
    const still = !z.id || L.itemsOn(items, L.ymd(new Date(+z.at)), zone).some((i) => i.id === z.id && i.status !== 'done' && +L.toDate(L.ymd(new Date(+z.at)), i.time) === +z.at);
    if (still) await remind(`z:${z.id}:${due}`, title, z.id ? phrase(z.kind, z.at, now) : message, url, z);
  }

  const left = items.map((i) => L.localize(i, zone)).filter((i) => i.kind === 'task' && i.status !== 'done' && i.date && i.date <= t).length;
  await chrome.action.setBadgeText({ text: soon <= 30 ? `${soon}m` : left ? String(left) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: soon <= 30 ? '#ff6fa9' : '#ffc83d' });
  await chrome.action.setBadgeTextColor({ color: '#1b1530' });
  await chrome.action.setTitle({ title: soon <= 30 ? `Planmint: next meeting in ${soon} min` : `Planmint: ${left || 'no'} task${left === 1 ? '' : 's'} left today` });
}

chrome.storage.onChanged.addListener((c) => {
  if (!Object.keys(c).some((k) => k === 'plans' || k.startsWith('in:'))) return;
  const was = c.plans?.oldValue?.focus, is = c.plans?.newValue?.focus;
  const mark = (p) => JSON.stringify([p?.focus, p?.sound]);
  if (c.plans && mark(c.plans.oldValue) !== mark(c.plans.newValue)) sound();
  if (is) chrome.alarms.create('focus', { when: is.end }); else if (c.plans) chrome.alarms.clear('focus');
  // An open planner page ends the timer itself, just before the alarm would have.
  if (was && !is && was.end <= Date.now()) inTurn(() => remind(`f:${was.end}`, 'Focus time is up', was.title));
  inTurn(check);
});
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === 'sync') { if ((await get('plans')).plans?.account) sync(); } else { inTurn(check); if (a.name === 'focus') sound(); }
});
chrome.alarms.get('sync').then((a) => a || chrome.alarms.create('sync', { delayInMinutes: 1, periodInMinutes: 15 }));
chrome.alarms.get('minute').then((a) => a || chrome.alarms.create('minute', { periodInMinutes: 1 }));
chrome.runtime.onStartup.addListener(() => { inTurn(check); sync(); sound(); });

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    const add = (id, title) => chrome.contextMenus.create({ id, title, contexts: [id], documentUrlPatterns: ['http://*/*', 'https://*/*'] });
    add('selection', 'Add "%s" to Planmint'); add('link', 'Add this link to today'); add('page', 'Add this page to today');
  });
  inTurn(check);
});
chrome.contextMenus.onClicked.addListener((info, tab) => inTurn(async () => {
  const item = L.capture({ text: info.menuItemId === 'selection' ? info.selectionText : '', title: info.menuItemId === 'link' ? '' : tab?.title, url: info.menuItemId === 'link' ? info.linkUrl : info.pageUrl }, today(), L.deviceZone());
  await chrome.storage.local.set({ [`in:${item.id}`]: item });
  sync();
  const day = item.date === today() ? 'Today' : L.toDate(item.date).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  await tell(`a:${item.id}`, 'Added to Planmint', `${item.title}\n${day}${item.time ? `, ${time(L.toDate(item.date, item.time))}` : ''}`);
}));

chrome.notifications.onClicked.addListener((id) => { chrome.notifications.clear(id); open(); });
chrome.notifications.onButtonClicked.addListener((id) => { chrome.notifications.clear(id); chrome.tabs.create({ url: id.slice(id.indexOf('|') + 1) }); });
