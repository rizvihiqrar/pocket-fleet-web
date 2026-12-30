// Serves dist/ under /pocket-fleet-web/ (the GitHub Pages address) with plain static headers, so a test
// can prove the app, its service worker and the OCR files work from a sub-path. Usage: node scripts/serve-subpath.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';

const PREFIX = '/pocket-fleet-web/';
const port = Number(process.argv[2] || 4378);
const root = join(process.cwd(), 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.gz': 'application/gzip', '.png': 'image/png' };

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/pocket-fleet-web') { res.writeHead(301, { Location: PREFIX }); res.end(); return; }
  if (!url.pathname.startsWith(PREFIX)) { res.writeHead(404); res.end('not under the sub-path'); return; }
  let rel = normalize(decodeURIComponent(url.pathname.slice(PREFIX.length))).replace(/^(\.\.[/\\])+/, '');
  if (rel === '' || rel === '.') rel = 'index.html';
  else if (rel.endsWith('/') || rel.endsWith('\\')) rel += 'index.html';
  try {
    const data = await readFile(join(root, rel));
    res.writeHead(200, { 'Content-Type': TYPES[extname(rel)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`serving dist at http://127.0.0.1:${port}${PREFIX}`));
