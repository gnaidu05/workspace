// Links the planner's pages to the extension's background worker, which cannot read localStorage.
// On the website every function here does nothing.
export const inExtension = location.protocol === 'chrome-extension:';
const store = inExtension ? chrome.storage.local : null;

// Tells the worker what to count and remind about.
export function mirror(state, focus) {
  if (!store) return;
  const task = focus?.end && state.items.find((i) => i.id === focus.id);
  store.set({ plans: { items: state.items.filter((i) => !i.sample), remind: state.remind, focus: task ? { end: focus.end, title: task.title } : null } });
}
// Hands over plans saved from other web pages. `add` returns false if it could not keep them.
export function inbox(add) {
  if (!store) return;
  const drain = () => navigator.locks.request('planmint.inbox', async () => {
    const all = await store.get(null), keys = Object.keys(all).filter((k) => k.startsWith('in:'));
    if (keys.length && add(keys.map((k) => all[k])) !== false) await store.remove(keys);
  });
  chrome.storage.onChanged.addListener((c) => { if (Object.entries(c).some(([k, v]) => k.startsWith('in:') && v.newValue)) drain(); });
  drain();
}
