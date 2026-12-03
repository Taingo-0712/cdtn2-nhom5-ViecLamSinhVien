'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {once}=require('node:events'),fs=require('node:fs/promises'),path=require('node:path');
const {openApplicationFixture,pdfBytes}=require('./helpers/applicationFixture');
const {weeklySlot}=require('./helpers/availabilityFixture');
const {applicationService}=require('../src/services/applicationService');
const {readMigrations}=require('../scripts/migrate');
let f,server,base;
before(async()=>{f=await openApplicationFixture();server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(async()=>{if(server)await new Promise(r=>server.close(r));if(f)await f.close();});
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function apply(id,{ids,actor=f.a,file,name='cv.pdf',type='application/pdf',fields={},raw,headers={},suffix=''}={}) {
  const body=raw||new FormData();
  if(!raw){if(ids!==undefined)body.append('selected_slot_ids',typeof ids==='string'?ids:JSON.stringify(ids));if(file!==undefined)body.append('cv',new Blob([file],{type}),name);for(const [k,v] of Object.entries(fields))body.append(k,v);}
  const r=await fetch(base+`/api/jobs/${id}/applications`+suffix,{method:'POST',headers:{...(actor?{Authorization:'Bearer '+f.token(actor)}:{}),...headers},body});
  return {status:r.status,body:await r.json(),headers:r.headers};
}
const count=async id=>Number((await f.db.query('SELECT count(*) FROM applications WHERE job_id=$1',[id])).rows[0].count);
test('D08 201 without CV, partial ALL, selected slots exact, nullable DTO and Location',async()=>{
  const ids=await f.slots(f.ids.all),r=await apply(f.ids.all,{ids:[ids[0]]});
  assert.equal(r.status,201);const a=r.body.data;assert.equal(a.cv,null);assert.equal(a.status,'PENDING');assert.equal(a.student_id,f.a.user_id);assert.equal(a.decided_at,null);assert.equal(a.status_before_cancel,null);assert.deepEqual(a.selected_slots.map(s=>s.job_slot_id),[ids[0]]);
  assert.equal(r.headers.get('location'),'/api/applications/'+a.application_id);assert.match(r.headers.get('cache-control'),/no-store/);
  assert.doesNotMatch(JSON.stringify(r.body),/storage_key|token_version|password/);
  const row=(await f.db.query('SELECT * FROM applications WHERE application_id=$1',[a.application_id])).rows[0];for(const k of ['cv_storage_key','cv_original_name','cv_mime_type','cv_size_bytes'])assert.equal(row[k],null);
  assert.deepEqual(await fs.readdir(f.root),[]);
});
test('D08 genuine PDF saved privately, immutable across profile and another application; 5MiB inclusive',async()=>{
  const a=pdfBytes('CV A'),r=await apply(f.ids.night,{ids:await f.slots(f.ids.night),file:a,name:'Hồ sơ A.pdf'});assert.equal(r.status,201);assert.equal(r.body.data.cv.original_name,'Hồ sơ A.pdf');
  const row=(await f.db.query('SELECT * FROM applications WHERE application_id=$1',[r.body.data.application_id])).rows[0];assert.deepEqual(await fs.readFile(path.join(f.root,row.cv_storage_key)),a);
  assert.equal(r.body.data.cv.size_bytes,a.length);assert.equal(r.body.data.cv.download_url,`/api/applications/${row.application_id}/cv`);
  const b=pdfBytes('CV B'),other=await apply(f.ids.day,{ids:await f.slots(f.ids.day),file:b});assert.equal(other.status,201);
  const profile=await fetch(base+'/api/student/profile',{method:'PATCH',headers:{Authorization:'Bearer '+f.token(f.a),'Content-Type':'application/json'},body:JSON.stringify({full_name:'D08 Updated fixture'})});assert.equal(profile.status,200);
  assert.deepEqual((await f.db.query('SELECT * FROM applications WHERE application_id=$1',[row.application_id])).rows[0],row);assert.deepEqual(await fs.readFile(path.join(f.root,row.cv_storage_key)),a);
  const id=await f.job('D08 size boundary'),bytes=Buffer.concat([pdfBytes(),Buffer.alloc(5242880-pdfBytes().length,32)]);
  assert.equal((await apply(id,{ids:await f.slots(id),file:bytes})).status,201);
});
test('D08 no CV legacy omitted/[]; cross-job, missing, duplicate, invalid or numeric IDs rejected',async()=>{
  assert.equal((await apply(f.ids.legacy)).status,201);assert.equal((await apply(f.ids.legacy,{actor:f.b,ids:[]})).status,201);
  const id=await f.job('D08 validation'),ids=await f.slots(id);
  for(const input of [undefined,[],[ids[0],ids[0]],[Number(ids[0])],['0'],['01'],['9223372036854775808'],await f.slots(f.ids.night)])assert.equal((await apply(id,{ids:input})).body.error.code,'VALIDATION_ERROR');
  for(const input of ['not json','{}','null'])assert.equal((await apply(id,{ids:input})).body.error.code,'INVALID_MULTIPART');
  assert.equal(await count(id),0);
  assert.equal((await apply(id,{ids,file:pdfBytes(),fields:{student_id:f.b.user_id}})).body.error.code,'INVALID_MULTIPART');
  assert.equal((await apply(f.ids.legacy,{ids:await f.slots(id)})).body.error.code,'APPLICATION_ALREADY_EXISTS');
});
test('D08 rejects empty/fake/wrong MIME/oversize PDF; never falls back to no CV',async()=>{
  const id=await f.job('D08 files'),ids=await f.slots(id);
  for(const [file,type,code] of [[Buffer.alloc(0),'application/pdf','CV_EMPTY'],[Buffer.from('not PDF'),'application/pdf','CV_TYPE_NOT_ALLOWED'],[Buffer.from('%PDF-1.4\nfake\n%%EOF'),'application/pdf','CV_TYPE_NOT_ALLOWED'],[pdfBytes(),'image/png','CV_TYPE_NOT_ALLOWED'],[Buffer.alloc(5242881),'application/pdf','CV_TOO_LARGE']]) {
    const r=await apply(id,{ids,file,type});assert.equal(r.body.error.code,code);assert.equal(await count(id),0);
  }
  assert.equal((await apply(id,{ids,file:Buffer.alloc(0),name:''})).body.error.code,'CV_EMPTY');
  assert.equal((await apply(id,{ids,file:Buffer.concat([Buffer.from('%PDF-1.4\n'),Buffer.alloc(1024*1024,49)])})).body.error.code,'CV_TYPE_NOT_ALLOWED');
  const body=new FormData();body.append('selected_slot_ids',JSON.stringify(ids));body.append('cv',new Blob([pdfBytes()]),'a.pdf');body.append('cv',new Blob([pdfBytes()]),'b.pdf');assert.equal((await apply(id,{raw:body})).body.error.code,'INVALID_MULTIPART');
});
test('D08 auth/role/locked/version/query/media/path; client cannot assign state or key',async()=>{
  const id=await f.job('D08 auth'),ids=await f.slots(id);
  assert.equal((await apply(id,{actor:null,ids})).status,401);
  for(const actor of [f.owner,f.admin])assert.equal((await apply(id,{actor,ids})).body.error.code,'ROLE_FORBIDDEN');
  assert.equal((await apply(id,{ids,suffix:'?bypass=true'})).body.error.code,'INVALID_QUERY');assert.equal((await apply('01',{ids})).body.error.code,'INVALID_ID');
  assert.equal((await apply(id,{raw:'{}',headers:{'Content-Type':'application/json'}})).status,415);
  for(const field of ['status','cv_storage_key','job_id'])assert.equal((await apply(id,{ids,fields:{[field]:'spoof'}})).body.error.code,'INVALID_MULTIPART');
  await f.db.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_by=$2,locked_at=now(),lock_reason='D08 test' WHERE user_id=$1",[f.b.user_id,f.admin.user_id]);
  assert.equal((await apply(id,{actor:f.b,ids})).body.error.code,'ACCOUNT_LOCKED');await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.b.user_id]);assert.equal((await apply(id,{actor:f.b,ids})).body.error.code,'INVALID_TOKEN');f.b.token_version++;
  assert.equal(await count(id),0);
});
test('D08 visibility predicate: hidden, locked owner, closed, nonexistent, expired weekly and started one-time',async()=>{
  for(const id of [f.ids.pending,f.ids.rejected,'9223372036854775807'])assert.equal((await apply(id)).body.error.code,'JOB_NOT_FOUND');
  assert.equal((await apply(f.ids.filled)).body.error.code,'JOB_NOT_RECRUITING');
  const id=await f.job('D08 owner locked');await f.db.query("UPDATE users SET account_status='LOCKED',locked_by=$2,locked_at=now(),lock_reason='D08 test' WHERE user_id=$1",[f.owner.user_id,f.admin.user_id]);
  assert.equal((await apply(id,{ids:await f.slots(id)})).body.error.code,'JOB_NOT_FOUND');await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.owner.user_id]);
  assert.equal((await apply(f.ids.expired,{ids:await f.slots(f.ids.expired)})).body.error.code,'SHIFT_ALREADY_STARTED');
  const once=await f.slots(f.ids.once);assert.equal((await apply(f.ids.once,{ids:once})).body.error.code,'SHIFT_ALREADY_STARTED');assert.equal((await apply(f.ids.once,{ids:[once[1]]})).status,201);
});
test('D08 duplicate concurrent POST serializes to one 201 and one 409; no orphan PDF',async()=>{
  const id=await f.job('D08 concurrent'),ids=await f.slots(id),before=(await fs.readdir(path.join(f.root,'cv'))).length;
  const results=await Promise.all([apply(id,{ids,file:pdfBytes()}),apply(id,{ids,file:pdfBytes()})]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);assert.equal(results.find(r=>r.status===409).body.error.code,'APPLICATION_ALREADY_EXISTS');assert.equal(await count(id),1);assert.equal((await fs.readdir(path.join(f.root,'cv'))).length,before+1);
});
test('D08 real PG rollback on second selected-slot INSERT and file-save failure; retry succeeds',async()=>{
  const id=await f.job('D08 rollback',{slots:[weeklySlot(1),weeklySlot(3)]}),ids=await f.slots(id),before=(await fs.readdir(path.join(f.root,'cv'))).sort();let n=0;
  const db={async connect(){const c=await f.db.connect();return {query(sql,v){if(sql.startsWith('INSERT INTO application_selected_slots') && ++n===2)throw Error('TEST_FAILURE');return c.query(sql,v);},release(){c.release();}};}};
  await assert.rejects(applicationService({db,cvStorage:f.storage}).apply(claims(f.a),id,ids,{buffer:pdfBytes(),mimetype:'application/pdf',originalname:'fixture.pdf'}),e=>e.code==='APPLICATION_SAVE_FAILED');assert.equal(await count(id),0);assert.deepEqual((await fs.readdir(path.join(f.root,'cv'))).sort(),before);
  await assert.rejects(applicationService({db:f.db,cvStorage:{save:async()=>{throw Error('TEST_SAVE_FAILURE');}}}).apply(claims(f.a),id,ids,{buffer:pdfBytes(),mimetype:'application/pdf',originalname:'fixture.pdf'}),e=>e.code==='APPLICATION_SAVE_FAILED');assert.equal(await count(id),0);
  assert.equal((await apply(id,{ids})).status,201);
});
test('D08 time checked after file IO and lock: stale open form rejected and new file removed',async()=>{
  const start=Date.now()+800,id=await f.job('D08 race time',{type:'ONE_TIME',slots:[{start_at:new Date(start),end_at:new Date(start+3600000)}]}),ids=await f.slots(id);let saved;
  const storage={async save(file){saved=await f.storage.save(file);await new Promise(r=>setTimeout(r,Math.max(0,start-Date.now()+30)));return saved;},remove:key=>f.storage.remove(key)};
  await assert.rejects(applicationService({db:f.db,cvStorage:storage}).apply(claims(f.a),id,ids,{buffer:pdfBytes(),mimetype:'application/pdf',originalname:'fixture.pdf'}),e=>e.code==='SHIFT_ALREADY_STARTED');assert.equal(await count(id),0);await assert.rejects(fs.stat(path.join(f.root,saved)),e=>e.code==='ENOENT');
});
test('D08 waits for sorted users then rechecks token version and locked owner; no insert',async()=>{
  const id=await f.job('D08 race lock'),ids=await f.slots(id),blocker=await f.db.connect();
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE',[f.a.user_id]);
    let start;const waiting=new Promise(r=>{start=r;});
    const db={async connect(){const c=await f.db.connect();return {query(sql,v){if(sql.includes('ORDER BY user_id FOR NO KEY UPDATE'))start();return c.query(sql,v);},release(){c.release();}};}};
    const pending=applicationService({db}).apply(claims(f.a),id,ids);await waiting;await blocker.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[f.a.user_id]);await blocker.query('COMMIT');
    await assert.rejects(pending,e=>e.code==='INVALID_TOKEN');f.a.token_version++;assert.equal(await count(id),0);
  }finally{await blocker.query('ROLLBACK');blocker.release();}
});
test('D08 rechecks job after waiting for job lock; no-CV application locks subsequent editing',async()=>{
  const id=await f.job('D08 job lock'),ids=await f.slots(id),blocker=await f.db.connect();
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',[id]);
    let start;const waiting=new Promise(r=>{start=r;});
    const db={async connect(){const c=await f.db.connect();return {query(sql,v){if(sql.includes('FOR UPDATE OF j'))start();return c.query(sql,v);},release(){c.release();}};}};
    const pending=applicationService({db}).apply(claims(f.a),id,ids);await waiting;await blocker.query("UPDATE job_posts SET status='FILLED' WHERE job_id=$1",[id]);await blocker.query('COMMIT');
    await assert.rejects(pending,e=>e.code==='JOB_NOT_RECRUITING');assert.equal(await count(id),0);
  }finally{await blocker.query('ROLLBACK');blocker.release();}
  const r=await fetch(base+'/api/jobs/'+f.ids.all,{method:'PATCH',headers:{Authorization:'Bearer '+f.token(f.owner),'Content-Type':'application/json'},body:JSON.stringify({title:'Cannot edit'})});
  assert.equal(r.status,409);assert.equal((await f.db.query('SELECT title FROM job_posts WHERE job_id=$1',[f.ids.all])).rows[0].title,'D07B ALL');
});
test('D08 real storage ENOTDIR fails atomically without creating application or downgrading CV',async()=>{
  const id=await f.job('D08 storage error'),ids=await f.slots(id),target=path.join(f.root,'not-a-directory');await fs.writeFile(target,'fixture');
  const storage=require('../src/services/cvStorageService').cvStorageService(target);
  await assert.rejects(applicationService({db:f.db,cvStorage:storage}).apply(claims(f.a),id,ids,{buffer:pdfBytes(),mimetype:'application/pdf',originalname:'fixture.pdf'}),e=>e.code==='APPLICATION_SAVE_FAILED');assert.equal(await count(id),0);assert.equal(await fs.readFile(target,'utf8'),'fixture');
});
test('D08 V001–V013 clean and historical schema; legacy CV retained, all 14 partial NULL shapes rejected, rollback',async()=>{
  const migrations=await readMigrations(path.join(__dirname,'../migrations')),c=await f.db.connect();
  try {
    for(const historical of [false,true]) {
      await c.query('BEGIN');await c.query('CREATE SCHEMA d08_migration_test');
      for(const m of migrations.filter(m=>m.version<'013'))await c.query(m.sql.replaceAll('public.','d08_migration_test.'));
      await c.query("INSERT INTO d08_migration_test.users(user_id,email,password_hash,role) VALUES(1,'employer@example.invalid','HASH','EMPLOYER'),(2,'student@example.invalid','HASH','STUDENT'); INSERT INTO d08_migration_test.employer_profiles(user_id,display_name) VALUES(1,'Fixture'); INSERT INTO d08_migration_test.student_profiles(user_id,full_name) VALUES(2,'Fixture'); INSERT INTO d08_migration_test.job_categories(category_id,name) VALUES(1,'Fixture'); INSERT INTO d08_migration_test.job_posts(job_id,employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail) VALUES(1,1,1,'Fixture','Fixture','Text',25000,30000,'HOUR','Fixture','Fixture')");
      const insert="INSERT INTO d08_migration_test.applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) VALUES(1,2,$1,$2,$3,$4) RETURNING *";
      let old;if(historical)old=(await c.query(insert,['cv/legacy.pdf','legacy.pdf','application/pdf',100])).rows[0];
      await c.query(migrations.find(m=>m.version==='013').sql.replaceAll('public.','d08_migration_test.'));
      if(old){assert.deepEqual((await c.query('SELECT * FROM d08_migration_test.applications')).rows[0],old);await c.query('DELETE FROM d08_migration_test.applications');}
      const row=(await c.query(insert,[null,null,null,null])).rows[0];assert.equal(row.cv_storage_key,null);await c.query('DELETE FROM d08_migration_test.applications');
      for(let mask=1;mask<15;mask++) {
        await c.query('SAVEPOINT invalid_cv');
        await assert.rejects(c.query(insert,['cv/test.pdf','test.pdf','application/pdf',100].map((v,i)=>mask&(1<<i)?v:null)),e=>e.code==='23514');await c.query('ROLLBACK TO SAVEPOINT invalid_cv');
      }
      for(const values of [['','cv.pdf','application/pdf',100],['cv/a.pdf','  ','application/pdf',100],['cv/a.pdf','cv.pdf','image/png',100],['cv/a.pdf','cv.pdf','application/pdf',0],['cv/a.pdf','cv.pdf','application/pdf',5242881]]) {
        await c.query('SAVEPOINT invalid_cv');await assert.rejects(c.query(insert,values),e=>e.code==='23514');await c.query('ROLLBACK TO SAVEPOINT invalid_cv');
      }
      await c.query(insert,['cv/test.pdf','test.pdf','application/pdf',5242880]);
      assert.equal((await c.query('SELECT count(*) FROM d08_migration_test.applications')).rows[0].count,'1');
      await c.query("INSERT INTO d08_migration_test.users(user_id,email,password_hash,role) VALUES(3,'another@example.invalid','HASH','STUDENT'); INSERT INTO d08_migration_test.student_profiles(user_id,full_name) VALUES(3,'Fixture')");
      await c.query('SAVEPOINT duplicate_cv');await assert.rejects(c.query("INSERT INTO d08_migration_test.applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) VALUES(1,3,'cv/test.pdf','other.pdf','application/pdf',100)"),e=>e.code==='23505');await c.query('ROLLBACK TO SAVEPOINT duplicate_cv');
      await c.query('ROLLBACK');assert.equal((await c.query("SELECT to_regnamespace('d08_migration_test') AS schema")).rows[0].schema,null);
    }
  }finally{await c.query('ROLLBACK');c.release();}
});
test('D08 return-to apply routes and FE/BE parity for future weekly/night and single availability interval',async()=>{
  const {safeReturnTo}=await import('../../frontend/src/auth/returnTo.js'),{canChooseSlot,slotMatchesAvailability}=await import('../../frontend/src/pages/applications/applicationRules.js');
  assert.equal(safeReturnTo('/jobs/301/apply','STUDENT'),'/jobs/301/apply');assert.equal(safeReturnTo('/jobs/301/apply','EMPLOYER'),null);assert.equal(safeReturnTo('/jobs/301/apply?cv=x','STUDENT'),null);
  const job={schedule_type:'WEEKLY',schedule_start_date:'2026-11-30',schedule_end_date:'2026-12-06'},s=weeklySlot(1,'08:00','10:00');assert.equal(canChooseSlot(job,s,new Date('2026-11-30T01:00:00Z')),false);assert.equal(canChooseSlot({...job,schedule_end_date:null},s,new Date('2026-11-30T01:00:00Z')),true);
  assert.equal(slotMatchesAvailability(weeklySlot(1,'00:00','02:00'),'WEEKLY',[weeklySlot(7,'22:00','03:00')]),true);assert.equal(slotMatchesAvailability(s,'WEEKLY',[weeklySlot(1,'07:00','09:00'),weeklySlot(1,'09:00','11:00')]),false);
});
