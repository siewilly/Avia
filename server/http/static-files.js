import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { sendText } from './response.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon',
};

export function createStaticFileHandler(publicDir) {
  const resolvedRoot = path.resolve(publicDir);

  return async function serveStatic(req, res, reqUrl) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    }

    let pathname;
    try {
      pathname = decodeURIComponent(reqUrl.pathname);
    } catch {
      return sendText(res, 400, 'Bad Request');
    }

    if (pathname === '/obs') {
      res.writeHead(301, { Location: `/obs/${reqUrl.search}` });
      res.end();
      return;
    }

    const relativePath = pathname.replace(/^\/+/, '');
    let filePath = path.resolve(resolvedRoot, relativePath);

    // Block path traversal outside public/
    if (filePath !== resolvedRoot && !filePath.startsWith(resolvedRoot + path.sep)) {
      return sendText(res, 403, 'Forbidden');
    }

    let info;
    try {
      info = await stat(filePath);
    } catch {
      return sendText(res, 404, 'Not Found');
    }

    if (info.isDirectory()) {
      if (!pathname.endsWith('/')) {
        res.writeHead(301, { Location: `${pathname}/${reqUrl.search}` });
        res.end();
        return;
      }
      filePath = path.join(filePath, 'index.html');
      try {
        info = await stat(filePath);
      } catch {
        return sendText(res, 404, 'Not Found');
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await readFile(filePath);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.byteLength,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.end(data);
  };
}
