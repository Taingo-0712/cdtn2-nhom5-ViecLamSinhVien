'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

test('Render: serve SPA deep links and assets without replacing API errors or exposing private files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'job-ranh-deploy-'));
  let server;
  try {
    const frontendDir = path.join(root, 'dist');
    await mkdir(path.join(frontendDir, 'assets'), { recursive: true });
    await writeFile(path.join(frontendDir, 'index.html'), '<!doctype html><title>Preview fixture</title>');
    await writeFile(path.join(frontendDir, 'assets', 'app.js'), 'console.log("fixture");');
    await writeFile(path.join(root, 'private.pdf'), 'private-fixture');
    await writeFile(path.join(frontendDir, '.env'), 'private-fixture');
    server = createApp({ probe: async () => {}, frontendDir }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const route of ['/', '/login', '/jobs/301', '/student/applications', '/employer/jobs', '/admin/dashboard']) {
      const response = await fetch(base + route);
      assert.equal(response.status, 200, route);
      assert.match(response.headers.get('content-type'), /text\/html/);
      assert.match(await response.text(), /Preview fixture/);
      assert.equal(response.headers.get('cache-control'), 'no-cache');
    }
    const asset = await fetch(base + '/assets/app.js');
    assert.equal(asset.status, 200);
    assert.match(await asset.text(), /fixture/);
    for (const route of ['/api', '/api/does-not-exist', '/api%2fdoes-not-exist', '/assets/missing.js', '/.env', '/%2eenv', '/private.pdf', '/%2e%2e/private.pdf']) {
      const response = await fetch(base + route);
      assert.equal(response.status, 404, route);
      const body = await response.json();
      assert.equal(body.error.code, 'NOT_FOUND');
      assert.doesNotMatch(JSON.stringify(body), /private-fixture/);
    }
    const health = await fetch(base + '/health');
    assert.deepEqual(await health.json(), { data: { status: 'ok', database: 'connected' } });
    const protectedApi = await fetch(base + '/api/admin/users');
    assert.equal(protectedApi.status, 401);
    assert.equal((await protectedApi.json()).error.code, 'AUTH_REQUIRED');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});
