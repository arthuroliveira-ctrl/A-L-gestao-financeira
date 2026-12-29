// Servidor local que imita o subcaminho do GitHub Pages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../site', import.meta.url));
const BASE = '/al-gestao-financeira/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

export function startServer(port = 5173) {
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (!pathname.startsWith(BASE)) return res.writeHead(302, { location: BASE }).end();
    try {
      const file = resolve(ROOT, decodeURIComponent(pathname.slice(BASE.length)) || 'index.html');
      if (!file.startsWith(ROOT + sep)) throw new Error('fora da pasta');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404).end('Não encontrado');
    }
  });
  return new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', () => {
    server.url = `http://localhost:${server.address().port}${BASE}`;
    ok(server);
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`Abra ${(await startServer()).url}`);
