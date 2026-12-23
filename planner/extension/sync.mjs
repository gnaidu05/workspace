// Never seen: the background worker opens this for a moment, because only a page can read the saved plans.
import * as L from './logic.mjs';
import { createAccount } from './account-ui.mjs';
import { mirror, inbox } from './bridge.mjs';

const KEY = 'shapeday.v1';
let state, failed = false;
const load = () => { try { const raw = localStorage.getItem(KEY); state = L.cleanState(raw === null ? { remind: true } : JSON.parse(raw)); } catch { failed = true; state = L.cleanState({}); } };
const share = () => { let f = null; try { f = JSON.parse(localStorage.getItem(`${KEY}.focus`)); } catch { /* none */ } return failed ? null : mirror(state, f); };
const save = () => { if (failed) return; localStorage.setItem(KEY, JSON.stringify(state)); share(); };
load();
const account = createAccount({
  esc: String, toast: () => {}, getState: () => state, storageOk: () => !failed, reload: load,
  setDoc: (doc) => { state = { ...state, ...doc }; save(); },
  clearDevice: () => { state = { ...L.cleanState({}), remind: state.remind }; save(); },
});
try {
  await inbox((items) => { load(); state.items.push(...items.filter((n) => !state.items.some((i) => i.id === n.id))); save(); return !failed; });
  await account.ready; await account.sync();
  load(); await share();
} finally { chrome.runtime.sendMessage('synced'); }
