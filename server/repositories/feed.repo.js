import {
  ALLOWED_FOOD_IDS,
  DEFAULT_NICKNAME,
  FEED_COOLDOWN_MS,
  MAX_FEEDS_PER_MEAL,
  MAX_MESSAGE_LENGTH,
  MAX_NICKNAME_LENGTH,
  RECENT_FEED_LIMIT,
} from '../config/domain.config.js';
import { getActiveMeal, getTaipeiDayKey } from '../utils/time.js';
import { applyFeedAffectionInTx, resolveLevelInfo } from './affection.repo.js';

function createHttpError(status, code, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function readUsage(db, scopeType, scopeKey, dayKey, mealId) {
  const row = db
    .prepare(`
      SELECT feed_count AS feedCount, last_fed_at AS lastFedAt
      FROM feed_usage
      WHERE scope_type = ? AND scope_key = ? AND day_key = ? AND meal_id = ?
    `)
    .get(scopeType, scopeKey, dayKey, mealId);
  return row || { feedCount: 0, lastFedAt: 0 };
}

function upsertUsage(db, scopeType, scopeKey, dayKey, mealId, now) {
  db.prepare(`
    INSERT INTO feed_usage (scope_type, scope_key, day_key, meal_id, feed_count, last_fed_at)
    VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT (scope_type, scope_key, day_key, meal_id) DO UPDATE SET
      feed_count = feed_count + 1,
      last_fed_at = excluded.last_fed_at
  `).run(scopeType, scopeKey, dayKey, mealId, now);
}

export function getQuotaStatus(
  db,
  {
    userId,
    ipHash,
    now = Date.now(),
    maxPerMeal = MAX_FEEDS_PER_MEAL,
    maxPerMealByIp = 6,
    cooldownMs = FEED_COOLDOWN_MS,
    allowAnytime = false,
  }
) {
  const dayKey = getTaipeiDayKey(now);
  const meal =
    getActiveMeal(now) ||
    (allowAnytime
      ? { id: 'dinner', start: 0, end: 24, label: '預覽測試', rangeLabel: '預覽全天開放' }
      : null);

  if (!meal) {
    return {
      serverNow: now,
      dayKey,
      meal: null,
      maxPerMeal,
      used: 0,
      remaining: 0,
      cooldownMs,
      nextFeedAt: null,
      canFeed: false,
      reason: 'outside_meal_hours',
    };
  }

  if (allowAnytime) {
    return {
      serverNow: now,
      dayKey,
      meal: {
        id: meal.id,
        label: meal.label,
        rangeLabel: meal.rangeLabel,
        start: meal.start,
        end: meal.end,
      },
      maxPerMeal: null,
      used: 0,
      remaining: null,
      unlimited: true,
      cooldownMs: 0,
      nextFeedAt: null,
      canFeed: true,
      reason: null,
    };
  }

  const userUsage = readUsage(db, 'user', String(userId), dayKey, meal.id);
  const ipUsage = readUsage(db, 'ip', ipHash, dayKey, meal.id);

  const userRemaining = Math.max(0, maxPerMeal - userUsage.feedCount);
  const ipRemaining = Math.max(0, maxPerMealByIp - ipUsage.feedCount);
  const remaining = Math.min(userRemaining, ipRemaining);
  const used = Math.max(0, maxPerMeal - remaining);

  // Cooldown is tracked per user account so another person on the same Wi-Fi
  // does not block your own 3-minute countdown; the IP cap stops mass alts.
  const nextFeedAt = userUsage.lastFedAt > 0 && remaining > 0 ? userUsage.lastFedAt + cooldownMs : null;
  const inCooldown = Boolean(nextFeedAt && now < nextFeedAt);

  let reason = null;
  if (remaining <= 0) reason = 'quota_exhausted';
  else if (inCooldown) reason = 'cooldown';

  return {
    serverNow: now,
    dayKey,
    meal: {
      id: meal.id,
      label: meal.label,
      rangeLabel: meal.rangeLabel,
      start: meal.start,
      end: meal.end,
    },
    maxPerMeal,
    used,
    remaining,
    unlimited: false,
    cooldownMs,
    nextFeedAt,
    canFeed: remaining > 0 && !inCooldown,
    reason,
  };
}

export function recordFeedWithQuota(
  db,
  {
    userId,
    ipHash,
    food,
    nickname,
    message,
    now = Date.now(),
    maxPerMeal = MAX_FEEDS_PER_MEAL,
    maxPerMealByIp = 6,
    cooldownMs = FEED_COOLDOWN_MS,
    allowAnytime = false,
  }
) {
  const cleanFood = String(food ?? '').trim();
  if (!ALLOWED_FOOD_IDS.has(cleanFood)) {
    throw createHttpError(400, 'INVALID_FOOD', '請選擇有效的食物選項');
  }

  const cleanNickname = String(nickname ?? '').trim().slice(0, MAX_NICKNAME_LENGTH) || DEFAULT_NICKNAME;
  const rawMessage = String(message ?? '').trim();
  if (Array.from(rawMessage).length > MAX_MESSAGE_LENGTH) {
    throw createHttpError(400, 'MESSAGE_TOO_LONG', `留言最多只能輸入 ${MAX_MESSAGE_LENGTH} 個字`);
  }
  const cleanMessage = rawMessage;

  db.exec('BEGIN IMMEDIATE');
  try {
    const quota = getQuotaStatus(db, {
      userId,
      ipHash,
      now,
      maxPerMeal,
      maxPerMealByIp,
      cooldownMs,
      allowAnytime,
    });

    if (!quota.meal) {
      throw createHttpError(400, 'OUTSIDE_MEAL_HOURS', '目前不在餵食時段', { quota });
    }
    if (quota.reason === 'quota_exhausted') {
      throw createHttpError(429, 'QUOTA_EXHAUSTED', '本餐餵食次數已達上限囉！', { quota });
    }
    if (quota.reason === 'cooldown') {
      throw createHttpError(429, 'COOLDOWN', '餵食冷卻中，請等冷卻倒數結束再餵 Avia。', { quota });
    }

    if (!allowAnytime) {
      upsertUsage(db, 'user', String(userId), quota.dayKey, quota.meal.id, now);
      upsertUsage(db, 'ip', ipHash, quota.dayKey, quota.meal.id, now);
    }

    const insertResult = db
      .prepare(`
        INSERT INTO feed_events (user_id, ip_hash, food, nickname, message, day_key, meal_id, meal_label, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        userId,
        ipHash,
        cleanFood,
        cleanNickname,
        cleanMessage,
        quota.dayKey,
        quota.meal.id,
        quota.meal.label,
        now
      );

    const affection = applyFeedAffectionInTx(db, {
      userId,
      dayKey: quota.dayKey,
      food: cleanFood,
      hasMessage: cleanMessage.length > 0,
      now,
    });

    const updatedQuota = getQuotaStatus(db, {
      userId,
      ipHash,
      now,
      maxPerMeal,
      maxPerMealByIp,
      cooldownMs,
      allowAnytime,
    });

    db.exec('COMMIT');

    return {
      event: {
        id: Number(insertResult.lastInsertRowid),
        food: cleanFood,
        nickname: cleanNickname,
        message: cleanMessage,
        meal: quota.meal.id,
        mealLabel: quota.meal.label,
        level: affection.status.level,
        levelIcon: affection.status.icon,
        levelTitle: affection.status.title,
        createdAt: now,
      },
      feedQuota: updatedQuota,
      affection,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already ended
    }
    throw err;
  }
}

export function getRecentFeeds(db, limit = RECENT_FEED_LIMIT) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || RECENT_FEED_LIMIT, 100));
  const rows = db
    .prepare(`
      SELECT
        fe.id,
        fe.food,
        fe.nickname,
        fe.message,
        fe.meal_id AS meal,
        fe.meal_label AS mealLabel,
        fe.created_at AS createdAt,
        COALESCE(ua.total_points, 0) AS totalPoints
      FROM feed_events fe
      LEFT JOIN user_affection ua ON ua.user_id = fe.user_id
      ORDER BY fe.created_at DESC, fe.id DESC
      LIMIT ?
    `)
    .all(safeLimit);

  return rows.map((row) => {
    const levelInfo = resolveLevelInfo(row.totalPoints);
    return {
      id: row.id,
      food: row.food,
      nickname: row.nickname,
      message: row.message,
      meal: row.meal,
      mealLabel: row.mealLabel,
      level: levelInfo.level,
      levelIcon: levelInfo.icon,
      levelTitle: levelInfo.title,
      createdAt: row.createdAt,
    };
  });
}

export function getAdminFeedHistory(
  db,
  { limit = 50, offset = 0, query = '', onlyWithMessage = false } = {}
) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 200));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const cleanQuery = String(query ?? '').trim();

  const conditions = [];
  const params = [];

  if (onlyWithMessage) {
    conditions.push('LENGTH(TRIM(fe.message)) > 0');
  }
  if (cleanQuery) {
    const pattern = `%${cleanQuery}%`;
    conditions.push(
      '(fe.nickname LIKE ? OR u.username LIKE ? OR fe.food LIKE ? OR fe.message LIKE ?)'
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const totalRow = db
    .prepare(`
      SELECT COUNT(*) AS total
      FROM feed_events fe
      JOIN users u ON u.id = fe.user_id
      ${whereSql}
    `)
    .get(...params);

  const rows = db
    .prepare(`
      SELECT
        fe.id,
        fe.user_id AS userId,
        u.username,
        u.is_admin AS isAdmin,
        COALESCE(u.banned_until, 0) AS bannedUntil,
        COALESCE(u.ban_reason, '') AS banReason,
        COALESCE(u.ban_count, 0) AS banCount,
        COALESCE(u.is_permanently_banned, 0) AS isPermanentlyBanned,
        fe.nickname,
        fe.food,
        fe.message,
        fe.day_key AS dayKey,
        fe.meal_id AS meal,
        fe.meal_label AS mealLabel,
        fe.created_at AS createdAt,
        COALESCE(ua.total_points, 0) AS totalPoints
      FROM feed_events fe
      JOIN users u ON u.id = fe.user_id
      LEFT JOIN user_affection ua ON ua.user_id = fe.user_id
      ${whereSql}
      ORDER BY fe.created_at DESC, fe.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, safeLimit, safeOffset);

  const entries = rows.map((row) => {
    const levelInfo = resolveLevelInfo(row.totalPoints);
    return {
      id: row.id,
      userId: row.userId,
      username: row.username,
      isAdmin: Boolean(row.isAdmin),
      bannedUntil: Number(row.bannedUntil || 0),
      banReason: row.banReason || '',
      banCount: Number(row.banCount || 0),
      isPermanentlyBanned: Boolean(row.isPermanentlyBanned),
      nickname: row.nickname,
      food: row.food,
      message: row.message,
      dayKey: row.dayKey,
      meal: row.meal,
      mealLabel: row.mealLabel,
      level: levelInfo.level,
      levelIcon: levelInfo.icon,
      levelTitle: levelInfo.title,
      createdAt: row.createdAt,
    };
  });

  return {
    total: Number(totalRow?.total || 0),
    limit: safeLimit,
    offset: safeOffset,
    entries,
  };
}
