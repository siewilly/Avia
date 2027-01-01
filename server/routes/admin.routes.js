import { MEAL_BY_ID } from '../config/domain.config.js';
import { getClientIp, isSecureRequest, readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import {
  getAffectionLeaderboard,
  getAllUsersAffection,
} from '../repositories/affection.repo.js';
import { createBroadcast } from '../repositories/broadcast.repo.js';
import { getAdminFeedHistory } from '../repositories/feed.repo.js';
import {
  confirmMeal,
  getDayConfirmations,
  getLatestDayFeedback,
  resetDayConfirmations,
} from '../repositories/meal-confirmation.repo.js';
import {
  countPushSubscriptions,
  deletePushSubscription,
  getOwnerPreferences,
  updateOwnerPreferences,
  upsertPushSubscription,
} from '../repositories/reminder.repo.js';
import {
  clearFailedLogins,
  countRecentFailedLogins,
  createUserSession,
  deleteUserSession,
  findUserByUsername,
  recordFailedLogin,
  updateLastLogin,
} from '../repositories/user.repo.js';
import { buildSetCookie, parseCookies } from '../security/cookies.js';
import { hashIp, verifyPassword } from '../security/crypto.js';
import { getAuthenticatedUser } from '../security/user-session.js';
import { getTaipeiDayKey } from '../utils/time.js';

export function createAdminRoutes({
  db,
  config,
  secret,
  eventBus,
  integrations,
  vapid,
  reminderScheduler,
  nowFn,
}) {
  function getSessionUser(req, now) {
    return getAuthenticatedUser(req, {
      db,
      cookieName: config.USER_COOKIE_NAME,
      now,
    });
  }

  function requireAdmin(req, res, now) {
    const user = getSessionUser(req, now);
    if (!user) {
      sendJson(res, 401, { error: '請先登入管理員帳號', code: 'UNAUTHORIZED' });
      return null;
    }
    if (!user.isAdmin) {
      sendJson(res, 403, { error: '此帳號沒有管理員權限', code: 'FORBIDDEN' });
      return null;
    }
    return user;
  }

  return {
    'GET /api/push/vapid-public-key': (_req, res) => {
      sendJson(res, 200, { publicKey: vapid?.publicKey || '' });
    },

    'POST /api/push/subscribe': async (req, res) => {
      const now = nowFn();
      const user = getSessionUser(req, now);
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const sub = body.subscription || body;
      upsertPushSubscription(db, {
        role: 'viewer',
        adminId: null,
        userId: user?.id || null,
        endpoint: sub.endpoint,
        p256dh: sub.keys?.p256dh,
        auth: sub.keys?.auth,
        deviceLabel: body.deviceLabel || req.headers['user-agent'] || '',
        now,
      });
      sendJson(res, 201, { ok: true, subscriptionCount: countPushSubscriptions(db, 'viewer') });
    },

    'POST /api/push/unsubscribe': async (req, res) => {
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      if (body.endpoint) {
        deletePushSubscription(db, body.endpoint);
      }
      sendJson(res, 200, { ok: true, subscriptionCount: countPushSubscriptions(db, 'viewer') });
    },

    'GET /api/admin/me': (req, res) => {
      const user = getSessionUser(req, nowFn());
      if (!user || !user.isAdmin) {
        sendJson(res, 200, { authenticated: false, admin: null, user: user || null });
        return;
      }
      sendJson(res, 200, {
        authenticated: true,
        admin: { id: user.id, username: user.username, nickname: user.nickname },
        user,
      });
    },

    'POST /api/admin/login': async (req, res) => {
      const now = nowFn();
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const username = String(body.username ?? body.email ?? '').trim();
      const password = String(body.password ?? '');
      const ipHash = hashIp(getClientIp(req, config.TRUST_PROXY), secret);

      if (!username || !password) {
        sendJson(res, 400, { error: '請輸入管理員帳號與密碼', code: 'MISSING_CREDENTIALS' });
        return;
      }

      const failCount = countRecentFailedLogins(db, {
        ipHash,
        username,
        sinceMs: now - config.LOGIN_WINDOW_MS,
      });
      if (failCount >= config.LOGIN_MAX_FAILS_PER_WINDOW) {
        sendJson(res, 429, {
          error: '登入失敗次數過多，請稍候 10 分鐘再試',
          code: 'LOGIN_LOCKED',
        });
        return;
      }

      const account = findUserByUsername(db, username);
      if (!account || !verifyPassword(password, account.passwordHash)) {
        recordFailedLogin(db, { ipHash, username, now });
        sendJson(res, 401, { error: '帳號或密碼錯誤', code: 'INVALID_CREDENTIALS' });
        return;
      }

      if (!account.isAdmin) {
        sendJson(res, 403, {
          error: '此帳號尚未被授予管理員權限，請由伺服器端手動授權',
          code: 'NOT_ADMIN',
        });
        return;
      }

      clearFailedLogins(db, { ipHash, username });
      updateLastLogin(db, { userId: account.id, now });

      const session = createUserSession(db, {
        userId: account.id,
        ttlMs: config.USER_SESSION_TTL_MS,
        now,
      });

      const cookie = buildSetCookie(config.USER_COOKIE_NAME, session.rawToken, {
        maxAgeSec: Math.floor(config.USER_SESSION_TTL_MS / 1000),
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
        secure: isSecureRequest(req, config.TRUST_PROXY),
      });

      const admin = { id: account.id, username: account.username, nickname: account.nickname };
      sendJson(
        res,
        200,
        { authenticated: true, admin, user: { ...admin, isAdmin: true } },
        { 'Set-Cookie': cookie }
      );
    },

    'POST /api/admin/logout': (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[config.USER_COOKIE_NAME];
      if (rawToken) {
        deleteUserSession(db, rawToken);
      }

      const clearCookie = buildSetCookie(config.USER_COOKIE_NAME, '', {
        maxAgeSec: 0,
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
        secure: isSecureRequest(req, config.TRUST_PROXY),
      });

      sendJson(res, 200, { ok: true, authenticated: false }, { 'Set-Cookie': clearCookie });
    },

    'POST /api/admin/confirmations': async (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const mealId = String(body.mealId ?? '').trim();
      if (!MEAL_BY_ID.has(mealId)) {
        sendJson(res, 400, { error: '無效的餐次選項', code: 'INVALID_MEAL' });
        return;
      }

      const dayKey = getTaipeiDayKey(now);
      confirmMeal(db, { dayKey, mealId, note: body.note, confirmedBy: admin.id, now });
      const confirmations = getDayConfirmations(db, dayKey);
      const latestFeedback = getLatestDayFeedback(db, dayKey);

      const payload = {
        dayKey,
        mealId,
        confirmedAt: now,
        confirmations,
        latestFeedback,
      };
      eventBus.broadcast(['obs', 'public', 'desktop'], 'meal_confirmed', payload);
      integrations?.emitMealConfirmed(payload);
      reminderScheduler
        ?.sendViewerPush({
          title: `💗 Avia 已確認${latestFeedback.mealLabel}`,
          body: latestFeedback.note || '我已經去吃飯囉！謝謝大家提醒 💗',
          url: '/',
        })
        .catch((err) => {
          console.warn('Viewer push on meal confirmation failed:', err.message);
        });

      sendJson(res, 200, { ok: true, ...payload });
    },

    'POST /api/admin/confirmations/reset': async (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES).catch(() => ({}));
      const rawMealId = body.mealId ? String(body.mealId).trim() : null;
      const mealId = rawMealId && MEAL_BY_ID.has(rawMealId) ? rawMealId : null;
      const dayKey = getTaipeiDayKey(now);

      resetDayConfirmations(db, { dayKey, mealId });
      const confirmations = getDayConfirmations(db, dayKey);
      const latestFeedback = getLatestDayFeedback(db, dayKey);
      const payload = { dayKey, confirmations, latestFeedback };
      eventBus.broadcast(['obs', 'public', 'desktop'], 'meal_confirmed', payload);
      sendJson(res, 200, { ok: true, ...payload });
    },

    'POST /api/admin/broadcast': async (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      let broadcast;
      try {
        broadcast = createBroadcast(db, {
          adminId: admin.id,
          adminNickname: admin.nickname,
          message: body.message,
          now,
        });
      } catch (err) {
        if (err.status && err.status < 500) {
          sendJson(res, err.status, { error: err.message, code: err.code });
          return;
        }
        throw err;
      }

      eventBus.broadcast(['public', 'obs', 'desktop'], 'admin_broadcast', broadcast);
      const pushResult = reminderScheduler
        ? await reminderScheduler.sendViewerPush({
            title: `📣 ${admin.nickname || 'Avia'} 廣播！`,
            body: broadcast.message,
            url: '/',
          })
        : { total: 0, sent: 0, removed: 0, errors: [] };

      sendJson(res, 201, { ok: true, broadcast, pushResult });
    },

    'GET /api/admin/affection': (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;

      const dayKey = getTaipeiDayKey(now);
      sendJson(res, 200, {
        dayKey,
        leaderboard: getAffectionLeaderboard(db, 10),
        users: getAllUsersAffection(db, dayKey),
      });
    },

    'GET /api/admin/feeds': (req, res, reqUrl) => {
      const admin = requireAdmin(req, res, nowFn());
      if (!admin) return;

      const limit = Number(reqUrl.searchParams.get('limit')) || 50;
      const offset = Number(reqUrl.searchParams.get('offset')) || 0;
      const query = reqUrl.searchParams.get('q') || '';
      const rawOnlyMsg = reqUrl.searchParams.get('onlyWithMessage');
      const onlyWithMessage = rawOnlyMsg === '1' || rawOnlyMsg === 'true';

      sendJson(res, 200, getAdminFeedHistory(db, { limit, offset, query, onlyWithMessage }));
    },

    'GET /api/admin/reminder-settings': (req, res) => {
      const admin = requireAdmin(req, res, nowFn());
      if (!admin) return;
      const preferences = getOwnerPreferences(db);
      const subscriptionCount = countPushSubscriptions(db, 'admin');
      const viewerSubscriptionCount = countPushSubscriptions(db, 'viewer');
      sendJson(res, 200, { preferences, subscriptionCount, viewerSubscriptionCount });
    },

    'POST /api/admin/reminder-settings': async (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const preferences = updateOwnerPreferences(db, {
        dndEnabled: typeof body.dndEnabled === 'boolean' ? body.dndEnabled : undefined,
        reminderIntervalMs: body.reminderIntervalMs,
        notifyOnFeed: typeof body.notifyOnFeed === 'boolean' ? body.notifyOnFeed : undefined,
        now,
      });
      eventBus.broadcast(['desktop'], 'owner_preferences', preferences);
      sendJson(res, 200, { ok: true, preferences });
    },

    'POST /api/admin/push/subscribe': async (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const sub = body.subscription || body;
      upsertPushSubscription(db, {
        role: 'admin',
        adminId: admin.id,
        userId: admin.id,
        endpoint: sub.endpoint,
        p256dh: sub.keys?.p256dh,
        auth: sub.keys?.auth,
        deviceLabel: body.deviceLabel || req.headers['user-agent'] || '',
        now,
      });
      sendJson(res, 201, { ok: true, subscriptionCount: countPushSubscriptions(db, 'admin') });
    },

    'POST /api/admin/push/unsubscribe': async (req, res) => {
      const admin = requireAdmin(req, res, nowFn());
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      if (body.endpoint) {
        deletePushSubscription(db, body.endpoint);
      }
      sendJson(res, 200, { ok: true, subscriptionCount: countPushSubscriptions(db, 'admin') });
    },

    'POST /api/admin/push/test': async (req, res) => {
      const admin = requireAdmin(req, res, nowFn());
      if (!admin) return;

      const result = reminderScheduler
        ? await reminderScheduler.sendTestPush()
        : { total: 0, sent: 0, removed: 0 };
      sendJson(res, 200, { ok: true, result });
    },
  };
}
