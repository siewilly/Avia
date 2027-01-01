import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { countAdmins } from './repositories/admin.repo.js';

loadEnv();

const { server, db, config, close } = createApp();

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`連接埠 ${config.PORT} 已被佔用，請關閉占用程式或改用：PORT=5050 npm start`);
    process.exit(1);
  }
  console.error('伺服器啟動失敗：', err);
  process.exit(1);
});

server.listen(config.PORT, config.HOST, () => {
  console.log('Avia Feeding Center (Node.js + SQLite + SSE) is running:');
  console.log(`  - 資料庫檔案:                   ${config.DB_PATH}`);
  console.log(`  - 觀眾互動首頁 + 管理員控制台: http://localhost:${config.PORT}/`);
  console.log(`  - OBS 透明桌寵來源:           http://localhost:${config.PORT}/obs/`);
  console.log(`  - 首頁嵌入模式預覽:           http://localhost:${config.PORT}/obs/?embed=home`);

  if (countAdmins(db) === 0) {
    console.log('');
    console.log('  [提示] 尚未建立管理員帳號，請執行：');
    console.log('    npm run create-admin -- <email> <password>');
  }
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  await close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
