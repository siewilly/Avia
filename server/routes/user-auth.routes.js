import { getClientIp, isSecureRequest, readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import { PERMANENT_BAN_MESSAGE } from '../repositories/moderation.repo.js';
import {
  clearFailedLogins,
  countRecentFailedLogins,
  createUserSession,
  deleteUserSession,
  findUserByUsername,
  recordFailedLogin,
  registerUser,
  updateLastLogin,
} from '../repositories/user.repo.js';
import { buildSetCookie, parseCookies } from '../security/cookies.js';
import { hashIp, verifyPassword } from '../security/crypto.js';
import { getAuthenticatedUser } from '../security/user-session.js';

export function createUserAuthRoutes({ db, config, secret, nowFn }) {
  function issueSessionCookie(req, userId, now) {
    const session = createUserSession(db, {
      userId,
      ttlMs: config.USER_SESSION_TTL_MS,
      now,
    });
    return buildSetCookie(config.USER_COOKIE_NAME, session.rawToken, {
      maxAgeSec: Math.floor(config.USER_SESSION_TTL_MS / 1000),
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      secure: isSecureRequest(req, config.TRUST_PROXY),
    });
  }

  return {
    'GET /api/auth/me': (req, res) => {
      const user = getAuthenticatedUser(req, {
        db,
        cookieName: config.USER_COOKIE_NAME,
        now: nowFn(),
      });
      sendJson(res, 200, { authenticated: Boolean(user), user: user || null });
    },

    'POST /api/auth/register': async (req, res) => {
      const now = nowFn();
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const ipHash = hashIp(getClientIp(req, config.TRUST_PROXY), secret);

      try {
        const user = registerUser(db, {
          username: body.username,
          nickname: body.nickname,
          password: body.password,
          ipHash,
          now,
          maxRegistersPerHour: config.MAX_REGISTERS_PER_IP_PER_HOUR,
        });

        const cookie = issueSessionCookie(req, user.id, now);
        sendJson(res, 201, { authenticated: true, user }, { 'Set-Cookie': cookie });
      } catch (err) {
        if (err.status && err.status < 500) {
          sendJson(res, err.status, { error: err.message, code: err.code });
          return;
        }
        throw err;
      }
    },

    'POST /api/auth/login': async (req, res) => {
      const now = nowFn();
      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      const username = String(body.username ?? '').trim();
      const password = String(body.password ?? '');
      const ipHash = hashIp(getClientIp(req, config.TRUST_PROXY), secret);

      if (!username || !password) {
        sendJson(res, 400, { error: '請輸入帳號與密碼', code: 'MISSING_CREDENTIALS' });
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

      if (account.isPermanentlyBanned) {
        sendJson(res, 403, {
          error: PERMANENT_BAN_MESSAGE,
          code: 'ACCOUNT_PERMANENTLY_BANNED',
          banReason: account.banReason || '',
          banCount: Number(account.banCount || 3),
        });
        return;
      }

      clearFailedLogins(db, { ipHash, username });
      updateLastLogin(db, { userId: account.id, now });

      const user = {
        id: account.id,
        username: account.username,
        nickname: account.nickname,
        isAdmin: Boolean(account.isAdmin),
      };
      const cookie = issueSessionCookie(req, user.id, now);
      sendJson(res, 200, { authenticated: true, user }, { 'Set-Cookie': cookie });
    },

    'POST /api/auth/logout': (req, res) => {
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
  };
}
