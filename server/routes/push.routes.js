import { readJsonBody } from '../http/request.js';
import { sendJson } from '../http/response.js';
import {
  countPushSubscriptions,
  deletePushSubscription,
  upsertPushSubscription,
} from '../repositories/reminder.repo.js';
import { createAdminGuard } from '../security/admin-guard.js';

export function createPushRoutes({ db, config, vapid, reminderScheduler, nowFn }) {
  const { getSessionUser, requireAdmin } = createAdminGuard({ db, config });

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
