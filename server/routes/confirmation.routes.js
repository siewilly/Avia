import { sendJson } from '../http/response.js';
import { getLatestBroadcast } from '../repositories/broadcast.repo.js';
import { getDayConfirmations, getLatestDayFeedback } from '../repositories/meal-confirmation.repo.js';
import { getTaipeiDayKey } from '../utils/time.js';

export function createConfirmationRoutes({ db, nowFn }) {
  return {
    'GET /api/confirmations/today': (_req, res) => {
      const now = nowFn();
      const dayKey = getTaipeiDayKey(now);
      const confirmations = getDayConfirmations(db, dayKey);
      const latestFeedback = getLatestDayFeedback(db, dayKey);
      const latestBroadcast = getLatestBroadcast(db);
      sendJson(res, 200, { serverNow: now, dayKey, confirmations, latestFeedback, latestBroadcast });
    },
  };
}
