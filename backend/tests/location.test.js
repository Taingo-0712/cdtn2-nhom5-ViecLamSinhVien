'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');
const { getPool, closePool } = require('../src/config/db');
const { createApp } = require('../src/app');
const { locationRepository } = require('../src/repositories/locationRepository');
const catalog = require('../data/administrative-catalog-20261124.json');

test.after(closePool);
async function serve(app, run) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('API-27/28 thật: dữ liệu chính thức, DTO, sort, mã 0 đầu, toàn bộ quan hệ cha', async () => {
  const pool = getPool();
  await serve(createApp(), async base => {
    const response = await fetch(base + '/api/locations/provinces');
    assert.equal(response.status, 200);
    const { data:provinces, ...extra } = await response.json();
    assert.deepEqual(extra, {});
    assert.equal(provinces.length, 34);
    const expected = (await pool.query('SELECT province_code,name,source_version FROM administrative_provinces WHERE is_active ORDER BY name,province_code')).rows;
    assert.deepEqual(provinces, expected);
    assert(provinces.some(p => p.province_code === '01' && p.name === 'Thành phố Hà Nội'));
    assert.deepEqual([...provinces].sort((a,b)=>a.province_code.localeCompare(b.province_code)),
      catalog.provinces.map(p=>({...p,source_version:catalog.source_version})).sort((a,b)=>a.province_code.localeCompare(b.province_code)));
    let count = 0;
    for (const province of provinces) {
      assert.deepEqual(Object.keys(province).sort(), ['name','province_code','source_version']);
      const res = await fetch(`${base}/api/locations/wards?province_code=${province.province_code}`);
      assert.equal(res.status, 200);
      const { data:wards } = await res.json();
      assert(wards.every(w => w.province_code === province.province_code && typeof w.ward_code === 'string' && w.source_version === catalog.source_version));
      assert.deepEqual(wards, (await pool.query('SELECT ward_code,province_code,name,source_version FROM administrative_wards WHERE province_code=$1 AND is_active ORDER BY name,ward_code', [province.province_code])).rows);
      const fromSource = catalog.wards.filter(w => w.province_code === province.province_code).map(w => ({...w,source_version:catalog.source_version}));
      assert.deepEqual([...wards].sort((a,b)=>a.ward_code.localeCompare(b.ward_code)),fromSource.sort((a,b)=>a.ward_code.localeCompare(b.ward_code)));
      count += wards.length;
    }
    assert.equal(count, 3321);
  });
});

test('API-27/28 thật: query thiếu/lạ/lặp/bracket/injection/quá dài/GET body trả 400 đúng envelope', async () => {
  await serve(createApp(), async base => {
    const bad = [
      '/provinces?foo=1', '/provinces?province_code=01', '/provinces?=x',
      '/wards', '/wards?province_code=', '/wards?province_code=%20',
      '/wards?province_code=1', '/wards?province_code=NO_SUCH_CODE',
      '/wards?province_code=' + '1'.repeat(17), '/wards?province_code=01&province_code=04',
      '/wards?province_code[]=01', '/wards?province_code=01&foo=1',
      '/wards?province_code=01%27%20OR%201=1--',
      '/wards?province_code=01%00', '/wards?province_code=0%091',
    ];
    for (const query of bad) {
      const response = await fetch(base + '/api/locations' + query);
      assert.equal(response.status, 400, query);
      const body = await response.json();
      assert.equal(body.error.code, 'INVALID_QUERY', query);
      assert.deepEqual(body.error.details, []);
      assert.match(body.trace_id, /^[\da-f-]{36}$/);
    }
    const trimmed = await fetch(base + '/api/locations/wards?province_code=%2001%20');
    assert.equal(trimmed.status, 200);
    // fetch forbids GET body; raw node HTTP verifies the contract instead.
    const http = require('node:http');
    await new Promise((resolve,reject) => {
      const req = http.request(base + '/api/locations/provinces',{method:'GET',headers:{'Content-Length':'2'}},res => {
        assert.equal(res.statusCode,400); res.resume(); res.on('end',resolve);
      }); req.on('error',reject); req.end('{}');
    });
  });
});

