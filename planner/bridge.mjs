// Links the planner's pages to the extension's background worker, which cannot read localStorage.
// On the website every function here does nothing.
import { readSound } from './sounds.mjs';

export const inExtension = location.protocol === 'chrome-extension:';
// The hidden sync page may not touch extension storage itself, so it asks the worker to.
const ask = (op) => (arg) => chrome.runtime.sendMessage({ op, arg });
const store = !inExtension ? null : chrome.storage?.local || { get: ask('get'), set: ask('set'), remove: ask('remove') };

// Tells the worker what to count and remind about.
export function mirror(state, focus) {
  if (!store) return;
  const task = focus?.end && state.items.find((i) => i.id === focus.id);
  return store.set({ plans: { items: state.items.filter((i) => !i.sample), remind: state.remind, account: !!localStorage.getItem('shapeday.sync'), sound: readSound(), focus: task ? { end: focus.end, title: task.title } : null } });
}
// Hands over plans saved from other web pages. `add` returns false if it could not keep them.
export function inbox(add) {
  if (!store) return;
  const drain = () => navigator.locks.request('planmint.inbox', async () => {
    const all = await store.get(null), keys = Object.keys(all).filter((k) => k.startsWith('in:'));
    if (keys.length && add(keys.map((k) => all[k])) !== false) await store.remove(keys);
  });
  chrome.storage?.onChanged.addListener((c) => { if (Object.entries(c).some(([k, v]) => k.startsWith('in:') && v.newValue)) drain(); });
  return drain();
}
