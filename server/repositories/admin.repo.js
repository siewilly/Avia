import { hashPassword, randomToken, sha256 } from '../security/crypto.js';

export function countAdmins(db) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM admins').get();
  return Number(row?.count || 0);
}

export function findAdminByEmail(db, email) {
  return db
    .prepare(`
      SELECT id, email, password_hash AS passwordHash, created_at AS createdAt
      FROM admins
      WHERE email = ?
    `)
    .get(String(email ?? '').trim().toLowerCase());
}

export function upsertAdmin(db, { email, password, now = Date.now() }) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('請輸入有效的管理員 Email');
  }
  if (typeof password !== 'string' || password.length < 6) {
    throw new Error('管理員密碼長度至少需要 6 個字元');
  }

  const passwordHash = hashPassword(password);
  db.prepare(`
    INSERT INTO admins (email, password_hash, created_at, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT (email) DO UPDATE SET
      password_hash = excluded.password_hash,
      updated_at = excluded.updated_at
  `).run(normalizedEmail, passwordHash, now, now);

  return findAdminByEmail(db, normalizedEmail);
}

export function pruneExpiredSessions(db, now = Date.now()) {
  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(now);
}

export function createAdminSession(db, { adminId, ttlMs, now = Date.now() }) {
  pruneExpiredSessions(db, now);
  const rawToken = randomToken(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = now + ttlMs;

  db.prepare(`
    INSERT INTO admin_sessions (token_hash, admin_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, adminId, expiresAt, now);

  return { rawToken, expiresAt };
}

export function findSessionAdmin(db, rawToken, now = Date.now()) {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = sha256(rawToken);
  const row = db
    .prepare(`
      SELECT a.id, a.email, s.expires_at AS expiresAt
      FROM admin_sessions s
      JOIN admins a ON a.id = s.admin_id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash);

  if (!row) return null;
  if (row.expiresAt <= now) {
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return { id: row.id, email: row.email, expiresAt: row.expiresAt };
}

export function deleteAdminSession(db, rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return;
  db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(sha256(rawToken));
}
