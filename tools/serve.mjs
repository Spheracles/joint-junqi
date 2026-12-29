// 開發用的靜態伺服器：node tools/serve.mjs [埠號]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
http.createServer(async (q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root)) { r.writeHead(403).end(); return; }
  try {
    const body = await readFile(p);
    r.writeHead(200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch { r.writeHead(404).end('not found'); }
}).listen(Number(process.argv[2] || 8123), '127.0.0.1');
