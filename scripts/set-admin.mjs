import { createAppConfig } from '../server/config/app.config.js';
import { loadEnv } from '../server/config/env.js';
import { createDatabase } from '../server/db/connection.js';
import { initSchema } from '../server/db/schema.js';
import { listAdminUsers, setUserAdminRole } from '../server/repositories/user.repo.js';

loadEnv();

const [, , action, username] = process.argv;

if (!['grant', 'revoke', 'list'].includes(action)) {
  console.error('用法：');
  console.error('  npm run grant-admin -- <已註冊帳號>');
  console.error('  npm run revoke-admin -- <已註冊帳號>');
  console.error('  npm run list-admins');
  process.exit(1);
}

if ((action === 'grant' || action === 'revoke') && !username) {
  console.error(`用法：npm run ${action}-admin -- <已註冊帳號>`);
  process.exit(1);
}

const config = createAppConfig();
const db = createDatabase(config.DB_PATH);
try {
  initSchema(db);
  if (action === 'list') {
    const admins = listAdminUsers(db);
    if (!admins.length) {
      console.log('目前沒有任何管理員帳號');
    } else {
      console.log(`目前管理員帳號（共 ${admins.length} 位）：`);
      for (const a of admins) {
        console.log(`  - @${a.username}（${a.nickname}） [id=${a.id}]`);
      }
    }
  } else if (action === 'grant') {
    const user = setUserAdminRole(db, { username, isAdmin: true });
    console.log(`已授予管理員權限：@${user.username}（${user.nickname}）`);
  } else {
    const user = setUserAdminRole(db, { username, isAdmin: false });
    console.log(`已移除管理員權限：@${user.username}（${user.nickname}）`);
  }
} catch (err) {
  console.error('操作失敗：', err.message);
  process.exitCode = 1;
} finally {
  db.close();
}
