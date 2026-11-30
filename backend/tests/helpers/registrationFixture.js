'use strict';
const { Pool } = require('pg');
const { createApp } = require('../../src/app');
const { logoStorageService } = require('../../src/services/logoStorageService');
const SECRET = 'D03-isolated-fixture-secret-only-2026-11-25';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
async function openRegistrationFixture() {
  const db = new Pool({host:'127.0.0.1',port:55437,user:'d07c_test_admin',database:'d03_fixture',max:8,options:'-c TimeZone=Asia/Ho_Chi_Minh'});
  const {rows:[env]} = await db.query('SELECT current_database() name,inet_server_port() port,current_user username');
  if (env.name !== 'd03_fixture' || env.port !== 55437 || env.username !== 'd07c_test_admin') { await db.end(); throw Error('Wrong D03 fixture.'); }
  return db;
}
function registrationApp(db,root,storage) { return createApp({authDb:db,locationDb:db,jwtSecret:SECRET,logoStorage:storage || logoStorageService(root),probe:async()=>{},corsOrigin:'http://localhost:5183'}); }
module.exports = { openRegistrationFixture, registrationApp, SECRET, PNG };
