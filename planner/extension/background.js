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

async function tell(key, title, message, url = '', stay = false) {
  const { told = [] } = await get('told');
  if (told.includes(key)) return;
  await chrome.storage.local.set({ told: [...told, key].slice(-60) });
  await chrome.notifications.create(`${key}|${url}`, { type: 'basic', iconUrl: 'icon-128.png', title, message, requireInteraction: stay, ...(url && { buttons: [{ title: 'Open link' }] }) });
}

async function check() {
  const all = await get(null), plans = all.plans || { items: [] }, now = new Date(), t = today(), zone = L.deviceZone();
  const waiting = Object.entries(all).filter(([k]) => k.startsWith('in:')).map(([, i]) => i);
  const items = [...plans.items, ...waiting.filter((w) => !plans.items.some((i) => i.id === w.id))];

  let soon = Infinity;
  for (const ds of [t, L.addDays(t, 1)]) for (const i of L.itemsOn(items, ds, zone)) {
    if (!i.time || (i.kind === 'task' && i.status === 'done')) continue;
    const at = L.toDate(ds, i.time), left = Math.ceil((at - now) / 6e4);
    if (left < 1) continue;
    if (i.kind === 'meeting') soon = Math.min(soon, left);
    if (left <= 10 && plans.remind) await tell(`r:${i.id}:${+at}`, i.title, `${i.kind === 'meeting' ? 'Starts' : 'Due'} in ${left} min, at ${time(at)}`, link(i.place), true);
  }
  if (plans.focus && plans.focus.end <= now) await tell(`f:${plans.focus.end}`, 'Focus time is up', plans.focus.title);

  const left = items.map((i) => L.localize(i, zone)).filter((i) => i.kind === 'task' && i.status !== 'done' && i.date && i.date <= t).length;
  await chrome.action.setBadgeText({ text: soon <= 30 ? `${soon}m` : left ? String(left) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: soon <= 30 ? '#ff6fa9' : '#ffc83d' });
  await chrome.action.setBadgeTextColor({ color: '#1b1530' });
  await chrome.action.setTitle({ title: soon <= 30 ? `Planmint: next meeting in ${soon} min` : `Planmint: ${left || 'no'} task${left === 1 ? '' : 's'} left today` });
}

chrome.storage.onChanged.addListener((c) => {
  if (!Object.keys(c).some((k) => k === 'plans' || k.startsWith('in:'))) return;
  const was = c.plans?.oldValue?.focus, is = c.plans?.newValue?.focus;
  if (is) chrome.alarms.create('focus', { when: is.end }); else if (c.plans) chrome.alarms.clear('focus');
  // An open planner page ends the timer itself, just before the alarm would have.
  if (was && !is && was.end <= Date.now()) inTurn(() => tell(`f:${was.end}`, 'Focus time is up', was.title));
  inTurn(check);
});
chrome.alarms.onAlarm.addListener(() => inTurn(check));
chrome.alarms.get('minute').then((a) => a || chrome.alarms.create('minute', { periodInMinutes: 1 }));
chrome.runtime.onStartup.addListener(() => inTurn(check));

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
  const day = item.date === today() ? 'Today' : L.toDate(item.date).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  await tell(`a:${item.id}`, 'Added to Planmint', `${item.title}\n${day}${item.time ? `, ${time(L.toDate(item.date, item.time))}` : ''}`);
}));

chrome.notifications.onClicked.addListener((id) => { chrome.notifications.clear(id); open(); });
chrome.notifications.onButtonClicked.addListener((id) => { chrome.notifications.clear(id); chrome.tabs.create({ url: id.slice(id.indexOf('|') + 1) }); });
