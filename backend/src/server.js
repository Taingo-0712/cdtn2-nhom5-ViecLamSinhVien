'use strict';
const { createApp } = require('./app');
const { databaseConfig, checkDatabase, closePool, getPool } = require('./config/db');
const { demoModerationConfig } = require('./config/demoModeration');
const { jwtConfig } = require('./config/jwt');
const { startJobLifecycleWorker } = require('./workers/jobLifecycleWorker');

async function start() {
  databaseConfig();
  jwtConfig();
  await checkDatabase();
  const demoAutoApproveAdminId = demoModerationConfig();
  if (demoAutoApproveAdminId) {
    const {rows:[moderator]} = await getPool().query('SELECT role,account_status FROM users WHERE user_id=$1',[demoAutoApproveAdminId]);
    if (moderator?.role !== 'ADMIN' || moderator.account_status !== 'ACTIVE') throw new Error('Demo cần Admin đang hoạt động.');
  }
  const worker = startJobLifecycleWorker();
  await worker.ready;
  const port = Number(process.env.PORT || 8080);
  const server = createApp({demoAutoApproveAdminId}).listen(port, '0.0.0.0', () => {
    console.log(`Backend: http://localhost:${port}`);
    if (demoAutoApproveAdminId) console.log('Chế độ demo: tự duyệt tin tạo mới hợp lệ.');
  });
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    server.close(async () => { await worker.stop(); await closePool(); process.exitCode = 0; });
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  server.on('error', async () => { console.error('Không khởi động được HTTP server.'); await worker.stop(); await closePool(); process.exitCode = 1; });
  return server;
}
if (require.main === module) start().catch(async () => {
  console.error('Không khởi động được backend; kiểm tra DB đích, JWT_SECRET, cấu hình DEMO và cổng.');
  await closePool(); process.exitCode = 1;
});
module.exports = { start };
