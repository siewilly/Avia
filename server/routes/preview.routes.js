import { readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';

export function createPreviewRoutes({ config, setAnytimeFeed, getAnytimeFeed }) {
  return {
    'POST /api/preview/anytime': async (req, res) => {
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const enabled = Boolean(body.enabled);
      setAnytimeFeed(enabled);
      sendJson(res, 200, {
        ok: true,
        previewMode: true,
        anytimeFeed: getAnytimeFeed(),
      });
    },
  };
}
