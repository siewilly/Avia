import { createAppConfig } from '../server/config/app.config.js';
import { loadEnv } from '../server/config/env.js';
import { createDatabase } from '../server/db/connection.js';
import { initSchema } from '../server/db/schema.js';
import { upsertAdmin } from '../server/repositories/admin.repo.js';

loadEnv();

const [, , email, password] = process.argv;

if (!email || !password) {
  console.error('用法：npm run create-admin -- <email> <password>');
  process.exit(1);
}

const config = createAppConfig();
const db = createDatabase(config.DB_PATH);
try {
  initSchema(db);
  const admin = upsertAdmin(db, { email, password });
  console.log(`已建立/更新管理員帳號：${admin.email} (id=${admin.id})`);
} catch (err) {
  console.error('建立管理員失敗：', err.message);
  process.exitCode = 1;
} finally {
  db.close();
}
