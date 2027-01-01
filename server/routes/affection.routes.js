import { AFFECTION_RULES } from '../config/affection.config.js';
import { sendJson } from '../http/response.js';
import { getAffectionLeaderboard } from '../repositories/affection.repo.js';

export function createAffectionRoutes({ db }) {
  return {
    'GET /api/affection/leaderboard': (_req, res, reqUrl) => {
      const limit = Number(reqUrl.searchParams.get('limit')) || AFFECTION_RULES.LEADERBOARD_LIMIT;
      const entries = getAffectionLeaderboard(db, limit);
      sendJson(res, 200, { entries });
    },
  };
}
