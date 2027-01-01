import {
  MAX_NICKNAME_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
} from '../config/domain.config.js';
import { hashPassword, randomToken, sha256 } from '../security/crypto.js';

const USERNAME_PATTERN = new RegExp(`^[a-zA-Z0-9_]{${USERNAME_MIN_LENGTH},${USERNAME_MAX_LENGTH}}$`);
const REGISTER_WINDOW_MS = 60 * 60 * 1000;

function createHttpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export function findUserById(db, userId) {
  const id = Number(userId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const row = db
    .prepare(`
      SELECT id, username, nickname, password_hash AS passwordHash, is_admin AS isAdmin,
             COALESCE(banned_until, 0) AS bannedUntil, COALESCE(ban_reason, '') AS banReason,
             COALESCE(ban_count, 0) AS banCount, COALESCE(is_permanently_banned, 0) AS isPermanentlyBanned,
             created_at AS createdAt
      FROM users
      WHERE id = ?
    `)
    .get(id);
  if (!row) return null;
  return {
    ...row,
    isAdmin: Boolean(row.isAdmin),
    bannedUntil: Number(row.bannedUntil || 0),
    banCount: Number(row.banCount || 0),
    isPermanentlyBanned: Boolean(row.isPermanentlyBanned),
  };
}

export function findUserByUsername(db, username) {
  const row = db
    .prepare(`
      SELECT id, username, nickname, password_hash AS passwordHash, is_admin AS isAdmin,
             COALESCE(banned_until, 0) AS bannedUntil, COALESCE(ban_reason, '') AS banReason,
             COALESCE(ban_count, 0) AS banCount, COALESCE(is_permanently_banned, 0) AS isPermanentlyBanned,
             created_at AS createdAt
      FROM users
      WHERE username = ?
    `)
    .get(String(username ?? '').trim());
  if (!row) return null;
  return {
    ...row,
    isAdmin: Boolean(row.isAdmin),
    bannedUntil: Number(row.bannedUntil || 0),
    banCount: Number(row.banCount || 0),
    isPermanentlyBanned: Boolean(row.isPermanentlyBanned),
  };
}

export function registerUser(
  db,
  { username, nickname, password, ipHash, now = Date.now(), maxRegistersPerHour = 3 }
) {
  const cleanUsername = String(username ?? '').trim();
  if (!USERNAME_PATTERN.test(cleanUsername)) {
    throw createHttpError(
      400,
      'INVALID_USERNAME',
      `帳號須為 ${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} 碼英文字母、數字或底線`
    );
  }

  const rawPassword = String(password ?? '');
  if (rawPassword.length < PASSWORD_MIN_LENGTH || rawPassword.length > PASSWORD_MAX_LENGTH) {
    throw createHttpError(
      400,
      'INVALID_PASSWORD',
      `密碼長度須為 ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} 個字元`
    );
  }

  const cleanNickname = String(nickname ?? '').trim();
  if (!cleanNickname || cleanNickname.length > MAX_NICKNAME_LENGTH) {
    throw createHttpError(
      400,
      'INVALID_NICKNAME',
      `請輸入顯示暱稱（1–${MAX_NICKNAME_LENGTH} 字）`
    );
  }
  const passwordHash = hashPassword(rawPassword);

  db.exec('BEGIN IMMEDIATE');
  try {
    const recentCountRow = db
      .prepare(`
        SELECT COUNT(*) AS count
        FROM users
        WHERE created_ip_hash = ? AND created_at >= ?
      `)
      .get(ipHash, now - REGISTER_WINDOW_MS);

    if (Number(recentCountRow?.count || 0) >= maxRegistersPerHour) {
      throw createHttpError(
        429,
        'REGISTER_RATE_LIMIT',
        `註冊過於頻繁，同一網路每小時最多註冊 ${maxRegistersPerHour} 個帳號`
      );
    }

    const existing = findUserByUsername(db, cleanUsername);
    if (existing) {
      throw createHttpError(409, 'USERNAME_TAKEN', '這個帳號已經被註冊囉');
    }

    const result = db
      .prepare(`
        INSERT INTO users (username, nickname, password_hash, created_ip_hash, created_at, last_login_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(cleanUsername, cleanNickname, passwordHash, ipHash, now, now);

    db.exec('COMMIT');

    return {
      id: Number(result.lastInsertRowid),
      username: cleanUsername,
      nickname: cleanNickname,
      isAdmin: false,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}

export function updateLastLogin(db, { userId, now = Date.now() }) {
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, userId);
}

export function countRecentFailedLogins(db, { ipHash, username, sinceMs }) {
  const row = db
    .prepare(`
      SELECT COUNT(*) AS count
      FROM login_attempts
      WHERE ip_hash = ? AND username = ? AND created_at >= ?
    `)
    .get(ipHash, String(username ?? '').trim().toLowerCase(), sinceMs);
  return Number(row?.count || 0);
}

export function recordFailedLogin(db, { ipHash, username, now = Date.now() }) {
  db.prepare(`
    INSERT INTO login_attempts (ip_hash, username, created_at)
    VALUES (?, ?, ?)
  `).run(ipHash, String(username ?? '').trim().toLowerCase(), now);
}

export function clearFailedLogins(db, { ipHash, username }) {
  db.prepare('DELETE FROM login_attempts WHERE ip_hash = ? AND username = ?').run(
    ipHash,
    String(username ?? '').trim().toLowerCase()
  );
}

export function pruneExpiredUserSessions(db, now = Date.now()) {
  db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').run(now);
}

export function createUserSession(db, { userId, ttlMs, now = Date.now() }) {
  pruneExpiredUserSessions(db, now);
  const rawToken = randomToken(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = now + ttlMs;

  db.prepare(`
    INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, expiresAt, now);

  return { rawToken, expiresAt };
}

export function findSessionUser(db, rawToken, now = Date.now()) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = sha256(rawToken);
  const row = db
    .prepare(`
      SELECT u.id, u.username, u.nickname, u.is_admin AS isAdmin,
             COALESCE(u.banned_until, 0) AS bannedUntil, COALESCE(u.ban_reason, '') AS banReason,
             COALESCE(u.ban_count, 0) AS banCount, COALESCE(u.is_permanently_banned, 0) AS isPermanentlyBanned,
             s.expires_at AS expiresAt
      FROM user_sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash);

  if (!row) return null;
  if (row.expiresAt <= now || Boolean(row.isPermanentlyBanned)) {
    db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const bannedUntil = Number(row.bannedUntil || 0);
  return {
    id: row.id,
    username: row.username,
    nickname: row.nickname,
    isAdmin: Boolean(row.isAdmin),
    bannedUntil,
    banReason: row.banReason || '',
    banCount: Number(row.banCount || 0),
    isPermanentlyBanned: false,
    isBanned: bannedUntil > now,
  };
}

export function deleteUserSession(db, rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return;
  db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(sha256(rawToken));
}

export function setUserAdminRole(db, { username, isAdmin }) {
  const user = findUserByUsername(db, username);
  if (!user) {
    throw new Error(`找不到已註冊帳號：${String(username ?? '').trim()}`);
  }
  const flag = isAdmin ? 1 : 0;
  db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(flag, user.id);
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    isAdmin: Boolean(flag),
  };
}

export function listAdminUsers(db) {
  return db
    .prepare(`
      SELECT id, username, nickname, created_at AS createdAt
      FROM users
      WHERE is_admin = 1
      ORDER BY id ASC
    `)
    .all();
}

export function countAdminUsers(db) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM users WHERE is_admin = 1').get();
  return Number(row?.count || 0);
}
