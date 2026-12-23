import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { createHandler } from '../server/account.mjs';

const db = new PGlite();
const handle = createHandler(async (t, p) => (await db.query(t, p)).rows);
const call = async (name, body, { cookie = '', ip = '1.1.1.1', headers = {} } = {}) => {
  const r = await handle(new Request(`https://x.test/api/${name}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-real-ip': ip, cookie, ...headers }, body: body && JSON.stringify(body) }));
  const set = r.headers.get('set-cookie');
  return { status: r.status, set, cookie: set?.split(';')[0], ...(await r.json()) };
};
const pw = 'correct horse 1';
const join = (username, ip) => call('signup', { username, password: pw }, { ip });
const item = (id, title = id) => ({ id, title });

test('sign up, sign in, and stay separate from other people', async () => {
  const a = await join('Ann'), b = await join('bob');
  assert.deepEqual([a.status, a.user.name], [200, 'ann']);
  assert.match(a.set, /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await join('ANN')).status, 409);
  assert.equal((await call('signin', { username: 'ann', password: 'wrong password' })).status, 401);
  assert.equal((await call('signin', { username: 'nobody', password: pw })).status, 401);
  const two = await call('signin', { username: 'Ann ', password: pw });
  assert.equal((await call('me', null, two)).user.id, a.user.id);

  assert.deepEqual([(await call('sync', { user: a.user.id, rev: 0, doc: { items: [item('one')] } }, a)).rev], [1]);
  const pulled = await call('sync', { user: a.user.id, rev: 0 }, two);
  assert.equal(pulled.doc.items[0].title, 'one');
  assert.equal((await call('sync', { user: a.user.id, rev: 0 }, b)).status, 401);
  assert.equal((await call('sync', { user: b.user.id, rev: -1 }, b)).doc.items.length, 0);
  assert.equal((await call('sync', { user: a.user.id, rev: 0 })).status, 401);
});
test('a stale save is refused and gets the newer copy', async () => {
  const a = await join('stale'), user = a.user.id;
  await call('sync', { user, rev: 0, doc: { items: [item('first')] } }, a);
  const r = await call('sync', { user, rev: 0, doc: { items: [item('second')] } }, a);
  assert.deepEqual([r.saved, r.rev, r.doc.items[0].id], [undefined, 1, 'first']);
  assert.equal((await call('sync', { user, rev: 1 }, a)).doc, undefined);
});
test('simultaneous saves: exactly one wins', async () => {
  const a = await join('race'), user = a.user.id;
  const rs = await Promise.all([1, 2, 3, 4].map((n) => call('sync', { user, rev: 0, doc: { items: [item(`n${n}`)] } }, a)));
  assert.equal(rs.filter((r) => r.saved).length, 1);
});
test('recovery code resets once and ends old sessions', async () => {
  const a = await join('lost', '2.2.2.2'), next = 'a brand new pass';
  assert.equal((await call('reset', { username: 'lost', code: 'AAAAA-AAAAA-AAAAA-AAAAA', password: next })).status, 401);
  const r = await call('reset', { username: 'lost', code: a.recovery.toLowerCase(), password: next });
  assert.equal(r.status, 200);
  assert.equal((await call('me', null, a)).user, null);
  assert.equal((await call('me', null, r)).user.name, 'lost');
  assert.equal((await call('reset', { username: 'lost', code: a.recovery, password: next })).status, 401);
});
test('sign out, everywhere, and delete', async () => {
  const a = await join('leaver', '3.3.3.3'), b = await call('signin', { username: 'leaver', password: pw });
  await call('signout', {}, a);
  assert.equal((await call('me', null, a)).user, null);
  assert.ok((await call('me', null, b)).user);
  assert.equal((await call('delete', { password: 'not the password' }, b)).status, 403);
  assert.equal((await call('delete', { password: pw }, b)).status, 200);
  assert.equal((await db.query('SELECT count(*)::int n FROM plans WHERE user_id=$1', [a.user.id])).rows[0].n, 0);
});
test('guessing is slowed down', async () => {
  await join('target', '4.4.4.4');
  let last; for (let i = 0; i < 11; i++) last = await call('signin', { username: 'target', password: `guess number ${i}` }, { ip: '9.9.9.9' });
  assert.equal(last.status, 429);
  assert.equal((await call('signin', { username: 'target', password: pw }, { ip: '8.8.8.8' })).status, 200);
});
test('cross-site and malformed requests are refused; secrets are not stored readable', async () => {
  assert.equal((await call('signout', {}, { headers: { 'content-type': 'text/plain' } })).status, 403);
  assert.equal((await call('signout', {}, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
  const ext = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
  assert.equal((await call('signout', {}, { headers: { 'sec-fetch-site': 'none', origin: ext } })).status, 200);
  for (const [site, origin] of [['none', 'https://evil.test'], ['cross-site', ext], ['same-site', ext]]) assert.equal((await call('signout', {}, { headers: { 'sec-fetch-site': site, origin } })).status, 403);
  assert.equal((await call('constructor')).status, 404);
  assert.equal((await call('signup', { username: 'short', password: 'x' })).status, 400);
  const s = await join('secret', '5.5.5.5'), dump = JSON.stringify([(await db.query('SELECT * FROM users')).rows, (await db.query('SELECT * FROM sessions')).rows]);
  for (const x of [pw, s.recovery, s.cookie.split('=')[1]]) assert.ok(!dump.includes(x));
});
test('without a database it says so', async () => {
  const r = await createHandler(null)(new Request('https://x.test/api/me'));
  assert.deepEqual([r.status, (await r.json()).configured], [503, false]);
});
test('the form explains sign-up mistakes before sending anything', async () => {
  const { credentialProblem: p } = await import('../logic.mjs');
  assert.deepEqual([p('ann', 'long enough 1'), p(' Ann ', 'long enough 1')], ['', '']);
  assert.match(p('ann lee', 'long enough 1'), /username/);
  assert.match(p('ann', 'short'), /10 characters/);
});
