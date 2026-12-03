'use strict';
const {Pool,Client}=require('pg'),{randomUUID}=require('node:crypto'),path=require('node:path');
const {readMigrations}=require('../../scripts/migrate');
const {openApplicationFixture}=require('./applicationFixture');
// A full disposable database is necessary: the real startup sweep must see
// every candidate without touching fixtures used concurrently by other suites.
async function openLifecycleFixture() {
  const config={host:'127.0.0.1',port:55437,user:'d07c_test_admin',options:'-c TimeZone=Asia/Ho_Chi_Minh'};
  const database='d12_fixture_'+process.pid+'_'+randomUUID().replaceAll('-','');
  const admin=new Client({...config,database:'d03_fixture'});await admin.connect();
  let created=false,disposed=false,db,f;
  async function drop() {
    if(disposed)return;
    if(created) {
      if(!/^d12_fixture_\d+_[a-f0-9]{32}$/.test(database))throw Error('Unsafe fixture database cleanup.');
      await admin.query(`DROP DATABASE "${database}"`);created=false;
    }
    await admin.end();disposed=true;
  }
  try {
    const identity=(await admin.query('SELECT current_database() name,inet_server_port() port')).rows[0];
    if(identity.name!=='d03_fixture' || identity.port!==55437)throw Error('Wrong D12 fixture cluster.');
    await admin.query(`CREATE DATABASE "${database}" TEMPLATE template0`);created=true;
    db=new Pool({...config,database,max:8});
    const c=await db.connect();
    try {
      if((await c.query('SELECT current_database() name')).rows[0].name!==database)throw Error('Wrong D12 database.');
      await c.query('BEGIN');
      await c.query('CREATE TABLE schema_migrations(version varchar(3) PRIMARY KEY,filename text NOT NULL,checksum char(64) NOT NULL,applied_at timestamptz DEFAULT now())');
      for(const m of await readMigrations(path.join(__dirname,'../../migrations'))) {
        await c.query(m.sql);await c.query('INSERT INTO schema_migrations(version,filename,checksum) VALUES($1,$2,$3)',[m.version,m.filename,m.checksum]);
      }
      await c.query('COMMIT');
    } catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
    f=await openApplicationFixture({openDb:async()=>db});
    const extra=[];
    for(let i=0;i<2;i++) {
      const row=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE','STUDENT') RETURNING *",[`d12-${randomUUID()}@example.invalid`])).rows[0];extra.push(row);
      await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'D12 fixture')",[row.user_id]);
    }
    f.students=[f.a,f.b,...extra];
    const close=f.close;f.close=async()=>{try {
      const ids=extra.map(u=>u.user_id);
      await db.query('DELETE FROM notifications WHERE application_id IN(SELECT application_id FROM applications WHERE student_id=ANY($1::bigint[]))',[ids]);
      await db.query('DELETE FROM application_selected_slots WHERE application_id IN(SELECT application_id FROM applications WHERE student_id=ANY($1::bigint[]))',[ids]);
      await db.query('DELETE FROM applications WHERE student_id=ANY($1::bigint[])',[ids]);
      await db.query('DELETE FROM student_profiles WHERE user_id=ANY($1::bigint[])',[ids]);
      await db.query('DELETE FROM users WHERE user_id=ANY($1::bigint[])',[ids]);
    } finally {try {await close();}finally{await drop();}}};
    return f;
  } catch(error) {try{if(f)await f.close();else if(db)await db.end();}finally{await drop();}throw error;}
}
module.exports={openLifecycleFixture};
