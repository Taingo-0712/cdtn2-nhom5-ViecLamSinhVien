'use strict';
const { createApp } = require('./app');
const { databaseConfig, checkDatabase, closePool } = require('./config/db');

async function start() {
  databaseConfig();
  await checkDatabase();
  const port = Number(process.env.PORT || 8080);
  const server = createApp().listen(port, 'localhost', () => {
    console.log(`Backend D00: http://localhost:${port}`);
  });
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    server.close(async () => { await closePool(); process.exitCode = 0; });
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  server.on('error', async () => { console.error('Không khởi động được HTTP server.'); await closePool(); process.exitCode = 1; });
  return server;
}
if (require.main === module) start().catch(async () => {
  console.error('Không khởi động được backend; kiểm tra cấu hình DB đích và cổng.');
  await closePool(); process.exitCode = 1;
});
module.exports = { start };
