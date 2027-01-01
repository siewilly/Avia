export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      nickname TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_ip_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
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
      PRIMARY KEY (day_key, meal_id)
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at
      ON admin_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS user_affection (
      user_id INTEGER PRIMARY KEY,
      total_points INTEGER NOT NULL DEFAULT 0 CHECK (total_points >= 0),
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

  // Safe migration for existing databases missing users.is_admin
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  if (!userColumns.some((col) => col.name === 'is_admin')) {
    db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
  }

  // Safe migration for existing databases missing meal_confirmations.note
  const columns = db.prepare('PRAGMA table_info(meal_confirmations)').all();
  if (!columns.some((col) => col.name === 'note')) {
    db.exec("ALTER TABLE meal_confirmations ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  }

  // Safe migration for existing databases missing owner_preferences.notify_on_feed
  const prefCols = db.prepare('PRAGMA table_info(owner_preferences)').all();
  if (!prefCols.some((col) => col.name === 'notify_on_feed')) {
    db.exec('ALTER TABLE owner_preferences ADD COLUMN notify_on_feed INTEGER NOT NULL DEFAULT 1');
  }

  // Safe migration if push_subscriptions still references legacy admins table or lacks role column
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
