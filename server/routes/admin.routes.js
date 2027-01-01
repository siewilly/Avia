import { MEAL_BY_ID } from '../config/domain.config.js';
import { isSecureRequest, readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import {
  createAdminSession,
  deleteAdminSession,
  findAdminByEmail,
  findSessionAdmin,
} from '../repositories/admin.repo.js';
import {
  confirmMeal,
  getDayConfirmations,
} from '../repositories/meal-confirmation.repo.js';
import { buildSetCookie, parseCookies } from '../security/cookies.js';
import { verifyPassword } from '../security/crypto.js';
import { getTaipeiDayKey } from '../utils/time.js';

export function createAdminRoutes({ db, config, eventBus, integrations, nowFn }) {
  function getAuthenticatedAdmin(req, now) {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[config.ADMIN_COOKIE_NAME];
    return findSessionAdmin(db, rawToken, now);
  }

  return {
    'GET /api/admin/me': (req, res) => {
      const admin = getAuthenticatedAdmin(req, nowFn());
      if (!admin) {
        sendJson(res, 200, { authenticated: false, admin: null });
        return;
      }
      sendJson(res, 200, {
        authenticated: true,
        admin: { id: admin.id, email: admin.email },
      });
    },

    'POST /api/admin/login': async (req, res) => {
      const now = nowFn();
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');

      if (!email || !password) {
        sendJson(res, 400, { error: '請輸入管理員 Email 與密碼', code: 'MISSING_CREDENTIALS' });
        return;
      }

      const admin = findAdminByEmail(db, email);
      if (!admin || !verifyPassword(password, admin.passwordHash)) {
        sendJson(res, 401, { error: '登入失敗，請確認帳密', code: 'INVALID_CREDENTIALS' });
        return;
      }

      const session = createAdminSession(db, {
        adminId: admin.id,
        ttlMs: config.ADMIN_SESSION_TTL_MS,
        now,
      });

      const cookie = buildSetCookie(config.ADMIN_COOKIE_NAME, session.rawToken, {
        maxAgeSec: Math.floor(config.ADMIN_SESSION_TTL_MS / 1000),
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
        secure: isSecureRequest(req, config.TRUST_PROXY),
      });

      sendJson(
        res,
        200,
        { authenticated: true, admin: { id: admin.id, email: admin.email } },
        { 'Set-Cookie': cookie }
      );
    },

    'POST /api/admin/logout': (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[config.ADMIN_COOKIE_NAME];
      if (rawToken) {
        deleteAdminSession(db, rawToken);
      }

      const clearCookie = buildSetCookie(config.ADMIN_COOKIE_NAME, '', {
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
      const admin = getAuthenticatedAdmin(req, now);
      if (!admin) {
        sendJson(res, 401, { error: '請先登入管理員帳號', code: 'UNAUTHORIZED' });
        return;
      }

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const mealId = String(body.mealId ?? '').trim();
      if (!MEAL_BY_ID.has(mealId)) {
        sendJson(res, 400, { error: '無效的餐次選項', code: 'INVALID_MEAL' });
        return;
      }

      const dayKey = getTaipeiDayKey(now);
      confirmMeal(db, { dayKey, mealId, confirmedBy: admin.id, now });
      const confirmations = getDayConfirmations(db, dayKey);

      const payload = {
        dayKey,
        mealId,
        confirmedAt: now,
        confirmations,
      };
      eventBus.broadcast(['obs', 'public'], 'meal_confirmed', payload);
      integrations?.emitMealConfirmed(payload);

      sendJson(res, 200, { ok: true, dayKey, mealId, confirmations });
    },
  };
}
