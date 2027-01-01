import { sendJson } from '../http/response.js';

export function createHealthRoutes({ nowFn }) {
  return {
    'GET /api/health': (_req, res) => {
      sendJson(res, 200, { ok: true, serverNow: nowFn() });
    },
  };
}
