'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {openLifecycleFixture}=require('./helpers/lifecycleFixture');
const {adminService}=require('../src/services/adminService');
const {applicationService}=require('../src/services/applicationService');
let f,server,base;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
const keys=['total_students','total_employers','pending_jobs','recruiting_jobs','total_applications'];
before(async()=>{f=await openLifecycleFixture();server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(async()=>{if(server)await new Promise(r=>server.close(r));if(f)await f.close();});
async function get(user=f.admin,query='') {
  const r=await fetch(base+'/api/admin/dashboard'+query,{headers:user?{Authorization:'Bearer '+f.token(user)}:{}});
  return {status:r.status,body:await r.json(),headers:r.headers};
}
test('D15D known fixture: exact five integer counts, no multiplied jobs or private fields',async()=>{
  const r=await get();assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
  assert.deepEqual(Object.keys(r.body),['data']);assert.deepEqual(Object.keys(r.body.data).sort(),keys.toSorted());
  assert.deepEqual(r.body.data,{total_students:4,total_employers:1,pending_jobs:1,total_applications:0,recruiting_jobs:7});
  assert.ok(Object.values(r.body.data).every(n=>Number.isSafeInteger(n)&&n>=0));
  const publicJobs=await (await fetch(base+'/api/jobs?size=100')).json();assert.equal(r.body.data.recruiting_jobs,publicJobs.meta.total_elements);
  const service=applicationService({db:f.db,cvStorage:f.storage});
  for(const [i,user] of f.students.entries()) {
    const a=(await service.apply(claims(user),f.ids.all,await f.slots(f.ids.all))).data;
    if(i===1)await service.decide(claims(f.owner),a.application_id,{status:'APPROVED'});
    if(i===2)await service.decide(claims(f.owner),a.application_id,{status:'REJECTED'});
    if(i===3)await f.db.query("UPDATE applications SET status='JOB_EXPIRED' WHERE application_id=$1",[a.application_id]);
  }
  assert.equal((await get()).body.data.total_applications,4);assert.equal((await get()).body.data.recruiting_jobs,7);
});
test('D15D guest, wrong role, locked admin and old/missing token version are rejected',async()=>{
  for(const [actor,status,code] of [[null,401,'AUTH_REQUIRED'],[f.a,403,'ROLE_FORBIDDEN'],[f.owner,403,'ROLE_FORBIDDEN'],[{...f.admin,token_version:99},401,'INVALID_TOKEN'],[{...f.admin,token_version:undefined},401,'INVALID_TOKEN']]) {
    const r=await get(actor);assert.equal(r.status,status);assert.equal(r.body.error.code,code);assert.equal(r.body.data,undefined);
  }
  await f.db.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_at=now(),locked_by=user_id,lock_reason='Fixture' WHERE user_id=$1",[f.admin.user_id]);
  try {assert.equal((await get()).body.error.code,'ACCOUNT_LOCKED');}
  finally {await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.admin.user_id]);}
  assert.equal((await get()).body.error.code,'INVALID_TOKEN');f.admin.token_version++;
  await assert.rejects(adminService({db:f.db}).dashboard(claims(f.a)),e=>e.code==='ROLE_FORBIDDEN');
  await assert.rejects(adminService({db:f.db}).dashboard({...claims(f.admin),token_version:99}),e=>e.code==='INVALID_TOKEN');
});
test('D15D rejects any query and GET body',async()=>{
  for(const q of ['?page=1','?role=ADMIN','?x=','?x=1&x=2','?status=RECRUITING'])assert.equal((await get(f.admin,q)).body.error.code,'INVALID_QUERY');
  const http=require('node:http');
  const r=await new Promise((resolve,reject)=>{const req=http.request(base+'/api/admin/dashboard',{method:'GET',headers:{Authorization:'Bearer '+f.token(f.admin),'Content-Length':2}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve(JSON.parse(body)));});req.on('error',reject);req.end('{}');});
  assert.equal(r.error.code,'INVALID_QUERY');
});
test('D15D moderation, employer lock/unlock and inactive category update the right counts',async()=>{
  const service=adminService({db:f.db}),before=(await get()).body.data;
  await service.moderateJob(claims(f.admin),f.ids.pending,{moderation_status:'APPROVED',moderation_reason:null});
  let data=(await get()).body.data;assert.equal(data.pending_jobs,before.pending_jobs-1);assert.equal(data.recruiting_jobs,before.recruiting_jobs+1);
  await service.changeUserStatus(claims(f.admin),f.owner.user_id,{account_status:'LOCKED',lock_reason:'D15D fixture'});
  try {data=(await get()).body.data;assert.equal(data.recruiting_jobs,0);assert.equal(data.total_employers,1);assert.equal(data.total_applications,4);}
  finally {await service.changeUserStatus(claims(f.admin),f.owner.user_id,{account_status:'ACTIVE'});}
  await f.db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[f.category.category_id]);
  try {assert.equal((await get()).body.data.recruiting_jobs,before.recruiting_jobs+1);}
  finally {await f.db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[f.category.category_id]);}
  const id=await f.job('D15D pending cancelled',{moderation:'PENDING'});
  await f.db.query("UPDATE job_posts SET status='CANCELLED',cancelled_at=now(),cancel_reason='Fixture' WHERE job_id=$1",[id]);
  assert.equal((await get()).body.data.pending_jobs,1);
  await f.db.query("UPDATE job_posts SET moderation_status='REJECTED',moderated_by=$2,moderated_at=now(),moderation_reason='Fixture' WHERE job_id=$1",[id,f.admin.user_id]);
  assert.equal((await get()).body.data.pending_jobs,0);
});
test('D15D schedule boundaries use the exact API-09 predicate even before worker catch-up',async()=>{
  const before=(await get()).body.data.recruiting_jobs;
  await f.job('D15D passed once',{type:'ONE_TIME',slots:[{start_at:'2000-01-02T22:00+07',end_at:'2000-01-03T02:00+07'}]});
  await f.job('D15D bounded Sunday overnight',{start:'2000-01-02',end:'2000-01-02'});
  const good=await f.job('D15D future once',{type:'ONE_TIME',slots:[{start_at:'2099-01-02T22:00+07',end_at:'2099-01-03T02:00+07'}]});
  assert.equal((await get()).body.data.recruiting_jobs,before+1);
  await f.db.query('UPDATE job_time_slots SET start_at=clock_timestamp()-interval \'1 hour\',end_at=clock_timestamp()+interval \'1 hour\' WHERE job_id=$1',[good]);
  const data=(await get()).body.data,publicJobs=await (await fetch(base+'/api/jobs?size=100')).json();
  assert.equal(data.recruiting_jobs,before);assert.equal(data.recruiting_jobs,publicJobs.meta.total_elements);
});
function boundaryDb(work) {
  return {connect:async()=>{const c=await f.db.connect();return {release:()=>c.release(),query:async(sql,args)=>{const r=await c.query(sql,args);await work(sql,c);return r;}};}};
}
test('D15D counts and public eligibility share a snapshot during concurrent insert and employer lock',async()=>{
  const before=(await get()).body.data;let inserted;
  const db=boundaryDb(async sql=>{if(sql.includes('AS total_students')&&!inserted){
    inserted=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES('d15d-concurrent@example.invalid','FIXTURE','STUDENT') RETURNING user_id")).rows[0].user_id;
    await adminService({db:f.db}).changeUserStatus(claims(f.admin),f.owner.user_id,{account_status:'LOCKED',lock_reason:'Concurrent fixture'});
  }});
  try {
    assert.deepEqual(await adminService({db}).dashboard(claims(f.admin)),before);
    const next=(await get()).body.data;assert.equal(next.total_students,before.total_students+1);assert.equal(next.recruiting_jobs,0);
  } finally {
    await adminService({db:f.db}).changeUserStatus(claims(f.admin),f.owner.user_id,{account_status:'ACTIVE'});
    if(inserted)await f.db.query('DELETE FROM users WHERE user_id=$1',[inserted]);
  }
});
test('D15D read-only transaction rejects writes and releases connection after SQL failure',async()=>{
  let attempted=false,released=false;
  const db={connect:async()=>{const c=await f.db.connect();return {release:()=>{released=true;c.release();},query:async(sql,args)=>{const r=await c.query(sql,args);if(sql.includes('AS total_students')){attempted=true;await c.query("INSERT INTO users(email,password_hash,role) VALUES('d15d-forbidden@example.invalid','FIXTURE','STUDENT')");}return r;}};}};
  await assert.rejects(adminService({db}).dashboard(claims(f.admin)),e=>e.code==='25006');assert.ok(attempted&&released);assert.equal((await get()).status,200);
  assert.equal((await f.db.query("SELECT 1 FROM users WHERE email='d15d-forbidden@example.invalid'")).rowCount,0);
});
test('D15D empty business tables return five numeric zeroes, retaining only the admin',async()=>{
  const c=await f.db.connect();
  try {
    for(const table of ['users','job_posts','applications'])await c.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS)`);
    await c.query('INSERT INTO pg_temp.users SELECT * FROM public.users WHERE user_id=$1',[f.admin.user_id]);
    const data=await adminService({db:{connect:async()=>({query:(...args)=>c.query(...args),release:()=>{}})}}).dashboard(claims(f.admin));
    assert.deepEqual(data,Object.fromEntries(keys.map(key=>[key,0])));
  } finally {await c.query('DROP TABLE IF EXISTS pg_temp.users,pg_temp.job_posts,pg_temp.applications');c.release();}
});
