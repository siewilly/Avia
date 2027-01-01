const MAX_BROADCAST_LENGTH = 120;

export function createBroadcast(db, { adminId, adminNickname, message, now = Date.now() }) {
  const cleanMessage = String(message ?? '').trim().slice(0, MAX_BROADCAST_LENGTH);
  if (!cleanMessage) {
    const err = new Error('請輸入要廣播給飼養員的內容');
    err.status = 400;
    err.code = 'EMPTY_MESSAGE';
    throw err;
  }

  const nickname = String(adminNickname ?? '').trim() || 'Avia';
  const result = db
    .prepare(`
      INSERT INTO admin_broadcasts (admin_id, admin_nickname, message, created_at)
      VALUES (?, ?, ?, ?)
    `)
    .run(adminId, nickname, cleanMessage, now);

  return {
    id: Number(result.lastInsertRowid),
    adminNickname: nickname,
    message: cleanMessage,
    createdAt: now,
  };
}

export function getLatestBroadcast(db) {
  const row = db
    .prepare(`
      SELECT id, admin_nickname AS adminNickname, message, created_at AS createdAt
      FROM admin_broadcasts
      ORDER BY id DESC
      LIMIT 1
    `)
    .get();
  return row || null;
}
