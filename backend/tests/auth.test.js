'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { openAuthFixture, authTestApp, SECRET, PASSWORD, IDS } = require('./helpers/authFixture');
const { recheckAuthAfterLock } = require('../src/services/authService');
const { jwtConfig } = require('../src/config/jwt');
let db, server, base;
test.before(async () => { db = await openAuthFixture(); server = authTestApp(db).listen(0, '127.0.0.1'); await once(server, 'listening'); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { if (server) await new Promise(resolve => server.close(resolve)); if (db) await db.end(); });
async function request(route, options = {}) {
  const res = await fetch(base + route, options);
  return { status: res.status, body: await res.json(), headers: res.headers };
}
const login = (role = 'STUDENT', overrides = {}) => request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: role.toLowerCase() + '@d02.example.invalid', password: PASSWORD, ...overrides }) });
const bearer = token => ({ headers: { Authorization: 'Bearer ' + token } });
const token = (changes = {}, options = {}) => jwt.sign({ sub: IDS.STUDENT, role: 'STUDENT', token_version: 0, ...changes }, SECRET, { expiresIn: 3600, ...options });

test('D02 API-02: ba role, email chuẩn hóa, password không trim, JWT/DTO/no-store đúng hợp đồng', async () => {
  for (const role of Object.keys(IDS)) {
    const result = await login(role, { email: '  ' + role + '@D02.EXAMPLE.INVALID  ' });
    assert.equal(result.status, 200); assert.equal(result.headers.get('cache-control'), 'no-store');
    const data = result.body.data;
    assert.deepEqual(Object.keys(data).sort(), ['access_token', 'expires_in', 'token_type', 'user']);
    assert.equal(data.token_type, 'Bearer'); assert.equal(data.expires_in, 3600);
    assert.deepEqual(Object.keys(data.user).sort(), ['account_status', 'created_at', 'email', 'role', 'user_id']);
    assert.equal(data.user.user_id, IDS[role]); assert.equal(data.user.role, role); assert.equal(data.user.account_status, 'ACTIVE');
    assert.match(data.user.created_at, /Z$/);
    const claims = jwt.verify(data.access_token, SECRET, { algorithms: ['HS256'] });
    assert.deepEqual(Object.keys(claims).sort(), ['exp', 'iat', 'role', 'sub', 'token_version']);
    assert.equal(claims.exp - claims.iat, 3600); assert.equal(claims.token_version, 0); assert.equal(claims.sub, IDS[role]);
    for (const target of Object.keys(IDS)) {
      const guarded = await request('/__d02/' + target.toLowerCase(), bearer(data.access_token));
      assert.equal(guarded.status, target === role ? 200 : 403);
      if (target !== role) assert.equal(guarded.body.error.code, 'ROLE_FORBIDDEN');
    }
    assert.doesNotMatch(JSON.stringify(result.body), /password_hash|token_version/);
  }
});
test('D02 AC1.3: email vắng/sai mật khẩu cùng lỗi, LOCKED sai mật khẩu không lộ trạng thái', async () => {
  const wrong = await login('STUDENT', { password: 'wrong' });
  const absent = await login('STUDENT', { email: 'missing@d02.example.invalid' });
  assert.equal(wrong.status, 401); assert.equal(absent.status, 401); assert.deepEqual(wrong.body.error, absent.body.error);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');
  assert.equal((await login('STUDENT', { password: PASSWORD.trim() })).status, 401);
});
test('D02 validation: field lạ/role, JSON, media type, field thiếu, không đăng ký ADMIN', async () => {
  for (const overrides of [{ role: 'ADMIN' }, { return_url: '/admin' }, { token_version: 99 }]) assert.equal((await login('STUDENT', overrides)).body.error.code, 'FIELD_NOT_ALLOWED');
  for (const overrides of [{ email: null }, { email: 'a@' }, { password: '' }, { password: 1 }, { email: ' '.repeat(300) }]) assert.equal((await login('STUDENT', overrides)).body.error.code, 'VALIDATION_ERROR');
  for (const body of ['{', '[]', 'null', '{}', JSON.stringify({ email: 'x@x.invalid', password: 'x'.repeat(20000) })]) {
    const result = await request('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(result.status, 400); assert.equal(result.body.error.code, 'VALIDATION_ERROR'); assert.ok(result.body.trace_id);
  }
  assert.equal((await request('/api/auth/login', { method: 'POST', body: 'email=test' })).status, 415);
  assert.equal((await request('/api/auth/login?role=ADMIN', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).body.error.code, 'INVALID_QUERY');
  assert.equal((await request('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'ADMIN' }) })).body.error.code, 'ROLE_NOT_ALLOWED');
  assert.equal((await request('/api/admin/users')).body.error.code, 'AUTH_REQUIRED');
});
test('D02 guard: thiếu/sai/hết hạn chữ ký, thuật toán, claims, version, ID và tài khoản không còn tồn tại', async () => {
  const missing = await request('/__d02/student'); assert.equal(missing.status, 401); assert.equal(missing.body.error.code, 'AUTH_REQUIRED');
  const now = Math.floor(Date.now() / 1000);
  const cases = [
    'invalid', token({ iat: now - 3601 }), token({ token_version: undefined }), token({ token_version: '0' }), token({ token_version: -1 }), token({ token_version: 1 }),
    token({ role: 'ADMIN' }), token({ role: 'OTHER' }), token({ sub: '1 OR 1=1' }), token({ sub: '092001' }), token({ sub: '9223372036854775808' }), token({ sub: '9223372036854775807' }),
    jwt.sign({ sub: IDS.STUDENT, role: 'STUDENT', token_version: 0 }, SECRET),
    jwt.sign({ sub: IDS.STUDENT, role: 'STUDENT', token_version: 0, exp: now + 3600 }, SECRET, { noTimestamp: true }),
    token({ iat: now + 10 }), token({}, { algorithm: 'HS384' }),
    jwt.sign({ sub: IDS.STUDENT, role: 'STUDENT', token_version: 0 }, 'a-different-fixture-secret', { expiresIn: 3600 }),
  ];
  for (const value of cases) { const result = await request('/__d02/student', bearer(value)); assert.equal(result.status, 401); assert.equal(result.body.error.code, 'INVALID_TOKEN'); assert.equal(result.headers.get('www-authenticate'), 'Bearer'); }
  for (const authorization of ['Basic abc', 'Bearer', 'Bearer a.b.c, Bearer a.b.c']) assert.equal((await request('/__d02/student', { headers: { Authorization: authorization } })).status, 401);
  assert.throws(() => jwtConfig('short'));
});
test('D02 BR47 nền: token trước khóa bị chặn khi LOCKED và sau mở, login mới dùng version hiện tại', async () => {
  for (const role of ['STUDENT', 'EMPLOYER']) {
    const old = (await login(role)).body.data.access_token;
    await db.query("UPDATE users SET account_status='LOCKED',locked_at=now(),locked_by=$2,lock_reason='Khóa fixture',token_version=token_version+1 WHERE user_id=$1", [IDS[role], IDS.ADMIN]);
    assert.equal((await login(role)).body.error.code, 'ACCOUNT_LOCKED');
    assert.equal((await login(role, { password: 'wrong' })).body.error.code, 'INVALID_CREDENTIALS');
    const blocked = await request('/__d02/' + role.toLowerCase(), bearer(old)); assert.equal(blocked.status, 403); assert.equal(blocked.body.error.code, 'ACCOUNT_LOCKED');
    await db.query("UPDATE users SET account_status='ACTIVE',unlocked_at=now(),unlocked_by=$2 WHERE user_id=$1", [IDS[role], IDS.ADMIN]);
    assert.equal((await request('/__d02/' + role.toLowerCase(), bearer(old))).body.error.code, 'INVALID_TOKEN');
    const fresh = (await login(role)).body.data.access_token;
    assert.equal(jwt.verify(fresh, SECRET).token_version, 1);
    assert.equal((await request('/__d02/' + role.toLowerCase(), bearer(fresh))).status, 200);
    await db.query('UPDATE users SET token_version=0 WHERE user_id=$1', [IDS[role]]);
  }
});
test('D02 PostgreSQL: quyền đọc lại DB; kiểm quyền sau lock và rollback dùng cùng client', async () => {
  const old = (await login()).body.data.access_token;
  await db.query("UPDATE users SET role='EMPLOYER' WHERE user_id=$1", [IDS.STUDENT]);
  assert.equal((await request('/__d02/student', bearer(old))).body.error.code, 'INVALID_TOKEN');
  await db.query("UPDATE users SET role='STUDENT' WHERE user_id=$1", [IDS.STUDENT]);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const claims = jwt.verify(old, SECRET);
    assert.equal((await recheckAuthAfterLock(client, claims)).user_id, IDS.STUDENT);
    await client.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1', [IDS.STUDENT]);
    await assert.rejects(recheckAuthAfterLock(client, claims), error => error.code === 'INVALID_TOKEN');
  } finally { await client.query('ROLLBACK'); client.release(); }
  assert.equal((await request('/__d02/student', bearer(old))).status, 200);
});
test('D02 đồng thời: writer chờ lock user, kiểm lại version sau transaction khóa/mở đã commit', async () => {
  const claims = jwt.verify((await login()).body.data.access_token, SECRET);
  const locker = await db.connect(), writer = await db.connect();
  try {
    await locker.query('BEGIN'); await writer.query('BEGIN');
    await locker.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE', [IDS.STUDENT]);
    const checked = recheckAuthAfterLock(writer, claims).then(() => null, error => error);
    await locker.query("UPDATE users SET token_version=token_version+1,locked_at=now(),locked_by=$2,lock_reason='Fixture',unlocked_at=now(),unlocked_by=$2 WHERE user_id=$1", [IDS.STUDENT, IDS.ADMIN]);
    await locker.query('COMMIT');
    assert.equal((await checked).code, 'INVALID_TOKEN');
  } finally { await locker.query('ROLLBACK'); await writer.query('ROLLBACK'); locker.release(); writer.release(); await db.query('UPDATE users SET token_version=0 WHERE user_id=$1', [IDS.STUDENT]); }
});
test('D02 V009 thật: schema sạch + legacy, constraint metadata/FK/version, rollback không để lại schema', async () => {
  const client = await db.connect();
  try {
    await client.query('BEGIN'); await client.query('CREATE SCHEMA d02_migration_test');
    for (const file of ['V001__create_users_profiles_categories.sql', 'V009__extend_users_account_status.sql']) {
      const sql = (await readFile(path.join(__dirname, '../migrations', file), 'utf8')).replaceAll('public.', 'd02_migration_test.');
      if (file.startsWith('V009')) await client.query("INSERT INTO d02_migration_test.users(user_id,email,password_hash,role) VALUES(1,'legacy@example.invalid','HASH_UNCHANGED','STUDENT'),(2,'admin@example.invalid','ADMIN_HASH','ADMIN')");
      await client.query(sql);
    }
    const row = (await client.query('SELECT * FROM d02_migration_test.users WHERE user_id=1')).rows[0];
    assert.equal(row.password_hash, 'HASH_UNCHANGED'); assert.equal(row.account_status, 'ACTIVE'); assert.equal(row.token_version, 0); assert.equal(row.locked_by, null);
    await client.query("INSERT INTO d02_migration_test.users(user_id,email,password_hash,role) VALUES(3,'new@example.invalid','NEW_HASH','EMPLOYER')");
    for (const sql of ["account_status='OTHER'", "token_version=-1", "account_status='LOCKED'", "locked_by=2", "unlocked_by=2", "locked_at=now(),locked_by=2,lock_reason='  '", "locked_at=now(),locked_by=999,lock_reason='FK'", "unlocked_at=now(),unlocked_by=999"]) {
      await client.query('SAVEPOINT invalid'); await assert.rejects(client.query('UPDATE d02_migration_test.users SET ' + sql + ' WHERE user_id=1'), error => ['23514', '23503'].includes(error.code)); await client.query('ROLLBACK TO SAVEPOINT invalid');
    }
    await client.query("UPDATE d02_migration_test.users SET account_status='LOCKED',token_version=1,locked_at=now(),locked_by=2,lock_reason='Fixture' WHERE user_id=1");
    await client.query("UPDATE d02_migration_test.users SET account_status='ACTIVE',unlocked_at=now(),unlocked_by=2 WHERE user_id=1");
    assert.equal((await client.query('SELECT token_version FROM d02_migration_test.users WHERE user_id=1')).rows[0].token_version, 1);
  } finally { await client.query('ROLLBACK'); client.release(); }
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_namespace WHERE nspname='d02_migration_test'")).rows[0].n, 0);
});
