export const ALLOWED_REMINDER_INTERVALS_MS = new Set([900000, 1800000, 3600000]);
const DEFAULT_INTERVAL_MS = 900000;

export function getOwnerPreferences(db) {
  const row = db
    .prepare(`
      SELECT
        dnd_enabled AS dndEnabled,
        reminder_interval_ms AS reminderIntervalMs,
        COALESCE(notify_on_feed, 1) AS notifyOnFeed,
        updated_at AS updatedAt
      FROM owner_preferences
      WHERE id = 1
    `)
    .get();

  if (!row) {
    return {
      dndEnabled: false,
      reminderIntervalMs: DEFAULT_INTERVAL_MS,
      notifyOnFeed: true,
      updatedAt: null,
    };
  }
  return {
    dndEnabled: Boolean(row.dndEnabled),
    reminderIntervalMs: Number(row.reminderIntervalMs) || DEFAULT_INTERVAL_MS,
    notifyOnFeed: Boolean(row.notifyOnFeed),
    updatedAt: row.updatedAt,
  };
}

export function updateOwnerPreferences(
  db,
  { dndEnabled, reminderIntervalMs, notifyOnFeed, now = Date.now() }
) {
  const current = getOwnerPreferences(db);
  const nextDnd = typeof dndEnabled === 'boolean' ? dndEnabled : current.dndEnabled;
  const nextNotifyOnFeed =
    typeof notifyOnFeed === 'boolean' ? notifyOnFeed : current.notifyOnFeed;
  const nextInterval = ALLOWED_REMINDER_INTERVALS_MS.has(Number(reminderIntervalMs))
    ? Number(reminderIntervalMs)
    : current.reminderIntervalMs;

  db.prepare(`
    INSERT INTO owner_preferences (id, dnd_enabled, reminder_interval_ms, notify_on_feed, updated_at)
    VALUES (1, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET
      dnd_enabled = excluded.dnd_enabled,
      reminder_interval_ms = excluded.reminder_interval_ms,
      notify_on_feed = excluded.notify_on_feed,
      updated_at = excluded.updated_at
  `).run(nextDnd ? 1 : 0, nextInterval, nextNotifyOnFeed ? 1 : 0, now);

  return getOwnerPreferences(db);
}

export function upsertPushSubscription(
  db,
  { role = 'admin', adminId = null, userId = null, endpoint, p256dh, auth, deviceLabel = '', now = Date.now() }
) {
  const safeRole = role === 'viewer' ? 'viewer' : 'admin';
  const cleanEndpoint = String(endpoint ?? '').trim();
  const cleanP256dh = String(p256dh ?? '').trim();
  const cleanAuth = String(auth ?? '').trim();
  const cleanLabel = String(deviceLabel ?? '').trim().slice(0, 60);

  if (!cleanEndpoint || !/^https?:\/\//i.test(cleanEndpoint)) {
    const err = new Error('無效的推播 endpoint');
    err.status = 400;
    err.code = 'INVALID_ENDPOINT';
    throw err;
  }
  if (!cleanP256dh || !cleanAuth) {
    const err = new Error('缺少推播金鑰欄位');
    err.status = 400;
    err.code = 'INVALID_SUBSCRIPTION';
    throw err;
  }

  db.prepare(`
    INSERT INTO push_subscriptions (role, admin_id, user_id, endpoint, p256dh, auth, device_label, created_at, last_used_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (endpoint) DO UPDATE SET
      role = excluded.role,
      admin_id = excluded.admin_id,
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      device_label = excluded.device_label,
      last_used_at = excluded.last_used_at
  `).run(safeRole, adminId, userId, cleanEndpoint, cleanP256dh, cleanAuth, cleanLabel, now, now);
}

export function deletePushSubscription(db, endpoint) {
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(String(endpoint ?? '').trim());
}

export function listPushSubscriptions(db, role = 'admin') {
  const safeRole = role === 'viewer' ? 'viewer' : 'admin';
  return db
    .prepare(`
      SELECT id, role, admin_id AS adminId, user_id AS userId, endpoint, p256dh, auth, device_label AS deviceLabel, created_at AS createdAt
      FROM push_subscriptions
      WHERE role = ?
      ORDER BY id ASC
    `)
    .all(safeRole);
}

export function countPushSubscriptions(db, role = 'admin') {
  const safeRole = role === 'viewer' ? 'viewer' : 'admin';
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM push_subscriptions WHERE role = ?')
    .get(safeRole);
  return Number(row?.count || 0);
}

export function getMealReminderLog(db, { dayKey, mealId }) {
  return db
    .prepare(`
      SELECT last_notified_at AS lastNotifiedAt, notify_count AS notifyCount
      FROM meal_reminder_logs
      WHERE day_key = ? AND meal_id = ?
    `)
    .get(dayKey, mealId);
}

export function recordMealReminderSent(db, { dayKey, mealId, now = Date.now() }) {
  db.prepare(`
    INSERT INTO meal_reminder_logs (day_key, meal_id, last_notified_at, notify_count)
    VALUES (?, ?, ?, 1)
    ON CONFLICT (day_key, meal_id) DO UPDATE SET
      last_notified_at = excluded.last_notified_at,
      notify_count = notify_count + 1
  `).run(dayKey, mealId, now);
}

export function countMealFeedActivity(db, { dayKey, mealId }) {
  const row = db
    .prepare(`
      SELECT COUNT(*) AS feedCount, COUNT(DISTINCT user_id) AS userCount
      FROM feed_events
      WHERE day_key = ? AND meal_id = ?
    `)
    .get(dayKey, mealId);
  return {
    feedCount: Number(row?.feedCount || 0),
    userCount: Number(row?.userCount || 0),
  };
}
