import {
  FEED_COOLDOWN_MS,
  MAX_FEEDS_PER_MEAL,
  MAX_PETS_PER_DAY,
  PET_COOLDOWN_MS,
  RECENT_FEED_LIMIT,
} from '../config/domain.config.js';
import { getClientIp, readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import {
  getAffectionLeaderboard,
  getDailyFavoriteFoodId,
  getUserAffectionStatus,
} from '../repositories/affection.repo.js';
import {
  getQuotaStatus,
  getRecentFeeds,
  recordFeedWithQuota,
} from '../repositories/feed.repo.js';
import { getPetQuotaStatus } from '../repositories/pet.repo.js';
import { hashIp } from '../security/crypto.js';
import { getAuthenticatedUser } from '../security/user-session.js';
import { formatTaipeiDateTime, getActiveMeal, getTaipeiDayKey } from '../utils/time.js';

export function createFeedRoutes({
  db,
  config,
  secret,
  eventBus,
  integrations,
  reminderScheduler,
  nowFn,
  isAnytimeFeedEnabled = () => false,
}) {
  return {
    'GET /api/quota': (req, res) => {
      const now = nowFn();
      const dayKey = getTaipeiDayKey(now);
      const allowAnytime = isAnytimeFeedEnabled();
      const meal =
        getActiveMeal(now) ||
        (allowAnytime
          ? { id: 'dinner', start: 0, end: 24, label: '預覽測試', rangeLabel: '預覽全天開放' }
          : null);
      const user = getAuthenticatedUser(req, {
        db,
        cookieName: config.USER_COOKIE_NAME,
        now,
      });

      const favoriteFoodId = getDailyFavoriteFoodId(dayKey);

      if (!user) {
        sendJson(res, 200, {
          authenticated: false,
          user: null,
          serverNow: now,
          dayKey,
          favoriteFoodId,
          previewMode: Boolean(config.PREVIEW_MODE),
          anytimeFeed: Boolean(allowAnytime),
          meal: meal
            ? { id: meal.id, label: meal.label, rangeLabel: meal.rangeLabel, start: meal.start, end: meal.end }
            : null,
          feed: null,
          pet: null,
          affection: null,
        });
        return;
      }

      const ipHash = hashIp(getClientIp(req, config.TRUST_PROXY), secret);
      const feed = getQuotaStatus(db, {
        userId: user.id,
        ipHash,
        now,
        maxPerMeal: MAX_FEEDS_PER_MEAL,
        maxPerMealByIp: config.MAX_FEEDS_PER_MEAL_BY_IP,
        cooldownMs: FEED_COOLDOWN_MS,
        allowAnytime,
      });
      const pet = getPetQuotaStatus(db, {
        userId: user.id,
        ipHash,
        now,
        maxPerDay: MAX_PETS_PER_DAY,
        maxPerDayByIp: config.MAX_PETS_PER_DAY_BY_IP,
        cooldownMs: PET_COOLDOWN_MS,
      });
      const affection = getUserAffectionStatus(db, { userId: user.id, dayKey });

      sendJson(res, 200, {
        authenticated: true,
        user,
        serverNow: now,
        dayKey,
        favoriteFoodId,
        previewMode: Boolean(config.PREVIEW_MODE),
        anytimeFeed: Boolean(allowAnytime),
        meal: feed.meal,
        feed,
        pet,
        affection,
        ban: user.isBanned
          ? {
              bannedUntil: user.bannedUntil,
              reason: user.banReason,
              banCount: Number(user.banCount || 0),
            }
          : null,
      });
    },

    'GET /api/feeds': (_req, res, reqUrl) => {
      const rawLimit = Number(reqUrl.searchParams.get('limit')) || RECENT_FEED_LIMIT;
      const entries = getRecentFeeds(db, rawLimit);
      sendJson(res, 200, { entries });
    },

    'POST /api/feeds': async (req, res) => {
      const now = nowFn();
      const user = getAuthenticatedUser(req, {
        db,
        cookieName: config.USER_COOKIE_NAME,
        now,
      });
      if (!user) {
        sendJson(res, 401, {
          error: '請先註冊或登入帳號再餵食 Avia',
          code: 'AUTH_REQUIRED',
        });
        return;
      }
      if (user.isBanned) {
        const banCount = Number(user.banCount || 0);
        const reason = user.banReason || '不當提醒或留言';
        sendJson(res, 403, {
          error: `你的帳號已被管理員暫停互動至 ${formatTaipeiDateTime(user.bannedUntil)}（理由：${reason}，累計違規 ${banCount}/3 次）`,
          code: 'USER_BANNED',
          bannedUntil: user.bannedUntil,
          banReason: reason,
          banCount,
        });
        return;
      }

      const ipHash = hashIp(getClientIp(req, config.TRUST_PROXY), secret);
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);

      try {
        const result = recordFeedWithQuota(db, {
          userId: user.id,
          ipHash,
          food: body.food,
          // Always bind feed records to the authenticated account's nickname
          nickname: user.nickname,
          message: body.message,
          now,
          maxPerMeal: MAX_FEEDS_PER_MEAL,
          maxPerMealByIp: config.MAX_FEEDS_PER_MEAL_BY_IP,
          cooldownMs: FEED_COOLDOWN_MS,
          allowAnytime: isAnytimeFeedEnabled(),
        });

        eventBus.broadcast(['public', 'obs', 'desktop'], 'feed', result.event);
        if (result.affection?.gainedPoints > 0) {
          eventBus.broadcast(['public'], 'leaderboard', {
            entries: getAffectionLeaderboard(db),
          });
        }
        if (result.affection?.leveledUp) {
          eventBus.broadcast(['obs', 'desktop'], 'level_up', {
            level: result.affection.status.level,
            title: result.affection.status.title,
          });
        }
        integrations?.emitFeed(result.event);
        reminderScheduler?.handleFeedActivity(result.event).catch((err) => {
          console.warn('Reminder check after feed failed:', err.message);
        });
        sendJson(res, 201, result);
      } catch (err) {
        if (err.status && err.status < 500) {
          const payload = { error: err.message, code: err.code || 'REQUEST_ERROR' };
          if (err.quota) payload.feedQuota = err.quota;
          sendJson(res, err.status, payload);
          return;
        }
        throw err;
      }
    },
  };
}
