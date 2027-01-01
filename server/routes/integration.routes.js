import crypto from 'node:crypto';
import {
  ALLOWED_FOOD_IDS,
  DEFAULT_NICKNAME,
  MAX_MESSAGE_LENGTH,
  MAX_NICKNAME_LENGTH,
  MEAL_BY_ID,
} from '../config/domain.config.js';
import { readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import { confirmMeal, getDayConfirmations } from '../repositories/meal-confirmation.repo.js';
import { getActiveMeal, getTaipeiDayKey } from '../utils/time.js';

function verifyApiKey(provided, expected) {
  if (typeof provided !== 'string' || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createIntegrationRoutes({ db, config, eventBus, integrations, nowFn }) {
  function requireApiKey(req, res) {
    const provided = req.headers['x-api-key'];
    if (!verifyApiKey(provided, config.INTEGRATION_API_KEY)) {
      sendJson(res, 401, { error: '無效的 X-API-Key', code: 'INVALID_API_KEY' });
      return false;
    }
    return true;
  }

  return {
    'POST /api/integrations/feed': async (req, res) => {
      if (!requireApiKey(req, res)) return;
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const food = String(body.food ?? '').trim();
      if (!ALLOWED_FOOD_IDS.has(food)) {
        sendJson(res, 400, { error: '請提供有效的食物選項', code: 'INVALID_FOOD' });
        return;
      }

      const now = nowFn();
      const activeMeal = getActiveMeal(now);
      const event = {
        id: `ext-${now}`,
        food,
        nickname: String(body.nickname ?? '').trim().slice(0, MAX_NICKNAME_LENGTH) || DEFAULT_NICKNAME,
        message: String(body.message ?? '').trim().slice(0, MAX_MESSAGE_LENGTH),
        meal: activeMeal?.id || 'external',
        mealLabel: activeMeal?.label || '外部互動',
        createdAt: now,
      };

      eventBus.broadcast(['public', 'obs'], 'feed', event);
      integrations?.emitFeed(event);
      sendJson(res, 200, { ok: true, event });
    },

    'POST /api/integrations/pet': (req, res) => {
      if (!requireApiKey(req, res)) return;
      const now = nowFn();
      const payload = { createdAt: now, source: 'integration' };
      eventBus.broadcast(['obs'], 'pet', payload);
      integrations?.emitPet(payload);
      sendJson(res, 200, { ok: true, ...payload });
    },

    'POST /api/integrations/confirmations': async (req, res) => {
      if (!requireApiKey(req, res)) return;
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const mealId = String(body.mealId ?? '').trim();
      if (!MEAL_BY_ID.has(mealId)) {
        sendJson(res, 400, { error: '無效的餐次選項', code: 'INVALID_MEAL' });
        return;
      }

      const now = nowFn();
      const dayKey = getTaipeiDayKey(now);
      confirmMeal(db, { dayKey, mealId, confirmedBy: null, now });
      const confirmations = getDayConfirmations(db, dayKey);

      const payload = { dayKey, mealId, confirmedAt: now, confirmations };
      eventBus.broadcast(['obs', 'public'], 'meal_confirmed', payload);
      integrations?.emitMealConfirmed(payload);
      sendJson(res, 200, { ok: true, ...payload });
    },
  };
}
