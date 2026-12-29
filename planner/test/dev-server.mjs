// Local copy of the whole app with a throwaway in-memory Postgres: node test/dev-server.mjs [port]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createHandler } from '../server/account.mjs';

const db = new PGlite();
const handle = createHandler(process.env.NO_DB ? null : async (t, p) => (await db.query(t, p)).rows);
const types = { html: 'text/html', mjs: 'text/javascript', css: 'text/css', zip: 'application/zip', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' };
const port = +process.argv[2] || 8123;
http.createServer(async (q, s) => {
  const path = new URL(q.url, 'http://x').pathname;
  if (path.startsWith('/api/')) {
    const chunks = []; for await (const c of q) chunks.push(c);
    const r = await handle(new Request(`http://localhost:${port}${q.url}`, { method: q.method, headers: q.headers, body: q.method === 'POST' ? Buffer.concat(chunks) : undefined }));
    s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text());
  }
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (!/^(index\.html|privacy\.html|app\.mjs|logic\.mjs|words\.mjs|home\.mjs|sounds\.mjs|tour\.mjs|bridge\.mjs|planmint-new-tab\.zip|account-ui\.mjs|styles\.css|icon\.svg|icon-\d+\.png|manifest\.webmanifest|fonts\/[\w-]+\.woff2)$/.test(file)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': types[file.split('.').pop()] }); s.end(await readFile(new URL(`../${file}`, import.meta.url)));
}).listen(port, () => console.log(`http://localhost:${port}`));
