import { resolveLevelInfo } from './affection.repo.js';
import { findUserById, findUserByUsername } from './user.repo.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_BAN_REASON_LENGTH = 60;

export const MAX_BAN_STRIKES = 3;
export const PERMANENT_BAN_MESSAGE = '因為你多次違反規定，所以我們決定封禁你';

function createHttpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export function banUserWithPenalty(
  db,
  { userId, username, days, reason = '', adminId = null, penaltyPoints = 100, now = Date.now() }
) {
  const target = userId ? findUserById(db, userId) : findUserByUsername(db, username);
  if (!target) {
    throw createHttpError(404, 'USER_NOT_FOUND', '找不到此使用者帳號');
  }
  if (target.isAdmin) {
    throw createHttpError(400, 'CANNOT_BAN_ADMIN', '無法封禁管理員帳號');
  }
  if (target.isPermanentlyBanned) {
    throw createHttpError(400, 'ALREADY_PERMANENTLY_BANNED', '此帳號已經是永久封禁狀態');
  }

  const nextBanCount = Number(target.banCount || 0) + 1;
  const isPermanentlyBanned = nextBanCount >= MAX_BAN_STRIKES;
  let banDays = null;
  let bannedUntil = 0;

  if (!isPermanentlyBanned) {
    banDays = Number(days);
    if (!Number.isInteger(banDays) || banDays < 1 || banDays > 3) {
      throw createHttpError(400, 'INVALID_BAN_DAYS', '封禁天數只能選擇 1 至 3 天');
    }
    bannedUntil = now + banDays * MS_PER_DAY;
  }

  const cleanReason = String(reason ?? '').trim().slice(0, MAX_BAN_REASON_LENGTH) || '不當提醒或留言';
  const penalty = Math.max(0, Math.floor(Number(penaltyPoints) || 100));

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      UPDATE users
      SET banned_until = ?, ban_reason = ?, banned_by = ?, banned_at = ?,
          ban_count = ?, is_permanently_banned = ?
      WHERE id = ?
    `).run(bannedUntil, cleanReason, adminId, now, nextBanCount, isPermanentlyBanned ? 1 : 0, target.id);

    const affRow = db
      .prepare('SELECT total_points AS totalPoints FROM user_affection WHERE user_id = ?')
      .get(target.id);
    const prevTotal = affRow ? Number(affRow.totalPoints || 0) : 0;
    const newTotal = prevTotal - penalty;
    const levelInfo = resolveLevelInfo(newTotal);

    db.prepare(`
      INSERT INTO user_affection (
        user_id, total_points, level, streak_days, last_feed_day,
        daily_day_key, daily_points, daily_pet_points, updated_at
      )
      VALUES (?, ?, ?, 0, NULL, NULL, 0, 0, ?)
      ON CONFLICT (user_id) DO UPDATE SET
        total_points = excluded.total_points,
        level = excluded.level,
        updated_at = excluded.updated_at
    `).run(target.id, newTotal, levelInfo.level, now);

    if (isPermanentlyBanned) {
      db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(target.id);
    }

    db.exec('COMMIT');

    return {
      id: target.id,
      username: target.username,
      nickname: target.nickname,
      days: banDays,
      bannedUntil,
      banReason: cleanReason,
      banCount: nextBanCount,
      isPermanentlyBanned,
      deductedPoints: penalty,
      previousPoints: prevTotal,
      totalPoints: newTotal,
      level: levelInfo.level,
      icon: levelInfo.icon,
      title: levelInfo.title,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error
    }
    throw err;
  }
}

export function unbanUser(db, { userId, username }) {
  const target = userId ? findUserById(db, userId) : findUserByUsername(db, username);
  if (!target) {
    throw createHttpError(404, 'USER_NOT_FOUND', '找不到此使用者帳號');
  }
  const resetStrikes = Boolean(
    target.isPermanentlyBanned || Number(target.banCount || 0) >= MAX_BAN_STRIKES
  );
  const nextBanCount = resetStrikes ? 0 : Number(target.banCount || 0);
  db.prepare(`
    UPDATE users
    SET banned_until = 0, ban_reason = '', banned_by = NULL, banned_at = NULL,
        is_permanently_banned = 0, ban_count = ?
    WHERE id = ?
  `).run(nextBanCount, target.id);
  return {
    id: target.id,
    username: target.username,
    nickname: target.nickname,
    bannedUntil: 0,
    banReason: '',
    banCount: nextBanCount,
    isPermanentlyBanned: false,
    isBanned: false,
  };
}

export function listBannedUsers(db, now = Date.now()) {
  const rows = db
    .prepare(`
      SELECT
        u.id,
        u.username,
        u.nickname,
        COALESCE(u.ban_count, 0) AS banCount,
        COALESCE(u.is_permanently_banned, 0) AS isPermanentlyBanned,
        COALESCE(u.banned_until, 0) AS bannedUntil,
        u.banned_at AS bannedAt,
        COALESCE(u.ban_reason, '') AS banReason,
        COALESCE(ua.total_points, 0) AS totalPoints
      FROM users u
      LEFT JOIN user_affection ua ON ua.user_id = u.id
      WHERE u.is_permanently_banned = 1 OR u.banned_until > ?
      ORDER BY u.is_permanently_banned DESC, COALESCE(u.banned_at, 0) DESC, u.id DESC
    `)
    .all(now);

  return rows.map((row) => {
    const totalPoints = Number(row.totalPoints || 0);
    const levelInfo = resolveLevelInfo(totalPoints);
    return {
      id: row.id,
      username: row.username,
      nickname: row.nickname,
      banCount: Number(row.banCount || 0),
      isPermanentlyBanned: Boolean(row.isPermanentlyBanned),
      isBanned: true,
      bannedUntil: Number(row.bannedUntil || 0),
      bannedAt: row.bannedAt || null,
      banReason: row.banReason || '',
      totalPoints,
      level: levelInfo.level,
      icon: levelInfo.icon,
      title: levelInfo.title,
    };
  });
}
