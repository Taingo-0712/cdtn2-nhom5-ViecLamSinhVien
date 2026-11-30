'use strict';
const { Pool } = require('pg');
const TARGET_DATABASE = 'student_jobs_nhom5_v4';

function databaseConfig(env = process.env) {
  let url;
  try { url = new URL(env.DB_URL); } catch { throw new Error('DB_URL không hợp lệ.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      decodeURIComponent(url.pathname.slice(1)) !== TARGET_DATABASE || url.search) {
    throw new Error('Backend D00 chỉ được kết nối student_jobs_nhom5_v4.');
  }
  if (env.DB_USERNAME) url.username = env.DB_USERNAME;
  if (env.DB_PASSWORD) url.password = env.DB_PASSWORD;
  return {
    connectionString: url.href,
    connectionTimeoutMillis: 5000,
    options: '-c TimeZone=Asia/Ho_Chi_Minh',
    application_name: 'student-jobs-v4',
  };
}

let pool;
function getPool() { return pool ??= new Pool({ ...databaseConfig(), max: 10 }); }
async function checkDatabase() {
  const { rows: [row] } = await getPool().query('SELECT current_database() AS name');
  if (row.name !== TARGET_DATABASE) throw new Error('Sai database đích.');
}
async function closePool() { if (pool) { const current = pool; pool = undefined; await current.end(); } }
module.exports = { databaseConfig, getPool, checkDatabase, closePool, TARGET_DATABASE };
