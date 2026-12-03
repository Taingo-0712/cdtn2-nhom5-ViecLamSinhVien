'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../src/app');
const { databaseConfig, getPool, closePool } = require('../src/config/db');
const { readMigrations, runMigrations } = require('../scripts/migrate');
const path = require('node:path');

test('Cấu hình từ chối DB nguồn, DB khác, URL sai và query override', () => {
  for (const DB_URL of [undefined, 'invalid', 'https://localhost/student_jobs_nhom5_v4',
    'postgresql://localhost/student_jobs_nhom5', 'postgresql://localhost/other',
    'postgresql://localhost/student_jobs_nhom5_v4?dbname=student_jobs_nhom5']) {
    assert.throws(() => databaseConfig({ DB_URL }));
  }
  const config = databaseConfig({ DB_URL: 'postgresql://localhost/student_jobs_nhom5_v4' });
  assert.match(config.options, /Asia\/Ho_Chi_Minh/);
});

test('Engine migration chặn DB nguồn trước mọi lock/DDL/ghi (client giả lập)', async () => {
  const queries = [];
  const client = { query: async sql => { queries.push(sql); return { rows: [{ name: 'student_jobs_nhom5' }] }; } };
  await assert.rejects(runMigrations(client, { log: () => {} }), /DB đích v4/);
  assert.deepEqual(queries, ['SELECT current_database() AS name']);
});

async function withServer(probe, callback) {
  const server = createApp({ probe }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try { await callback(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('Health thất bại trả 503 và không lộ lỗi DB (probe giả lập)', async () => {
  await withServer(async () => { throw new Error('private-fixture-detail'); }, async base => {
    const res = await fetch(base + '/health');
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error.code, 'DATABASE_UNAVAILABLE');
    assert.ok(body.trace_id);
    assert.doesNotMatch(JSON.stringify(body), /private-fixture-detail/);
  });
});

test('D07 mở API-09, vẫn chặn query bypass và route xác minh NTD', async () => {
  await withServer(async () => {}, async base => {
    const list=await fetch(base+'/api/jobs');assert.equal(list.status,200);assert.ok(Array.isArray((await list.json()).data));
    const invalid=await fetch(base+'/api/jobs?preview=true&internal=true');assert.equal(invalid.status,400);assert.equal((await invalid.json()).error.code,'INVALID_QUERY');
    for (const [method, route] of [['GET', '/api/admin/employers']]) {
      const res = await fetch(base + route, { method });
      assert.equal(res.status, 404);
      assert.equal((await res.json()).error.code, 'NOT_FOUND');
    }
    // D07A owner/history detail is mounted; guests still cannot read it and
    // bypass-style query flags are rejected by the actual detail controller.
    const detail=await fetch(base+'/api/jobs/301');assert.equal(detail.status,404);assert.equal((await detail.json()).error.code,'JOB_NOT_FOUND');
    const bypass=await fetch(base+'/api/jobs/301?skip_moderation=true');assert.equal(bypass.status,400);assert.equal((await bypass.json()).error.code,'INVALID_QUERY');
  });
});

test('PostgreSQL thật: DB đích, timezone, checksum migration và health HTTP', async () => {
  try {
    const db = getPool();
    const client = await db.connect();
    try {
      await client.query('BEGIN READ ONLY');
      const { rows: [env] } = await client.query("SELECT current_database() AS name,current_setting('TimeZone') AS timezone");
      assert.equal(env.name, 'student_jobs_nhom5_v4');
      assert.equal(env.timezone, 'Asia/Ho_Chi_Minh');
      const migrations = await readMigrations(path.join(__dirname, '../migrations'));
      const { rows } = await client.query('SELECT version,filename,checksum FROM schema_migrations ORDER BY version');
      assert.equal(rows.length, migrations.length);
      assert.ok(rows.length >= 6);
      assert.deepEqual(rows, migrations.map(({ version, filename, checksum }) => ({ version, filename, checksum })));
      await client.query('ROLLBACK');
    } finally { client.release(); }
    await withServer(undefined, async base => {
      const res = await fetch(base + '/health', { headers: { Origin: 'http://localhost:5173' } });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      assert.deepEqual(await res.json(), { data: { status: 'ok', database: 'connected' } });
    });
  } finally { await closePool(); }
});
