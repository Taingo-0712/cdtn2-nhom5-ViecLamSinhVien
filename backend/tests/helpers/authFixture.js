'use strict';
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const express = require('express');
const { createApp } = require('../../src/app');
const { requireAuth } = require('../../src/middleware/requireAuth');
const { requireRole } = require('../../src/middleware/requireRole');
const { errorHandler } = require('../../src/middleware/errorHandler');
const SECRET = 'D02-isolated-fixture-secret-only-2026-11-25';
const PASSWORD = ' D02FixturePassword! ';
const IDS = { STUDENT: '92001', EMPLOYER: '92002', ADMIN: '92003' };
async function openAuthFixture() {
  const db = new Pool({ host: '127.0.0.1', port: 55437, user: 'd07c_test_admin', database: 'd02_fixture', max: 5, options: '-c TimeZone=Asia/Ho_Chi_Minh' });
  const { rows: [env] } = await db.query('SELECT current_database() AS name,inet_server_port() AS port,current_user AS username');
  if (env.name !== 'd02_fixture' || env.port !== 55437 || env.username !== 'd07c_test_admin') { await db.end(); throw Error('D02 requires the disposable fixture database.'); }
  const hash = await bcrypt.hash(PASSWORD, 10);
  for (const [role, id] of Object.entries(IDS)) {
    await db.query(`INSERT INTO users(user_id,email,password_hash,role) VALUES($1,$2,$3,$4)
      ON CONFLICT(user_id) DO UPDATE SET password_hash=EXCLUDED.password_hash,role=EXCLUDED.role,
      account_status='ACTIVE',token_version=0,locked_at=NULL,locked_by=NULL,lock_reason=NULL,unlocked_at=NULL,unlocked_by=NULL`,
    [id, role.toLowerCase() + '@d02.example.invalid', hash, role]);
  }
  return db;
}
function authTestApp(db) {
  // Test-only endpoints verify reusable guards without inventing production APIs.
  const app = express();
  app.use(require('cors')({ origin: 'http://localhost:5182', exposedHeaders: ['Date'] }));
  for (const role of Object.keys(IDS)) app.get('/__d02/' + role.toLowerCase(), requireAuth({ db, secret: SECRET }), requireRole(role), (req, res) => res.json({ data: { user_id: req.auth.user_id, role: req.auth.role } }));
  app.use(createApp({ authDb: db, locationDb: db, jwtSecret: SECRET, probe: async () => {}, corsOrigin: 'http://localhost:5182' }));
  app.use(errorHandler);
  return app;
}
module.exports = { openAuthFixture, authTestApp, SECRET, PASSWORD, IDS };
