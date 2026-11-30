'use strict';
if (process.env.NODE_ENV !== 'test') throw Error('D03 requires NODE_ENV=test.');
const { Client } = require('pg');
const { runMigrations } = require('../scripts/migrate');
const config = {host:'127.0.0.1',port:55437,user:'d07c_test_admin'};
(async()=>{
  const admin = new Client({...config,database:'postgres'}); await admin.connect();
  try {
    const {rows:[env]} = await admin.query("SELECT inet_server_port() port,current_user username,current_setting('server_version_num')::int version");
    if (env.port !== 55437 || env.username !== config.user || env.version < 160000 || env.version >= 170000) throw Error('Wrong fixture cluster.');
    const base = new Client({...config,database:'student_jobs_nhom5_v4'}); await base.connect();
    try { await runMigrations(base); } finally { await base.end(); }
    if (!(await admin.query("SELECT 1 FROM pg_database WHERE datname='d03_fixture'")).rowCount) await admin.query('CREATE DATABASE d03_fixture TEMPLATE student_jobs_nhom5_v4');
    const fixture = new Client({...config,database:'d03_fixture'}); await fixture.connect();
    try {
      // Validate history before applying missing SQL to this disposable fixture.
      await fixture.query('BEGIN');
      const { readMigrations } = require('../scripts/migrate');
      for (const m of await readMigrations(require('node:path').join(__dirname,'../migrations'))) {
        const {rows:[old]} = await fixture.query('SELECT checksum FROM schema_migrations WHERE version=$1',[m.version]);
        if (old && old.checksum !== m.checksum) throw Error('Fixture checksum mismatch.');
        if (!old) { await fixture.query(m.sql); await fixture.query('INSERT INTO schema_migrations(version,filename,checksum) VALUES($1,$2,$3)',[m.version,m.filename,m.checksum]); }
      }
      await fixture.query('COMMIT');
    } catch(error) { await fixture.query('ROLLBACK'); throw error; } finally { await fixture.end(); }
    console.log('D03 PostgreSQL16 fixture ready at 127.0.0.1:55437/d03_fixture.');
  } finally { await admin.end(); }
})().catch(error=>{console.error(error.code || error.message);process.exitCode=1;});
