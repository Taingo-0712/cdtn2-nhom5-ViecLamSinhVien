'use strict';
// Reproducible D01 test environment; never reads production DB_URL or .env.
if(process.env.NODE_ENV!=='test') throw Error('D01 setup requires NODE_ENV=test.');
const {Client}=require('pg');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {runMigrations}=require('../scripts/migrate');
const config={host:'127.0.0.1',port:55437,user:'d07c_test_admin'};
const bin=process.env.PG_BIN || 'C:/Program Files/PostgreSQL/16/bin';
function run(exe,args){const r=spawnSync(path.join(bin,exe+'.exe'),args,{encoding:'utf8',windowsHide:true,timeout:60000});if(r.status!==0)throw Error(`${exe} failed: ${r.stderr}`);}
async function connect(database){const c=new Client({...config,database,connectionTimeoutMillis:3000});await c.connect();return c;}
(async()=>{
  let admin;
  try{admin=await connect('postgres');}catch(error){
    // Only initialize on connection refusal. Never replace an existing server.
    if(error.code!=='ECONNREFUSED')throw error;
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cdtn2-d01-pg-'));
    run('initdb',['-D',dir,'-U',config.user,'--auth=trust','--encoding=UTF8','--locale=C']);
    run('pg_ctl',['-D',dir,'-l',path.join(dir,'server.log'),'-o','-p 55437 -h 127.0.0.1','-w','start']);
    const record=path.join(__dirname,'../../ai-context/d01');fs.mkdirSync(record,{recursive:true});
    fs.writeFileSync(path.join(record,'test-cluster.json'),JSON.stringify({directory:dir,port:55437},null,2));
    admin=await connect('postgres');
  }
  try{
    const {rows:[env]}=await admin.query("SELECT current_user AS username,inet_server_port() AS port,current_setting('server_version_num')::int AS version");
    if(env.username!==config.user||env.port!==55437||env.version<160000||env.version>=170000)throw Error('Not the isolated PostgreSQL16 test cluster.');
    if(!(await admin.query("SELECT 1 FROM pg_database WHERE datname='student_jobs_nhom5_v4'")).rowCount)await admin.query('CREATE DATABASE student_jobs_nhom5_v4');
    const baseline=await connect('student_jobs_nhom5_v4');try{await runMigrations(baseline);}finally{await baseline.end();}
    if(!(await admin.query("SELECT 1 FROM pg_database WHERE datname='d01_fixture'")).rowCount)await admin.query('CREATE DATABASE d01_fixture TEMPLATE student_jobs_nhom5_v4');
    console.log('D01 isolated database ready: 127.0.0.1:55437 / d01_fixture. Fixture rows are TEMP only.');
  }finally{await admin.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
