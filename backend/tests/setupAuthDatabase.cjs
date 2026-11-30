'use strict';
// Run setupJobDatabase.cjs first. This never reads DB_URL or the source database.
if (process.env.NODE_ENV !== 'test') throw Error('D02 setup requires NODE_ENV=test.');
const { Client } = require('pg');
(async () => {
  const client = new Client({ host: '127.0.0.1', port: 55437, user: 'd07c_test_admin', database: 'postgres' });
  await client.connect();
  try {
    const { rows: [env] } = await client.query('SELECT inet_server_port() AS port,current_user AS username');
    if (env.port !== 55437 || env.username !== 'd07c_test_admin') throw Error('Not the isolated cluster.');
    if (!(await client.query("SELECT 1 FROM pg_database WHERE datname='d02_fixture'")).rowCount) await client.query('CREATE DATABASE d02_fixture TEMPLATE student_jobs_nhom5_v4');
    console.log('D02 isolated database ready: 127.0.0.1:55437 / d02_fixture.');
  } finally { await client.end(); }
})().catch(error => { console.error(error.code || error.name); process.exitCode = 1; });
