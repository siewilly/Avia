import { sendJson } from '../http/response.js';
import { getAuthenticatedUser } from './user-session.js';

export function createAdminGuard({ db, config }) {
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

  return { getSessionUser, requireAdmin };
}
