'use strict';
if (process.env.NODE_ENV !== 'test') throw Error('D03 preview requires NODE_ENV=test.');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { openRegistrationFixture,registrationApp,SECRET } = require('./helpers/registrationFixture');
const { openJobFixture,closeJobFixture } = require('./helpers/jobFixture');
(async()=>{
  const db = await openRegistrationFixture(), jobs = await openJobFixture();
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'cdtn2-d03-preview-'));
  const app = express();app.use(require('cors')({origin:'http://localhost:5183'}));
  app.use('/api/jobs',require('../src/routes/jobRoutes')(jobs,{db,secret:SECRET}));
  app.use(registrationApp(db,root));
  const server = app.listen(8093,'localhost',()=>console.log('D03 fixture http://localhost:8093 / frontend http://localhost:5183 (isolated PostgreSQL).'));
  function stop() { server.close(async()=>{await closeJobFixture(jobs);await db.end();await fs.rm(root,{recursive:true,force:true});}); }
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
})().catch(error=>{console.error(error.code||error.name);process.exitCode=1;});
