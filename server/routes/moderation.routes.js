import { readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import { getAffectionLeaderboard } from '../repositories/affection.repo.js';
import {
  banUserWithPenalty,
  listBannedUsers,
  PERMANENT_BAN_MESSAGE,
  unbanUser,
} from '../repositories/moderation.repo.js';
import { createAdminGuard } from '../security/admin-guard.js';

export function createModerationRoutes({ db, config, eventBus, nowFn }) {
  const { requireAdmin } = createAdminGuard({ db, config });

  return {
    'GET /api/admin/bans': (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;
      const entries = listBannedUsers(db, now);
      sendJson(res, 200, { entries, total: entries.length });
    },

    'POST /api/admin/users/ban': async (req, res) => {
      const now = nowFn();
      const admin = requireAdmin(req, res, now);
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      try {
        const result = banUserWithPenalty(db, {
          userId: body.userId,
          username: body.username,
          days: Number(body.days),
          reason: body.reason,
          adminId: admin.id,
          penaltyPoints: 100,
          now,
        });
        eventBus.broadcast(['public'], 'leaderboard', {
          entries: getAffectionLeaderboard(db),
        });
        eventBus.broadcast(['public'], 'user_moderation', {
          userId: result.id,
          action: result.isPermanentlyBanned ? 'permanent_ban' : 'ban',
          banReason: result.banReason,
          bannedUntil: result.bannedUntil,
          banCount: result.banCount,
          isPermanentlyBanned: result.isPermanentlyBanned,
          message: result.isPermanentlyBanned ? PERMANENT_BAN_MESSAGE : '',
        });
        sendJson(res, 200, { ok: true, result });
      } catch (err) {
        if (err.status && err.status < 500) {
          sendJson(res, err.status, { error: err.message, code: err.code });
          return;
        }
        throw err;
      }
    },

    'POST /api/admin/users/unban': async (req, res) => {
      const admin = requireAdmin(req, res, nowFn());
      if (!admin) return;

      const body = await readJsonBody(req, config.MAX_JSON_BODY_BYTES);
      try {
        const user = unbanUser(db, { userId: body.userId, username: body.username });
        eventBus.broadcast(['public'], 'user_moderation', {
          userId: user.id,
          action: 'unban',
          banReason: '',
          bannedUntil: 0,
          banCount: user.banCount,
          isPermanentlyBanned: false,
        });
        sendJson(res, 200, { ok: true, user });
      } catch (err) {
        if (err.status && err.status < 500) {
          sendJson(res, err.status, { error: err.message, code: err.code });
          return;
        }
        throw err;
      }
    },
  };
}
