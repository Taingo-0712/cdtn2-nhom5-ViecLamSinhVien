'use strict';
if (process.env.NODE_ENV !== 'test') throw Error('D02 preview requires NODE_ENV=test.');
const express = require('express');
const { openAuthFixture, authTestApp, SECRET } = require('./helpers/authFixture');
const { openJobFixture, closeJobFixture } = require('./helpers/jobFixture');
const { errorHandler } = require('../src/middleware/errorHandler');
(async () => {
  const db = await openAuthFixture(), jobs = await openJobFixture();
  const app = express();
  app.use(require('cors')({ origin: 'http://localhost:5182', exposedHeaders: ['Date'] }));
  app.use('/api/jobs', require('../src/routes/jobRoutes')(jobs, { db, secret: SECRET }));
  app.use(authTestApp(db)); app.use(errorHandler);
  const server = app.listen(8092, 'localhost', () => console.log('D02 ISOLATED FIXTURE: http://localhost:8092; frontend http://localhost:5182'));
  async function stop() { server.close(async () => { await closeJobFixture(jobs); await db.end(); process.exitCode = 0; }); }
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  server.on('error', stop);
})().catch(error => { console.error(error.code || error.name); process.exitCode = 1; });
