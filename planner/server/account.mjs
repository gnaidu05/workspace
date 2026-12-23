// Accounts and sync. `query(text, params)` resolves to rows; everything else is plain Request in, Response out.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { cleanDoc, credentialProblem } from '../logic.mjs';

const COOKIE = '__Host-shapeday'; // kept from the first name so nobody is signed out
const DAYS = 90;
const MAX_BODY = 2_000_000;
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY, username text UNIQUE NOT NULL, pass text NOT NULL, recovery text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS sessions (token text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at timestamptz NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS plans (user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, rev integer NOT NULL DEFAULT 0, doc text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS attempts (key text PRIMARY KEY, count integer NOT NULL, until timestamptz NOT NULL)`,
];

const sha = (s) => createHash('sha256').update(s).digest('hex');
const derive = (pw, salt) => new Promise((ok, no) => scrypt(pw.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));
const hashPassword = async (pw) => { const salt = randomBytes(16); return `${salt.toString('hex')}:${(await derive(pw, salt)).toString('hex')}`; };
const checkPassword = async (pw, stored) => { const [s, k] = stored.split(':'); return timingSafeEqual(await derive(pw, Buffer.from(s, 'hex')), Buffer.from(k, 'hex')); };
const NOBODY = `${'0'.repeat(32)}:${'0'.repeat(64)}`; // unknown names cost the same time as wrong passwords
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes
const newCode = () => Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-');
const hashCode = (c) => sha(c.toUpperCase().replace(/[^A-Z0-9]/g, ''));

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const text = (v) => (typeof v === 'string' ? v : '');

export function createHandler(query) {
  let ready = null;
  const setup = () => (ready ||= (async () => {
    for (const s of SCHEMA) {
      // Two cold starts can create the same table at once; the loser just tries again.
      try { await query(s, []); } catch { await query(s, []); }
    }
  })().catch((e) => { ready = null; throw e; }));

  async function limit(key, max, minutes) {
    const [r] = await query(
      `INSERT INTO attempts (key, count, until) VALUES ($1, 1, now() + $2 * interval '1 minute')
       ON CONFLICT (key) DO UPDATE SET count = CASE WHEN attempts.until < now() THEN 1 ELSE attempts.count + 1 END,
         until = CASE WHEN attempts.until < now() THEN excluded.until ELSE attempts.until END
       RETURNING count`, [sha(key), minutes]);
    if (r.count > max) throw new Fail(429, `Too many tries. Wait ${minutes} minutes, then try again.`);
  }
  const cookie = (token, age) => `${COOKIE}=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
  async function startSession(userId) {
    const token = randomBytes(32).toString('base64url');
    await query(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + $3 * interval '1 day')`, [sha(token), userId, DAYS]);
    return cookie(token, DAYS * 86400);
  }
  const tokenOf = (req) => (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`))?.[1] || '';
  async function currentUser(req) {
    const t = tokenOf(req); if (!t) return null;
    const [u] = await query(`SELECT u.id, u.username, u.pass FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1 AND s.expires_at > now()`, [sha(t)]);
    return u || null;
  }
  const need = async (req) => { const u = await currentUser(req); if (!u) throw new Fail(401, 'Sign in again to keep syncing.'); return u; };
  const pub = (u) => ({ id: u.id, name: u.username });
  function credentials(b) {
    const username = text(b.username).trim().toLowerCase(), password = text(b.password);
    const problem = credentialProblem(username, password);
    if (problem) throw new Fail(400, problem);
    return { username, password };
  }

  const routes = {
    async 'GET me'(req) { const u = await currentUser(req); return { user: u && pub(u) }; },

    async 'POST signup'(req, b, ip) {
      const { username, password } = credentials(b);
      await limit(`signup ${ip}`, 10, 60);
      const id = randomBytes(12).toString('hex'), code = newCode();
      const made = await query(`INSERT INTO users (id, username, pass, recovery) VALUES ($1, $2, $3, $4) ON CONFLICT (username) DO NOTHING RETURNING id`, [id, username, await hashPassword(password), hashCode(code)]);
      if (!made.length) throw new Fail(409, 'That username is taken. Pick another, or sign in.');
      await query(`INSERT INTO plans (user_id, doc) VALUES ($1, $2)`, [id, JSON.stringify(cleanDoc({}))]);
      return { user: { id, name: username }, recovery: code, $cookie: await startSession(id) };
    },

    async 'POST signin'(req, b, ip) {
      const username = text(b.username).trim().toLowerCase().slice(0, 60), password = text(b.password).slice(0, 200);
      await limit(`in ${ip}`, 60, 15); await limit(`in ${ip} ${username}`, 10, 15); await limit(`in-any ${username}`, 100, 15);
      const [u] = await query(`SELECT id, username, pass FROM users WHERE username = $1`, [username]);
      if (!(await checkPassword(password, u?.pass || NOBODY)) || !u) throw new Fail(401, 'That username and password do not match.');
      await query(`DELETE FROM attempts WHERE key = $1 OR until < now()`, [sha(`in ${ip} ${username}`)]);
      await query(`DELETE FROM sessions WHERE expires_at < now()`, []);
      return { user: pub(u), $cookie: await startSession(u.id) };
    },

    // There is no email on file, so the code shown at sign-up is what proves ownership. Each one works once.
    async 'POST reset'(req, b, ip) {
      const { username, password } = credentials(b);
      await limit(`reset ${ip}`, 10, 60);
      const code = newCode();
      const [u] = await query(`UPDATE users SET pass = $1, recovery = $2 WHERE username = $3 AND recovery = $4 RETURNING id, username`, [await hashPassword(password), hashCode(code), username, hashCode(text(b.code))]);
      if (!u) throw new Fail(401, 'That username and recovery code do not match.');
      await query(`DELETE FROM sessions WHERE user_id = $1`, [u.id]);
      return { user: pub(u), recovery: code, $cookie: await startSession(u.id) };
    },

    async 'POST signout'(req, b) {
      const u = await currentUser(req);
      if (u && b.everywhere) await query(`DELETE FROM sessions WHERE user_id = $1`, [u.id]);
      else if (u) await query(`DELETE FROM sessions WHERE token = $1`, [sha(tokenOf(req))]);
      return { user: null, $cookie: cookie('', 0) };
    },

    async 'POST delete'(req, b) {
      const u = await need(req);
      await limit(`delete ${u.id}`, 10, 15);
      if (!(await checkPassword(text(b.password).slice(0, 200), u.pass))) throw new Fail(403, 'That password is not right. Nothing was deleted.');
      await query(`DELETE FROM users WHERE id = $1`, [u.id]);
      return { user: null, $cookie: cookie('', 0) };
    },

    // Saves `doc` only if nobody saved since `rev`. Otherwise returns the newer copy for the device to merge.
    async 'POST sync'(req, b) {
      const u = await need(req);
      if (b.user !== u.id) throw new Fail(401, 'Sign in again to keep syncing.');
      const rev = Number.isInteger(b.rev) ? b.rev : -1;
      if (b.doc) {
        const [saved] = await query(`UPDATE plans SET doc = $1, rev = rev + 1, updated_at = now() WHERE user_id = $2 AND rev = $3 RETURNING rev`, [JSON.stringify(cleanDoc(b.doc)), u.id, rev]);
        if (saved) return { rev: saved.rev, saved: true };
      }
      const [p] = await query(`SELECT rev, CASE WHEN rev = $2 THEN NULL ELSE doc END AS doc FROM plans WHERE user_id = $1`, [u.id, rev]);
      return p.doc === null ? { rev: p.rev } : { rev: p.rev, doc: JSON.parse(p.doc) };
    },
  };

  const reply = (status, body, setCookie) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(setCookie && { 'set-cookie': setCookie }) } });

  return async function handle(req) {
    try {
      const url = new URL(req.url), name = url.pathname.split('/').pop();
      const route = Object.hasOwn(routes, `${req.method} ${name}`) && routes[`${req.method} ${name}`];
      if (!route) throw new Fail(404, 'Not found.');
      if (!query) return reply(503, { configured: false, error: 'Sync is not set up yet.' });
      let body = {};
      if (req.method === 'POST') {
        // Same-origin JSON only, so another site cannot act with this visitor's cookie. Browsers send `none`
        // for an extension the visitor allowed to reach this site; a web page cannot produce it.
        const from = req.headers.get('sec-fetch-site'), site = from === 'none' && /^chrome-extension:\/\//.test(req.headers.get('origin') || '') ? '' : from;
        if (!/^application\/json\b/.test(req.headers.get('content-type') || '') || (site && site !== 'same-origin')) throw new Fail(403, 'Request refused.');
        const raw = await req.text();
        if (raw.length > MAX_BODY) throw new Fail(413, 'Your planner is too big to sync. Delete some old plans or notes.');
        try { body = JSON.parse(raw); } catch { throw new Fail(400, 'Request refused.'); }
        if (!body || typeof body !== 'object') body = {};
      }
      await setup();
      const { $cookie, ...out } = await route(req, body, (req.headers.get('x-real-ip') || 'local').slice(0, 64));
      return reply(200, { configured: true, ...out }, $cookie);
    } catch (e) {
      if (e instanceof Fail) return reply(e.status, { configured: true, error: e.message });
      console.error('account error', e?.message);
      return reply(500, { configured: true, error: 'The sync server had a problem. Your plans are safe on this device.' });
    }
  };
}
