'use strict';
const { createApp } = require('./app');
const { databaseConfig, checkDatabase, closePool } = require('./config/db');
const { jwtConfig } = require('./config/jwt');

async function start() {
  databaseConfig();
  jwtConfig();
  await checkDatabase();
  const port = Number(process.env.PORT || 8080);
  const server = createApp().listen(port, 'localhost', () => {
    console.log(`Backend: http://localhost:${port}`);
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
  console.error('Không khởi động được backend; kiểm tra DB đích, JWT_SECRET và cổng.');
  await closePool(); process.exitCode = 1;
});
module.exports = { start };
