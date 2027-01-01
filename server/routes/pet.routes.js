import { MAX_PETS_PER_DAY, PET_COOLDOWN_MS } from '../config/domain.config.js';
import { getClientIp } from '../http/request.js';
import { sendJson } from '../http/response.js';
import { getAffectionLeaderboard } from '../repositories/affection.repo.js';
import { recordPetWithQuota } from '../repositories/pet.repo.js';
import { hashIp } from '../security/crypto.js';
import { getAuthenticatedUser } from '../security/user-session.js';
import { formatTaipeiDateTime } from '../utils/time.js';

export function createPetRoutes({ db, config, secret, eventBus, integrations, nowFn }) {
  return {
    'POST /api/pets': (req, res) => {
      const now = nowFn();
      const user = getAuthenticatedUser(req, {
        db,
        cookieName: config.USER_COOKIE_NAME,
        now,
      });
      if (!user) {
        sendJson(res, 401, {
          error: '請先註冊或登入帳號再摸摸 Avia',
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

      try {
        const result = recordPetWithQuota(db, {
          userId: user.id,
          ipHash,
          now,
          maxPerDay: MAX_PETS_PER_DAY,
          maxPerDayByIp: config.MAX_PETS_PER_DAY_BY_IP,
          cooldownMs: PET_COOLDOWN_MS,
        });
        const petPayload = { createdAt: result.event.createdAt };
        eventBus.broadcast(['obs', 'desktop'], 'pet', petPayload);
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
        integrations?.emitPet(petPayload);
        sendJson(res, 201, {
          ok: true,
          createdAt: result.event.createdAt,
          petQuota: result.petQuota,
          affection: result.affection,
        });
      } catch (err) {
        if (err.status && err.status < 500) {
          const payload = { error: err.message, code: err.code };
          if (err.petQuota) payload.petQuota = err.petQuota;
          sendJson(res, err.status, payload);
          return;
        }
        throw err;
      }
    },
  };
}