test('PostgreSQL thật: seed lặp, FK ghép, ngừng dùng/đọc lịch sử, rollback trên schema test sạch', async () => {
  const client = await getPool().connect();
  await client.query('BEGIN');
  try {
    // Transaction-local clean schema: no changes to legacy or production catalog.
    await client.query('CREATE SCHEMA d07c_transaction_test');
    await client.query('SET LOCAL search_path TO d07c_transaction_test,pg_catalog');
    const readSql = async filename => (await fs.readFile(path.join(__dirname,'../migrations',filename),'utf8')).replaceAll('public.','d07c_transaction_test.');
    await client.query(await readSql('V007__create_administrative_catalogs.sql'));
    const seed = await readSql('V008__seed_administrative_catalogs_20261124.sql');
    await client.query(seed); await client.query(seed);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM administrative_wards')).rows[0].n,3321);
    await client.query(`CREATE TABLE consumer (id integer PRIMARY KEY,province_code varchar(16) REFERENCES administrative_provinces,ward_code varchar(16),
      CHECK (ward_code IS NULL OR province_code IS NOT NULL),
      FOREIGN KEY(province_code,ward_code) REFERENCES administrative_wards(province_code,ward_code))`);
    const expectConstraint = async (sql, code) => {
      await client.query('SAVEPOINT rejected_write');
      await assert.rejects(client.query(sql), error => error.code === code);
      await client.query('ROLLBACK TO SAVEPOINT rejected_write');
    };
    await expectConstraint("INSERT INTO consumer VALUES(1,'04','00004')",'23503');
    await expectConstraint("INSERT INTO consumer VALUES(1,NULL,'00004')",'23514');
    await client.query("INSERT INTO consumer VALUES(1,'01','00004'),(2,NULL,NULL),(3,'01',NULL)");
    await expectConstraint("DELETE FROM administrative_wards WHERE ward_code='00004'",'23503');
    await expectConstraint("DELETE FROM administrative_provinces WHERE province_code='01'",'23503');
    await expectConstraint("INSERT INTO administrative_provinces VALUES('BAD','  ','FIXTURE',true)",'23514');
    await client.query("UPDATE administrative_wards SET is_active=false WHERE ward_code='00004'");
    await client.query(seed);
    assert.equal((await client.query("SELECT is_active FROM administrative_wards WHERE ward_code='00004'")).rows[0].is_active,false);
    const repo = locationRepository(client);
    assert(!(await repo.wards('01')).some(w => w.ward_code === '00004'));
    assert.equal((await client.query("SELECT w.name FROM consumer c JOIN administrative_wards w USING(province_code,ward_code) WHERE c.id=1")).rows[0].name,'Phường Ba Đình');
    await client.query("UPDATE administrative_provinces SET is_active=false WHERE province_code='01'");
    // Real HTTP + the transaction's real pg client, no mocked repository or service.
    await serve(createApp({locationDb:client}), async base => {
      assert.equal((await fetch(base+'/api/locations/wards?province_code=01')).status,400);
      const {data} = await (await fetch(base+'/api/locations/provinces')).json();
      assert(!data.some(p => p.province_code==='01'));
      await client.query("INSERT INTO administrative_provinces VALUES('P_EMPTY_TEST','Tỉnh thử nghiệm','FIXTURE',true)");
      assert.deepEqual(await (await fetch(base+'/api/locations/wards?province_code=P_EMPTY_TEST')).json(),{data:[]});
    });
  } finally { await client.query('ROLLBACK'); client.release(); }
  assert.equal((await getPool().query("SELECT count(*)::int AS n FROM pg_namespace WHERE nspname='d07c_transaction_test'")).rows[0].n,0);
});
