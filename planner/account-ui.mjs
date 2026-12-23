// Sign-in screens and background sync. The app passes in how to read, replace and redraw its state.
import { inExtension } from './bridge.mjs';
import { cleanDoc, credentialProblem, mergeDocs, sameDoc } from './logic.mjs';

// Inside the Chrome extension the same files run from the extension, and only the account lives on the website.
const SITE = inExtension ? 'https://planmint.vercel.app' : '';
const META = 'shapeday.sync'; // kept from the first name, like the plans it tracks
const ACTIVE = 30e3, IDLE = 15 * 60e3; // Checking less often when nobody is there lets the free database sleep.

export function createAccount({ esc, toast, getState, reload, setDoc, clearDevice, storageOk }) {
  const box = document.querySelector('#account'), btn = document.querySelector('#acctBtn');
  let on = false, status = 'saving', /* until the first check says otherwise */ busy = false, timer = null, lastTouch = Date.now(), recovery = '';

  const readMeta = () => {
    try { const m = JSON.parse(localStorage.getItem(META)); return m?.user?.id ? { user: m.user, rev: m.rev, base: cleanDoc(m.base), expired: !!m.expired } : null; } catch { return null; }
  };
  const writeMeta = (m) => { m ? localStorage.setItem(META, JSON.stringify(m)) : localStorage.removeItem(META); };
  const locked = (fn) => (navigator.locks ? navigator.locks.request(META, fn) : fn());
  const mine = () => cleanDoc(getState());
  const dirty = (m = readMeta()) => !!m && !sameDoc(mine(), m.base);

  async function api(name, body, keepalive) {
    let r, data;
    try {
      r = await fetch(`${SITE}/api/${name}`, { credentials: 'include', method: body ? 'POST' : 'GET', headers: body && { 'content-type': 'application/json' }, body: body && JSON.stringify(body), keepalive, signal: AbortSignal.timeout(20000) });
      data = await r.json();
    } catch { return { status: 0, error: 'Could not reach the sync server. Check your connection and try again.' }; }
    return { status: r.status, ...data };
  }

  const words = { idle: 'Synced', saving: 'Syncing', offline: 'Offline', problem: 'Not synced' };
  function paint() {
    const m = readMeta();
    btn.hidden = !on && !m;
    btn.innerHTML = !m ? 'Sign in' : m.expired ? 'Sign in again' : `<i class="dot ${status}"></i>${words[status]}`;
    btn.title = m ? `Signed in as ${m.user.name}` : '';
    const line = box.querySelector('#syncLine'); if (line && m) line.textContent = describe(m);
  }
  const describe = (m) => (m.expired ? 'Your sign-in ran out. Sign in again to keep syncing.' : { idle: 'Everything is synced.', saving: 'Syncing your plans.', offline: 'You are offline. Changes are saved here and will sync when you are back.', problem: 'The last sync did not work. It will try again shortly.' }[status]);

  async function sync() {
    if (!readMeta() || readMeta().expired) return false;
    return locked(async () => {
      for (let turn = 0; turn < 6; turn++) {
        const m = readMeta(); if (!m || m.expired) return false;
        if (!storageOk()) { status = 'problem'; paint(); return false; }
        reload(); // another tab may have saved since this one last looked
        const sent = mine(), changed = !sameDoc(sent, m.base);
        if (changed && status !== 'saving') { status = 'saving'; paint(); }
        const r = await api('sync', { user: m.user.id, rev: m.rev, doc: changed ? sent : undefined });
        if (r.status === 401) { writeMeta({ ...m, expired: true }); paint(); return false; }
        if (r.status !== 200) {
          if (r.status === 413 && status !== 'problem') toast(r.error);
          status = r.status ? 'problem' : 'offline'; paint(); return false;
        }
        if (r.doc) {
          const theirs = cleanDoc(r.doc), merged = mergeDocs(m.base, mine(), theirs); // mine() again: edits may have landed while waiting
          if (!sameDoc(merged, mine())) setDoc(merged);
          writeMeta({ ...m, rev: r.rev, base: theirs });
        } else if (r.saved) writeMeta({ ...m, rev: r.rev, base: sent });
        if (!dirty()) { status = 'idle'; paint(); return true; }
      }
      return false;
    }).catch(() => { status = 'problem'; paint(); return false; });
  }
  function soon(ms) {
    clearTimeout(timer);
    if (!readMeta()) return;
    timer = setTimeout(async () => {
      if (document.visibilityState === 'visible' || dirty()) await sync();
      soon(dirty() || Date.now() - lastTouch < 5 * 60e3 ? ACTIVE : IDLE);
    }, ms);
  }

  /* ---------- screens ---------- */
  const field = (label, name, type, auto, extra = '') => `<label class="fld">${label}<input name="${name}" type="${type}" autocomplete="${auto}" ${extra} required></label>`;
  const user = (v = '') => field('Username', 'username', 'text', 'username', `autocapitalize="none" spellcheck="false" maxlength="60" value="${esc(v)}"`);
  const SCREENS = {
    signin: () => `<h2>Sign in</h2><p class="muted">Your planner follows you to every device you sign in on.</p>${user(readMeta()?.user.name)}${field('Password', 'password', 'password', 'current-password')}
      <p class="err" role="alert"></p><div class="acts"><button class="btn dark">Sign in</button><button class="btn" type="button" data-go="signup">Create account</button></div><button class="linkish" type="button" data-go="reset">Forgot your password?</button>`,
    signup: () => `<h2>Create account</h2><p class="muted">Plans you have added on this device move into your account. Samples do not.</p>${user()}${field('Password, at least 10 characters', 'password', 'password', 'new-password', 'minlength="10" maxlength="200"')}
      <p class="err" role="alert"></p><div class="acts"><button class="btn dark">Create account</button><button class="btn" type="button" data-go="signin">I have an account</button></div>`,
    reset: () => `<h2>Set a new password</h2><p class="muted">Enter the recovery code you saved when you created your account.</p>${user()}${field('Recovery code', 'code', 'text', 'off', 'spellcheck="false"')}${field('New password, at least 10 characters', 'password', 'password', 'new-password', 'minlength="10" maxlength="200"')}
      <p class="err" role="alert"></p><div class="acts"><button class="btn dark">Set password</button><button class="btn" type="button" data-go="signin">Back</button></div>`,
    code: () => `<h2>Save your recovery code</h2><p>This is the only way back in if you forget your password. It is shown once.</p><output class="code">${esc(recovery)}</output>
      <p class="err" role="alert"></p><div class="acts"><button class="btn" type="button" data-do="copy">Copy code</button><button class="btn dark">I saved it</button></div>`,
    account: () => { const m = readMeta(); return `<h2>${esc(m.user.name)}</h2><p id="syncLine" role="status">${describe(m)}</p>
      <p class="err" role="alert"></p><div class="acts"><button class="btn dark" type="button" data-do="syncNow">Sync now</button><button class="btn" type="button" data-do="signout">Sign out</button></div>
      <p class="muted">Signing out removes your plans from this device. They stay in your account.</p>
      <div class="acts"><button class="linkish" type="button" data-do="everywhere">Sign out on every device</button><button class="linkish" type="button" data-go="remove">Delete account</button></div>`; },
    remove: () => `<h2>Delete account</h2><p>This deletes your account and every synced plan, on all devices. It cannot be undone.</p>${field('Password', 'password', 'password', 'current-password')}
      <p class="err" role="alert"></p><div class="acts"><button class="btn pink">Delete account</button><button class="btn" type="button" data-go="account">Keep it</button></div>`,
  };
  let screen = '';
  function show(name) {
    screen = name;
    box.innerHTML = `<form novalidate>${name === 'code' ? '' : '<button class="x shut" type="button" data-act="shut" aria-label="Close">&times;</button>'}${SCREENS[name]()}</form>`;
    if (!box.open) box.showModal();
    (box.querySelector('input:not([value]),input[value=""]') || box.querySelector('.btn')).focus();
  }
  const fail = (msg) => { const e = box.querySelector('.err'); if (e) e.textContent = msg; };

  async function entered(r) {
    const old = readMeta();
    await locked(async () => writeMeta(old?.user.id === r.user.id ? { ...old, expired: false } : { user: r.user, rev: -1, base: cleanDoc({}) }));
    status = 'saving';
    setDoc(mine()); // drops the samples
    recovery = r.recovery || '';
    if (recovery) show('code'); else box.close();
    paint(); await sync(); soon(ACTIVE);
    if (!recovery) toast(`Signed in as ${r.user.name}`);
  }
  async function leave(everywhere) {
    if (dirty() && !(await sync()) && !confirm('Some changes on this device have not synced yet. Signing out will lose them. Sign out anyway?')) return;
    const r = await api('signout', { everywhere });
    if (r.status !== 200) return fail(r.error);
    await forget(); toast('Signed out');
  }
  async function forget() { await locked(async () => { writeMeta(null); clearDevice(); }); clearTimeout(timer); status = 'saving'; box.close(); paint(); }

  box.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    if (screen === 'code') { recovery = ''; return box.close(); }
    const b = Object.fromEntries(new FormData(e.target)), go = e.target.querySelector('.acts button:not([type=button])'), held = readMeta();
    if (Object.values(b).some((v) => !v.trim())) return fail('Fill in every box.');
    const problem = screen === 'signup' || screen === 'reset' ? credentialProblem(b.username, b.password) : '';
    if (problem) return fail(problem);
    // Plans on this device belong to the account that is signed in here. Never pour them into a different one.
    if (screen !== 'remove' && held && b.username.trim().toLowerCase() !== held.user.name) return fail(`This device still holds plans from ${held.user.name}. Sign in as ${held.user.name}, then sign out, to switch accounts.`);
    busy = true; go.disabled = true; fail('');
    const at = screen, r = await api(at === 'remove' ? 'delete' : at, b);
    busy = false; go.disabled = false;
    if (r.status !== 200) return fail(r.error);
    if (at === 'remove') { await forget(); toast('Account deleted'); } else await entered(r);
  });
  box.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-go],[data-do]'); if (!t) return;
    if (busy) return;
    if (t.dataset.go) return show(t.dataset.go);
    const what = t.dataset.do;
    if (what === 'copy') { try { await navigator.clipboard.writeText(recovery); t.textContent = 'Copied'; } catch { fail('Copying is blocked here. Select the code and copy it by hand.'); } return; }
    busy = true; t.disabled = true;
    try { if (what === 'syncNow') await sync(); else await leave(what === 'everywhere'); } finally { busy = false; t.disabled = false; }
  });
  box.addEventListener('cancel', (e) => { if (screen === 'code') e.preventDefault(); }); // Escape must not lose the only copy

  for (const n of ['pointerdown', 'keydown']) document.addEventListener(n, () => { const idle = Date.now() - lastTouch > 5 * 60e3; lastTouch = Date.now(); if (idle) soon(0); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastTouch = Date.now(); soon(0); } else if (dirty()) sync(); });
  window.addEventListener('online', () => soon(0));
  window.addEventListener('storage', (e) => { if (e.key === META) { paint(); if (box.open && screen === 'account' && !readMeta()) box.close(); } });

  const ready = api('me').then((r) => {
    on = !!r.configured;
    const m = readMeta();
    if (r.status === 200 && m && r.user?.id !== m.user.id) writeMeta({ ...m, expired: true });
    paint();
    // The extension and the website share a sign-in, so signing in on either is enough.
    if (r.user && !box.open && (m ? m.expired && r.user.id === m.user.id : inExtension)) return entered(r);
  });
  paint(); soon(0);
  return { ready, sync, changed: () => {
    const m = readMeta(); if (!m) return;
    if (status === 'idle' && !m.expired && dirty(m)) { status = 'saving'; paint(); } // never claim synced while an edit is waiting
    soon(1200);
  }, open: () => { const m = readMeta(); show(m && !m.expired ? 'account' : 'signin'); } };
}
