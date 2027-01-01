import { sendJson } from '../http/response.js';
import { getDayConfirmations } from '../repositories/meal-confirmation.repo.js';
import { getTaipeiDayKey } from '../utils/time.js';

export function createConfirmationRoutes({ db, nowFn }) {
  return {
    'GET /api/confirmations/today': (_req, res) => {
      const now = nowFn();
      const dayKey = getTaipeiDayKey(now);
      const confirmations = getDayConfirmations(db, dayKey);
      sendJson(res, 200, { serverNow: now, dayKey, confirmations });
    },
  };
}
