function createTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      nickname TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_ip_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
      banned_until INTEGER NOT NULL DEFAULT 0,
      ban_reason TEXT NOT NULL DEFAULT '',
      banned_by INTEGER,
      banned_at INTEGER,
      ban_count INTEGER NOT NULL DEFAULT 0,
      is_permanently_banned INTEGER NOT NULL DEFAULT 0 CHECK (is_permanently_banned IN (0, 1)),
      created_at INTEGER NOT NULL,
      last_login_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_created_ip_time
      ON users (created_ip_hash, created_at DESC);

    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at
      ON user_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS login_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ip_hash TEXT NOT NULL,
      username TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_login_attempts_lookup
      ON login_attempts (ip_hash, username, created_at DESC);

    CREATE TABLE IF NOT EXISTS feed_usage (
      scope_type TEXT NOT NULL CHECK (scope_type IN ('user', 'ip')),
      scope_key TEXT NOT NULL,
      day_key TEXT NOT NULL,
      meal_id TEXT NOT NULL CHECK (meal_id IN ('breakfast', 'lunch', 'dinner')),
      feed_count INTEGER NOT NULL CHECK (feed_count >= 0),
      last_fed_at INTEGER NOT NULL,
      PRIMARY KEY (scope_type, scope_key, day_key, meal_id)
    );

    CREATE TABLE IF NOT EXISTS pet_usage (
      scope_type TEXT NOT NULL CHECK (scope_type IN ('user', 'ip')),
      scope_key TEXT NOT NULL,
      day_key TEXT NOT NULL,
      pet_count INTEGER NOT NULL CHECK (pet_count >= 0),
      last_pet_at INTEGER NOT NULL,
      PRIMARY KEY (scope_type, scope_key, day_key)
    );

    CREATE TABLE IF NOT EXISTS feed_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      ip_hash TEXT NOT NULL,
      food TEXT NOT NULL,
      nickname TEXT NOT NULL,
      message TEXT NOT NULL,
      day_key TEXT NOT NULL,
      meal_id TEXT NOT NULL CHECK (meal_id IN ('breakfast', 'lunch', 'dinner')),
      meal_label TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id)
    );

    CREATE INDEX IF NOT EXISTS idx_feed_events_created_at
      ON feed_events (created_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS pet_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      ip_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id)
    );

    CREATE INDEX IF NOT EXISTS idx_pet_events_user_time
      ON pet_events (user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS meal_confirmations (
      day_key TEXT NOT NULL,
      meal_id TEXT NOT NULL CHECK (meal_id IN ('breakfast', 'lunch', 'dinner')),
      confirmed INTEGER NOT NULL CHECK (confirmed = 1),
      confirmed_by INTEGER,
      confirmed_at INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (day_key, meal_id)
    );

    CREATE TABLE IF NOT EXISTS user_affection (
      user_id INTEGER PRIMARY KEY,
      total_points INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
      streak_days INTEGER NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
      last_feed_day TEXT,
      daily_day_key TEXT,
      daily_points INTEGER NOT NULL DEFAULT 0 CHECK (daily_points >= 0),
      daily_pet_points INTEGER NOT NULL DEFAULT 0 CHECK (daily_pet_points >= 0),
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_user_affection_leaderboard
      ON user_affection (total_points DESC, updated_at ASC);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'viewer')),
      admin_id INTEGER,
      user_id INTEGER,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      device_label TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      last_used_at INTEGER NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_broadcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER NOT NULL,
      admin_nickname TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_admin_broadcasts_created_at
      ON admin_broadcasts (created_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS owner_preferences (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      dnd_enabled INTEGER NOT NULL DEFAULT 0 CHECK (dnd_enabled IN (0, 1)),
      reminder_interval_ms INTEGER NOT NULL DEFAULT 900000,
      notify_on_feed INTEGER NOT NULL DEFAULT 1 CHECK (notify_on_feed IN (0, 1)),
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meal_reminder_logs (
      day_key TEXT NOT NULL,
      meal_id TEXT NOT NULL CHECK (meal_id IN ('breakfast', 'lunch', 'dinner')),
      last_notified_at INTEGER NOT NULL,
      notify_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day_key, meal_id)
    );
  `);
}

function runMigrations(db) {
  // Users role & moderation columns
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  if (!userColumns.some((col) => col.name === 'is_admin')) {
    db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
  }
  if (!userColumns.some((col) => col.name === 'banned_until')) {
    db.exec('ALTER TABLE users ADD COLUMN banned_until INTEGER NOT NULL DEFAULT 0');
  }
  if (!userColumns.some((col) => col.name === 'ban_reason')) {
    db.exec("ALTER TABLE users ADD COLUMN ban_reason TEXT NOT NULL DEFAULT ''");
  }
  if (!userColumns.some((col) => col.name === 'banned_by')) {
    db.exec('ALTER TABLE users ADD COLUMN banned_by INTEGER');
  }
  if (!userColumns.some((col) => col.name === 'banned_at')) {
    db.exec('ALTER TABLE users ADD COLUMN banned_at INTEGER');
  }
  if (!userColumns.some((col) => col.name === 'ban_count')) {
    db.exec('ALTER TABLE users ADD COLUMN ban_count INTEGER NOT NULL DEFAULT 0');
    db.exec('UPDATE users SET ban_count = 1 WHERE banned_until > 0 AND ban_count = 0');
  }
  if (!userColumns.some((col) => col.name === 'is_permanently_banned')) {
    db.exec('ALTER TABLE users ADD COLUMN is_permanently_banned INTEGER NOT NULL DEFAULT 0');
  }

  // Remove legacy CHECK (total_points >= 0) so ban penalties can make affection negative
  const affTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'user_affection'")
    .get();
  if (affTable?.sql && /total_points\s*>=\s*0/i.test(affTable.sql)) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        ALTER TABLE user_affection RENAME TO user_affection_old;
        CREATE TABLE user_affection (
          user_id INTEGER PRIMARY KEY,
          total_points INTEGER NOT NULL DEFAULT 0,
          level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
          streak_days INTEGER NOT NULL DEFAULT 0 CHECK (streak_days >= 0),
          last_feed_day TEXT,
          daily_day_key TEXT,
          daily_points INTEGER NOT NULL DEFAULT 0 CHECK (daily_points >= 0),
          daily_pet_points INTEGER NOT NULL DEFAULT 0 CHECK (daily_pet_points >= 0),
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        );
        INSERT INTO user_affection (
          user_id, total_points, level, streak_days, last_feed_day,
          daily_day_key, daily_points, daily_pet_points, updated_at
        )
        SELECT
          user_id, total_points, level, streak_days, last_feed_day,
          daily_day_key, daily_points, daily_pet_points, updated_at
        FROM user_affection_old;
        DROP TABLE user_affection_old;
        CREATE INDEX IF NOT EXISTS idx_user_affection_leaderboard
          ON user_affection (total_points DESC, updated_at ASC);
      `);
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Meal confirmations note column
  const columns = db.prepare('PRAGMA table_info(meal_confirmations)').all();
  if (!columns.some((col) => col.name === 'note')) {
    db.exec("ALTER TABLE meal_confirmations ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  }

  // Owner preferences notify_on_feed column
  const prefCols = db.prepare('PRAGMA table_info(owner_preferences)').all();
  if (!prefCols.some((col) => col.name === 'notify_on_feed')) {
    db.exec('ALTER TABLE owner_preferences ADD COLUMN notify_on_feed INTEGER NOT NULL DEFAULT 1');
  }

  // Upgrade legacy push_subscriptions referencing removed admins table or lacking role column
  const pushCols = db.prepare('PRAGMA table_info(push_subscriptions)').all();
  const pushFks = db.prepare('PRAGMA foreign_key_list(push_subscriptions)').all();
  const needsRoleMigration = !pushCols.some((col) => col.name === 'role');
  const needsFkMigration = pushFks.some((fk) => fk.table === 'admins');

  if (needsRoleMigration || needsFkMigration) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec(`
        ALTER TABLE push_subscriptions RENAME TO push_subscriptions_old;
        CREATE TABLE push_subscriptions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'viewer')),
          admin_id INTEGER,
          user_id INTEGER,
          endpoint TEXT NOT NULL UNIQUE,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          device_label TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          last_used_at INTEGER NOT NULL,
          FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        );
        INSERT INTO push_subscriptions (
          role, admin_id, user_id, endpoint, p256dh, auth, device_label, created_at, last_used_at
        )
        SELECT
          'admin', admin_id, admin_id, endpoint, p256dh, auth, device_label, created_at, last_used_at
        FROM push_subscriptions_old;
        DROP TABLE push_subscriptions_old;
      `);
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}

export function initSchema(db) {
  createTables(db);
  runMigrations(db);
}
