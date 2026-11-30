'use strict';
// Manual visual review only. Not referenced by src/server.js or package start.
if(process.env.NODE_ENV!=='test') throw Error('Preview requires NODE_ENV=test and the isolated fixture database.');
const {openJobFixture,closeJobFixture}=require('./helpers/jobFixture');
const {jobTestApp}=require('./helpers/jobTestApp');
(async()=>{
  const db=await openJobFixture();const server=jobTestApp(db).listen(8091,'localhost',()=>console.log('D01 ISOLATED FIXTURE: http://localhost:8091; frontend http://localhost:5181'));
  let stopping=false;
  async function stop(){if(stopping)return;stopping=true;server.close(async()=>{await closeJobFixture(db);process.exitCode=0;});}
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
  server.on('error',async()=>{await closeJobFixture(db);process.exitCode=1;});
})().catch(error=>{console.error(error.message);process.exitCode=1;});
