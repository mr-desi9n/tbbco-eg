import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname);
const PORT = Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function safeResolve(relPath) {
  const cleaned = String(relPath || '').replace(/^\/+/, '');
  const resolved = path.resolve(ROOT, cleaned);
  if (!resolved.startsWith(ROOT + path.sep) && resolved !== ROOT) {
    throw new Error(`Invalid path outside root: ${relPath}`);
  }
  return resolved;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > 35 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    if (req.method === 'GET' && pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, mode: 'local-cms-server' }));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/publish-local') {
      const body = await readJsonBody(req);
      const written = [];

      if (Array.isArray(body.files)) {
        for (const f of body.files) {
          if (!f?.repoPath || !f?.contentBase64) continue;
          const dest = safeResolve(f.repoPath);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, Buffer.from(f.contentBase64, 'base64'));
          written.push(f.repoPath);
        }
      }

      if (body.productsData) {
        const prodDest = safeResolve('data/products.json');
        fs.mkdirSync(path.dirname(prodDest), { recursive: true });
        fs.writeFileSync(prodDest, JSON.stringify(body.productsData, null, 2));
        written.push('data/products.json');
      }

      if (body.projectsData) {
        const projDest = safeResolve('data/projects.json');
        fs.mkdirSync(path.dirname(projDest), { recursive: true });
        fs.writeFileSync(projDest, JSON.stringify(body.projectsData, null, 2));
        written.push('data/projects.json');
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, written }));
      return;
    }

    let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (rel.endsWith('/')) rel += 'index.html';
    let target = safeResolve(rel);
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
      target = path.join(target, 'index.html');
    }

    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(target).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';
    const headers = { 'Content-Type': contentType };
    if (ext === '.json' || rel.startsWith('admin/')) {
      headers['Cache-Control'] = 'no-store';
    }

    res.writeHead(200, headers);
    fs.createReadStream(target).pipe(res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: err.message }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`TABBCO Website & CMS running at http://127.0.0.1:${PORT}/admin/`);
});
