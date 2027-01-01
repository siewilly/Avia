import { isSameOrigin } from './request.js';
import { sendError, sendJson } from './response.js';
import { createStaticFileHandler } from './static-files.js';

export function createRouter({ publicDir, routeHandlers, corsOrigin = '' }) {
  const serveStatic = createStaticFileHandler(publicDir);
  const allowedOrigin = String(corsOrigin || '').trim();

  return async function handleRequest(req, res) {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

      if (reqUrl.pathname.startsWith('/api/')) {
        const reqOrigin = req.headers.origin;
        const isAllowedCors = Boolean(allowedOrigin && reqOrigin === allowedOrigin);

        if (isAllowedCors) {
          res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Vary', 'Origin');
        }

        if (req.method === 'OPTIONS') {
          res.writeHead(isAllowedCors ? 204 : 403);
          res.end();
          return;
        }

        // Allow API-key machine requests or explicitly configured CORS origin
        const hasApiKey = Boolean(req.headers['x-api-key']);
        if (req.method === 'POST' && !hasApiKey && !isAllowedCors && !isSameOrigin(req)) {
          return sendJson(res, 403, { error: '跨來源請求已被拒絕', code: 'CSRF_ORIGIN_MISMATCH' });
        }

        const key = `${req.method} ${reqUrl.pathname}`;
        const handler = routeHandlers[key];
        if (!handler) {
          return sendJson(res, 404, { error: '找不到此 API 路徑', code: 'NOT_FOUND' });
        }
        return await handler(req, res, reqUrl);
      }

      return await serveStatic(req, res, reqUrl);
    } catch (err) {
      return sendError(res, err);
    }
  };
}
