'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const express=require('express');
const {openRegistrationFixture,registrationApp,SECRET}=require('./helpers/registrationFixture');
const {signToken}=require('../src/config/jwt');
const {adminService}=require('../src/services/adminService');
const {employerJobRepository}=require('../src/repositories/jobRepository');
const {jobService}=require('../src/services/jobService');
const {jobController}=require('../src/controllers/jobController');
const {errorHandler}=require('../src/middleware/errorHandler');
let db,server,publicServer,base,publicBase,owner,other,student,admin,secondAdmin,category,location;
const prefix='d15b-'+Date.now()+'-'+process.pid,ids=[];
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
const approve={moderation_status:'APPROVED'},reject={moderation_status:'REJECTED',moderation_reason:'  Nội dung chưa phù hợp.  '};
async function user(role) {
  const u=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD',$2) RETURNING *",[prefix+'-'+Math.random()+'@example.invalid',role])).rows[0];
  if(role==='EMPLOYER')await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'NTD fixture D15B')",[u.user_id]);
  if(role==='STUDENT')await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'SV fixture D15B')",[u.user_id]);
  return u;
}
async function request(path,{actor=admin,body,method=body===undefined?'GET':'PATCH',headers={},url=base}={}) {
  const res=await fetch(url+path,{method,headers:{...(actor?{Authorization:'Bearer '+signToken(actor,SECRET)}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:res.status,body:await res.json(),headers:res.headers};
}
async function create(patch={}) {
  const result=await request('/api/jobs',{actor:owner,method:'POST',body:{title:prefix+' tin '+ids.length,description:'Nội dung kiểm duyệt D15B',work_time:'Ca đêm',category_id:category.category_id,salary_min:'25000.10',salary_max:'30000.20',salary_unit:'HOUR',...location,location_detail:'Địa điểm fixture',schedule_type:'WEEKLY',schedule_start_date:'2099-01-01',time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}],...patch}});
  assert.equal(result.status,201,JSON.stringify(result.body));ids.push(result.body.data.job_id);return result.body.data;
}
const decide=(id,body=approve,actor=admin)=>request('/api/admin/jobs/'+id+'/moderation',{body,actor});
const detail=id=>employerJobRepository(db).find(id);
async function waitLock(writer) {
  for(let i=0;i<150;i++) {
    if(writer() && (await db.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'",[writer().processID])).rowCount)return;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Error('Expected PostgreSQL lock wait');
}
before(async()=>{
  db=await openRegistrationFixture();owner=await user('EMPLOYER');other=await user('EMPLOYER');student=await user('STUDENT');admin=await user('ADMIN');secondAdmin=await user('ADMIN');
  category=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING *',[prefix])).rows[0];
  location=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active ORDER BY ward_code LIMIT 1')).rows[0];
  server=registrationApp(db).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
  // API-09 adapter is exercised in isolation until D07 completes advanced filters.
  // Every row comes from real SQL; there are no mocked moderation results.
  const app=express(),controller=jobController(jobService({validateLocations:async()=>{},read:async()=>Promise.all(ids.map(detail))}));
  app.get('/api/jobs',controller.list);app.use(errorHandler);
  publicServer=app.listen(0,'127.0.0.1');await once(publicServer,'listening');publicBase='http://127.0.0.1:'+publicServer.address().port;
});
after(async()=>{for(const s of [server,publicServer])if(s)await new Promise(resolve=>s.close(resolve));if(db)await db.end();});
test('D15B API-34 default pending, all scope, AND filters, stable pagination and exact summary DTO',async()=>{
  const j=await create();await decide(j.job_id,reject);await create();
  // Other test files may insert jobs concurrently; compare HTTP and SQL in one
  // read-only snapshot so list assertions cannot depend on test-file scheduling.
  const client=await db.connect();let readServer;
  try {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  readServer=registrationApp(client).listen(0,'127.0.0.1');await once(readServer,'listening');
  const read=path=>request(path,{url:'http://127.0.0.1:'+readServer.address().port});
  const expected=(await client.query("SELECT job_id FROM job_posts WHERE moderation_status='PENDING' ORDER BY created_at DESC,job_id DESC")).rows.map(r=>r.job_id);
  const r=await read('/api/admin/jobs?size=100');assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert.deepEqual(r.body.data.map(j=>j.job_id),expected.slice(0,100));assert.equal(r.body.meta.total_elements,expected.length);
  assert.doesNotMatch(JSON.stringify(r.body.data),/password_hash|token_version|storage_key|description|time_slots|cv|student_id/);
  const filtered=await read('/api/admin/jobs?moderation_status=REJECTED&status=RECRUITING&size=100');assert(filtered.body.data.every(j=>j.status==='RECRUITING' && j.moderation_status==='REJECTED'));assert.equal(filtered.body.data.find(x=>x.job_id===j.job_id).moderation_reason,reject.moderation_reason.trim());
  const count=Number((await client.query('SELECT count(*) n FROM job_posts')).rows[0].n);
  const empty=await read('/api/admin/jobs?scope=all&page=999999');assert.deepEqual(empty.body.data,[]);assert.equal(empty.body.meta.total_elements,count);
  const first=await read('/api/admin/jobs?scope=all&size=1'),second=await read('/api/admin/jobs?scope=all&size=1&page=2');assert.notEqual(first.body.data[0].job_id,second.body.data[0].job_id);
  }finally{if(readServer)await new Promise(resolve=>readServer.close(resolve));await client.query('ROLLBACK');client.release();}
});
test('D15B API-34/35/36 enforce auth, role, strict query/body/id/media types without leaking data',async()=>{
  const j=await create(),root='/api/admin/jobs/'+j.job_id;
  for(const actor of [null,owner,student])for(const [path,body] of [['/api/admin/jobs',undefined],[root,undefined],[root+'/moderation',approve]]) {
    const r=await request(path,{actor,body});assert.equal(r.status,actor?403:401);assert(!r.body.data);
  }
  for(const q of ['scope=other','scope=all&moderation_status=PENDING','moderation_status=','moderation_status=X','status=X','page=0','size=101','page=9007199254740991&size=100','page=1&page=2','scope=all&scope=all','employer_id=1','status=%00'])assert.equal((await request('/api/admin/jobs?'+q)).body.error.code,'INVALID_QUERY',q);
  for(const id of ['01','0','abc','9223372036854775808'])for(const suffix of ['', '/moderation'])assert.equal((await request('/api/admin/jobs/'+id+suffix,{...(suffix?{body:approve}:{})})).body.error.code,'INVALID_ID');
  for(const path of [root,root+'/moderation'])assert.equal((await request(path+'?bypass=true',{...(path.endsWith('moderation')?{body:approve}:{})})).body.error.code,'INVALID_QUERY');
  for(const body of [null,[],{moderation_status:'PENDING'},{moderation_status:'APPROVED',moderation_reason:'x'},{moderation_status:'REJECTED'},{moderation_status:'REJECTED',moderation_reason:' '},{moderation_status:'REJECTED',moderation_reason:'x'.repeat(1001)},{moderation_status:'REJECTED',moderation_reason:'x\u0000'}])assert.equal((await decide(j.job_id,body)).body.error.code,'VALIDATION_ERROR');
  assert.equal((await decide(j.job_id,{})).body.error.code,'EMPTY_PATCH');assert.equal((await decide(j.job_id,{...approve,status:'FILLED'})).body.error.code,'FIELD_NOT_ALLOWED');assert.equal((await decide(j.job_id,{...approve,moderated_by:owner.user_id})).body.error.code,'FIELD_NOT_ALLOWED');
  assert.equal((await request(root+'/moderation',{body:approve,headers:{'Content-Type':'text/plain'}})).status,415);
  assert.equal((await request('/api/admin/jobs/9223372036854775807')).body.error.code,'JOB_NOT_FOUND');assert.equal((await decide('9223372036854775807')).body.error.code,'JOB_NOT_FOUND');
  assert.equal((await detail(j.job_id)).moderation_status,'PENDING');
});
test('D15B approve/reject uses server metadata, keeps lifecycle/slots, gates HTTP detail and isolated API-09',async()=>{
  const j=await create();const slots=j.time_slots;
  assert.equal((await request('/api/jobs/'+j.job_id,{actor:null})).status,404);
  let list=await request('/api/jobs',{actor:null,url:publicBase});assert(!list.body.data.some(x=>x.job_id===j.job_id));
  const approved=await decide(j.job_id,{...approve,moderation_reason:null});assert.equal(approved.status,200,JSON.stringify(approved.body));
  assert.deepEqual(Object.keys(approved.body.data).sort(),['job_id','moderation_status','moderation_reason','moderated_at','moderated_by','status'].sort());assert.equal(approved.body.data.moderated_by,admin.user_id);assert.match(approved.body.data.moderated_at,/Z$/);assert.equal(approved.body.data.status,'RECRUITING');assert.equal(approved.body.data.moderation_reason,null);
  assert.deepEqual((await detail(j.job_id)).time_slots,slots);
  for(const actor of [null,student,other,admin]) {const r=await request('/api/jobs/'+j.job_id,{actor});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');assert(!Object.hasOwn(r.body.data,'moderation_reason'));}
  list=await request('/api/jobs',{actor:null,url:publicBase});assert(list.body.data.some(x=>x.job_id===j.job_id));
  assert.equal((await decide(j.job_id)).body.error.code,'MODERATION_ALREADY_DECIDED');
  const rejected=await create();const r=await decide(rejected.job_id,reject);assert.equal(r.status,200);assert.equal(r.body.data.moderation_reason,reject.moderation_reason.trim());assert.equal(r.body.data.status,'RECRUITING');
  assert.equal((await request('/api/jobs/'+rejected.job_id,{actor:null})).status,404);assert.equal((await request('/api/admin/jobs/'+rejected.job_id)).body.data.moderation_reason,reject.moderation_reason.trim());assert.equal((await request('/api/jobs/'+rejected.job_id,{actor:owner})).body.data.moderation_reason,reject.moderation_reason.trim());
  list=await request('/api/jobs',{actor:null,url:publicBase});assert(!list.body.data.some(x=>x.job_id===rejected.job_id));
  assert.equal((await decide(rejected.job_id)).body.error.code,'MODERATION_ALREADY_DECIDED');
});
test('D15B approval rejects terminal lifecycle, elapsed weekly/one-time, missing slots, locked or wrong-role owner; legacy is explicit',async()=>{
  for(const status of ['FILLED','EXPIRED','CANCELLED','COMPLETED']) {
    const j=await create();await db.query('UPDATE job_posts SET status=$2,cancelled_at=$3,completed_at=$4 WHERE job_id=$1',[j.job_id,status,status==='CANCELLED'?new Date(Date.now()+1000):null,status==='COMPLETED'?new Date(Date.now()+1000):null]);
    assert.equal((await decide(j.job_id)).body.error.code,'JOB_NOT_MODERATABLE');assert.equal((await detail(j.job_id)).moderated_at,null);
  }
  const w=await create();await db.query("UPDATE job_posts SET schedule_start_date='2000-01-01',schedule_end_date='2000-01-02' WHERE job_id=$1",[w.job_id]);assert.equal((await decide(w.job_id)).body.error.code,'JOB_NOT_MODERATABLE');
  const o=await create({schedule_type:'ONE_TIME',schedule_start_date:null,time_slots:[{start_at:'2099-01-01T08:00:00Z',end_at:'2099-01-01T09:00:00Z'}]});await db.query("UPDATE job_time_slots SET start_at='2000-01-01T08:00:00Z',end_at='2000-01-01T09:00:00Z' WHERE job_id=$1",[o.job_id]);assert.equal((await decide(o.job_id)).body.error.code,'JOB_NOT_MODERATABLE');
  const missing=await create();await db.query('DELETE FROM job_time_slots WHERE job_id=$1',[missing.job_id]);assert.equal((await decide(missing.job_id)).body.error.code,'JOB_NOT_MODERATABLE');
  const locked=await create();await adminService({db}).changeUserStatus(claims(admin),owner.user_id,{account_status:'LOCKED',lock_reason:'Fixture D15B'});
  assert.equal((await decide(locked.job_id)).body.error.code,'JOB_NOT_MODERATABLE');assert.equal((await decide(locked.job_id,reject)).status,200); // rejection is still allowed
  await adminService({db}).changeUserStatus(claims(admin),owner.user_id,{account_status:'ACTIVE'});owner=(await db.query('SELECT * FROM users WHERE user_id=$1',[owner.user_id])).rows[0];
  const wrong=await create();try{await db.query("UPDATE users SET role='STUDENT' WHERE user_id=$1",[owner.user_id]);assert.equal((await decide(wrong.job_id)).body.error.code,'JOB_NOT_MODERATABLE');}finally{await db.query("UPDATE users SET role='EMPLOYER' WHERE user_id=$1",[owner.user_id]);}
  const legacy=await create();await db.query('DELETE FROM job_time_slots WHERE job_id=$1',[legacy.job_id]);await db.query('UPDATE job_posts SET schedule_type=NULL,schedule_start_date=NULL,schedule_end_date=NULL,province_code=NULL,ward_code=NULL WHERE job_id=$1',[legacy.job_id]);
  assert.equal((await request('/api/jobs/'+legacy.job_id,{actor:null})).status,404);assert.equal((await decide(legacy.job_id)).status,200);const visible=await request('/api/jobs/'+legacy.job_id,{actor:null});assert.deepEqual(visible.body.data.time_slots,[]);assert.equal(visible.body.data.province_code,null);
});
test('D15B BR46 actual PATCH removes visibility/metadata, resubmission preserves lifecycle and application history',async()=>{
  for(const decision of [approve,reject]) {
    const j=await create();await decide(j.job_id,decision);
    const edited=await request('/api/jobs/'+j.job_id,{actor:owner,body:{title:j.title+' sửa'},method:'PATCH'});assert.equal(edited.status,200);assert.equal(edited.body.data.moderation_status,'PENDING');assert.equal(edited.body.data.moderated_at,null);assert.equal(edited.body.data.moderated_by,null);assert.equal(edited.body.data.moderation_reason,null);assert.equal(edited.body.data.status,'RECRUITING');assert.deepEqual(edited.body.data.time_slots,j.time_slots);assert.equal((await request('/api/jobs/'+j.job_id,{actor:null})).status,404);
    assert.equal((await decide(j.job_id)).status,200);
    await db.query(`INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,status,decided_at) VALUES($1,$2,$3,'fixture.pdf','application/pdf',12,'REJECTED',clock_timestamp())`,[j.job_id,student.user_id,prefix+j.job_id]);
    const old=await detail(j.job_id),r=await request('/api/jobs/'+j.job_id,{actor:owner,body:{title:'Blocked change'},method:'PATCH'});assert.equal(r.body.error.code,'MODERATION_EDIT_NOT_ALLOWED');assert.deepEqual(await detail(j.job_id),old);
    assert.equal((await request('/api/jobs/'+j.job_id,{actor:student})).status,200);
  }
});
test('D15B concurrent decisions yield one success and one conflict without changing slots',async()=>{
  const j=await create(),results=await Promise.all([decide(j.job_id,approve),decide(j.job_id,reject,secondAdmin)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(results.find(r=>r.status===409).body.error.code,'MODERATION_ALREADY_DECIDED');assert.deepEqual((await detail(j.job_id)).time_slots,j.time_slots);
});
test('D15B SQL failure after UPDATE rolls back metadata and releases locks',async()=>{
  const j=await create(),old=await detail(j.job_id);
  const faulty={connect:async()=>{const c=await db.connect();return {release:()=>c.release(),query:async(sql,args)=>{const r=await c.query(sql,args);if(sql.startsWith('UPDATE job_posts SET moderation_status='))throw Error('D15B_INJECTED_AFTER_UPDATE');return r;}};}};
  await assert.rejects(adminService({db:faulty}).moderateJob(claims(admin),j.job_id,approve),/D15B_INJECTED/);assert.deepEqual(await detail(j.job_id),old);
  assert.equal((await decide(j.job_id)).status,200);
});
test('D15B waits for employer lock and rechecks owner lock status, actor token/version and role',async()=>{
  for(const target of ['owner','actor-version','actor-role']) {
    const j=await create(),blocker=await db.connect();let writer;
    const wrapped={connect:async()=>writer=await db.connect()};
    try {
      await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[target==='owner'?owner.user_id:admin.user_id]);
      const pending=assert.rejects(adminService({db:wrapped}).moderateJob(claims(admin),j.job_id,approve),e=>e.code===(target==='owner'?'JOB_NOT_MODERATABLE':'INVALID_TOKEN'));
      await waitLock(()=>writer);
      if(target==='owner')await blocker.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='Fixture race',token_version=token_version+1 WHERE user_id=$1",[owner.user_id,admin.user_id]);
      else await blocker.query(target==='actor-role'?"UPDATE users SET role='STUDENT' WHERE user_id=$1":'UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[admin.user_id]);
      await blocker.query('COMMIT');await pending;assert.equal((await detail(j.job_id)).moderation_status,'PENDING');
    } finally {
      await blocker.query('ROLLBACK');blocker.release();
      await db.query("UPDATE users SET role='ADMIN' WHERE user_id=$1",[admin.user_id]);admin=(await db.query('SELECT * FROM users WHERE user_id=$1',[admin.user_id])).rows[0];
      if(target==='owner')await adminService({db}).changeUserStatus(claims(admin),owner.user_id,{account_status:'ACTIVE'});
      owner=(await db.query('SELECT * FROM users WHERE user_id=$1',[owner.user_id])).rows[0];
    }
  }
});
test('D15B worker wins job lock: moderation rereads lifecycle, wall time, and rolls back expired decisions',async()=>{
  const j=await create(),blocker=await db.connect();let writer;
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM job_posts WHERE job_id=$1 FOR UPDATE',[j.job_id]);
    const pending=assert.rejects(adminService({db:{connect:async()=>writer=await db.connect()}}).moderateJob(claims(admin),j.job_id,approve),e=>e.code==='JOB_NOT_MODERATABLE');
    await waitLock(()=>writer);await blocker.query("UPDATE job_posts SET status='EXPIRED' WHERE job_id=$1",[j.job_id]);await blocker.query('COMMIT');await pending;
    const row=await detail(j.job_id);assert.equal(row.status,'EXPIRED');assert.equal(row.moderation_status,'PENDING');assert.equal(row.moderated_at,null);
  } finally {await blocker.query('ROLLBACK');blocker.release();}
});
test('D15B employer edit waits for approval then resets PENDING, with no stale public visibility',async()=>{
  const j=await create(),blocker=await db.connect();let writer;
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM job_posts WHERE job_id=$1 FOR UPDATE',[j.job_id]);
    const service=adminService({db:{connect:async()=>writer=await db.connect()}}),moderating=service.moderateJob(claims(admin),j.job_id,approve);
    await waitLock(()=>writer);
    const editing=request('/api/jobs/'+j.job_id,{actor:owner,method:'PATCH',body:{title:j.title+' sau duyệt'}});
    await blocker.query('COMMIT');await moderating;assert.equal((await editing).status,200);
    const row=await detail(j.job_id);assert.equal(row.moderation_status,'PENDING');assert.equal(row.moderated_at,null);assert.equal((await request('/api/jobs/'+j.job_id,{actor:null})).status,404);
  }finally{await blocker.query('ROLLBACK');blocker.release();}
});
test('D15B admin return-to is internal and role-specific',async()=>{
  const {safeReturnTo}=await import('../../frontend/src/auth/returnTo.js');assert.equal(safeReturnTo('/admin/jobs','ADMIN'),'/admin/jobs');for(const role of ['STUDENT','EMPLOYER'])assert.equal(safeReturnTo('/admin/jobs',role),null);assert.equal(safeReturnTo('/admin/jobs?bypass=true','ADMIN'),null);
});
test('D15B approval clock is checked after waiting for job lock, not when transaction began',async()=>{
  const j=await create({schedule_type:'ONE_TIME',schedule_start_date:null,time_slots:[{start_at:'2099-01-01T08:00:00Z',end_at:'2099-01-01T09:00:00Z'}]});
  const starts=Date.now()+1200;await db.query('UPDATE job_time_slots SET start_at=$2,end_at=$3 WHERE job_id=$1',[j.job_id,new Date(starts),new Date(starts+3600000)]);
  const blocker=await db.connect();let writer;
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM job_posts WHERE job_id=$1 FOR UPDATE',[j.job_id]);
    const pending=assert.rejects(adminService({db:{connect:async()=>writer=await db.connect()}}).moderateJob(claims(admin),j.job_id,approve),e=>e.code==='JOB_NOT_MODERATABLE');
    await waitLock(()=>writer);await new Promise(resolve=>setTimeout(resolve,Math.max(0,starts-Date.now()+50)));await blocker.query('COMMIT');await pending;
    assert.equal((await detail(j.job_id)).moderation_status,'PENDING');
  }finally{await blocker.query('ROLLBACK');blocker.release();}
});
test('D15B current admin lock/stale token and GET bodies are rejected by actual HTTP routes',async()=>{
  const j=await create(),actor=await user('ADMIN');
  await db.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[actor.user_id]);
  assert.equal((await decide(j.job_id,approve,actor)).body.error.code,'INVALID_TOKEN');
  await db.query("UPDATE users SET account_status='LOCKED',locked_by=$2,locked_at=clock_timestamp(),lock_reason='Fixture' WHERE user_id=$1",[actor.user_id,admin.user_id]);
  for(const path of ['/api/admin/jobs','/api/admin/jobs/'+j.job_id])assert.equal((await request(path,{actor})).body.error.code,'ACCOUNT_LOCKED');
  const http=require('node:http');
  for(const path of ['/api/admin/jobs','/api/admin/jobs/'+j.job_id,'/api/jobs/'+j.job_id]) {
    const res=await new Promise((resolve,reject)=>{const req=http.request(base+path,{method:'GET',headers:{Authorization:'Bearer '+signToken(admin,SECRET),'Content-Length':'2','Content-Type':'application/json'}},r=>{let data='';r.on('data',c=>data+=c);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(data)}));});req.on('error',reject);req.end('{}');});
    assert.equal(res.status,400);assert.equal(res.body.error.code,'INVALID_QUERY');
  }
  assert.equal((await detail(j.job_id)).moderation_status,'PENDING');
});
