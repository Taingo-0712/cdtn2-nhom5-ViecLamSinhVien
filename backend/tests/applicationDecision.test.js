'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {once}=require('node:events');
const {openApplicationFixture}=require('./helpers/applicationFixture');
const {applicationService}=require('../src/services/applicationService');
let f,server,base,other;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function patch(id,body={status:'APPROVED'},actor=f.owner,options={}) {
  const response=await fetch(base+`/api/applications/${id}/status`,{method:'PATCH',headers:{'Content-Type':'application/json',...(actor?{Authorization:'Bearer '+f.token(actor)}:{})},body:JSON.stringify(body),...options});
  return {status:response.status,body:await response.json()};
}
async function state(id) {
  return {row:(await f.db.query('SELECT * FROM applications WHERE application_id=$1',[id])).rows[0],
    slots:(await f.db.query('SELECT * FROM application_selected_slots WHERE application_id=$1 ORDER BY job_slot_id',[id])).rows,
    notifications:(await f.db.query('SELECT * FROM notifications WHERE application_id=$1 ORDER BY notification_id',[id])).rows};
}
async function lockUser(id) {await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='D10 fixture' WHERE user_id=$1",[id,f.admin.user_id]);}
async function unlockUser(id) {await f.db.query("UPDATE users SET account_status='ACTIVE',locked_at=NULL,locked_by=NULL,lock_reason=NULL WHERE user_id=$1",[id]);}
async function history({type='ONE_TIME',offsets=[-86400000,86400000],start='2000-01-01',end=null,slots,status='RECRUITING'}={}) {
  const now=Date.now();
  const job=await f.job('D10 decision fixture',{type,status,start,end,slots:slots??(type===null?[]:offsets.map(offset=>({start_at:new Date(now+offset),end_at:new Date(now+offset+3600000)})))});
  const row=(await f.db.query('INSERT INTO applications(job_id,student_id,applied_at) VALUES($1,$2,$3) RETURNING *',[job,f.a.user_id,new Date(now-864000000)])).rows[0];
  for(const id of await f.slots(job))await f.db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[row.application_id,id]);
  return row;
}
// Instrument boundaries only; every query/result/lock remains real PostgreSQL.
function boundaryDb(match,work) {return {async connect(){const c=await f.db.connect();return {release:()=>c.release(),async query(sql,params){if(match(sql))await work(c);return c.query(sql,params);}};}};}
before(async()=>{
  f=await openApplicationFixture();
  other=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE','EMPLOYER') RETURNING *",['d10-'+Date.now()+'@example.invalid'])).rows[0];
  await f.db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D10 other')",[other.user_id]);
  server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{try{if(server)await new Promise(r=>server.close(r));}finally{if(f){if(other){await f.db.query('DELETE FROM employer_profiles WHERE user_id=$1',[other.user_id]);await f.db.query('DELETE FROM users WHERE user_id=$1',[other.user_id]);}await f.close();}}});

test('D10 D08 submission -> real HTTP approval -> one notification to the student, safe D09 DTO, job/slots unchanged',async()=>{
  const service=applicationService({db:f.db,cvStorage:f.storage});
  const a=(await service.apply(claims(f.a),f.ids.all,await f.slots(f.ids.all))).data,before=await state(a.application_id);
  const job=(await f.db.query('SELECT * FROM job_posts WHERE job_id=$1',[a.job_id])).rows[0];
  const r=await patch(a.application_id);assert.equal(r.status,200);assert.equal(r.body.data.status,'APPROVED');assert.equal(r.body.data.cv,null);
  const after=await state(a.application_id);assert.deepEqual(after.slots,before.slots);assert.equal(after.notifications.length,1);
  assert.equal(after.notifications[0].recipient_id,f.a.user_id);assert.equal(after.notifications[0].application_id,a.application_id);assert.match(after.notifications[0].message,/đã được duyệt/);
  assert.equal(after.notifications[0].created_at.toISOString(),after.row.decided_at.toISOString());
  assert.deepEqual((await f.db.query('SELECT * FROM job_posts WHERE job_id=$1',[a.job_id])).rows[0],job);
  assert.doesNotMatch(JSON.stringify(r.body),/storage_key|password_hash|token_version/);
  const again=await patch(a.application_id);assert.equal(again.body.error.code,'APPLICATION_ALREADY_DECIDED');assert.deepEqual(await state(a.application_id),after);
});
test('D10 reject pending, reject locked student allowed, no duplicate notification',async()=>{
  const a=await history({offsets:[86400000]});
  await lockUser(f.a.user_id);
  try {const r=await patch(a.application_id,{status:'REJECTED'});assert.equal(r.status,200);assert.equal(r.body.data.status,'REJECTED');}
  finally {await unlockUser(f.a.user_id);}
  const s=await state(a.application_id);assert.equal(s.notifications.length,1);assert.match(s.notifications[0].message,/bị từ chối/);assert.ok(s.row.decided_at);
  assert.equal((await patch(a.application_id)).body.error.code,'APPLICATION_ALREADY_DECIDED');assert.deepEqual(await state(a.application_id),s);
});
test('D10 auth/roles/ownership/actor lock and stale JWT leave application and notifications untouched',async()=>{
  const a=await history(),before=await state(a.application_id);
  for(const [actor,code] of [[null,'AUTH_REQUIRED'],[f.a,'ROLE_FORBIDDEN'],[f.admin,'ROLE_FORBIDDEN'],[other,'RESOURCE_FORBIDDEN'],[{...f.owner,token_version:f.owner.token_version+1},'INVALID_TOKEN']])assert.equal((await patch(a.application_id,undefined,actor)).body.error.code,code);
  await lockUser(f.owner.user_id);
  try{assert.equal((await patch(a.application_id)).body.error.code,'ACCOUNT_LOCKED');}finally{await unlockUser(f.owner.user_id);}
  assert.deepEqual(await state(a.application_id),before);
});
test('D10 strict ID/query/JSON/media/allowlist/status/late flag validation',async()=>{
  const a=await history();
  for(const [body,code] of [[{},'EMPTY_PATCH'],[{status:'PENDING'},'VALIDATION_ERROR'],[{status:'APPROVED',confirm_late_approval:'true'},'VALIDATION_ERROR'],[{status:'APPROVED',confirm_late_approval:null},'VALIDATION_ERROR'],[{status:'REJECTED',confirm_late_approval:false},'VALIDATION_ERROR'],[{status:'APPROVED',student_id:f.b.user_id},'FIELD_NOT_ALLOWED'],[[],'VALIDATION_ERROR']])assert.equal((await patch(a.application_id,body)).body.error.code,code);
  for(const id of ['0','01','abc','9223372036854775808'])assert.equal((await patch(id)).body.error.code,'INVALID_ID');
  assert.equal((await patch('9223372036854775807')).body.error.code,'APPLICATION_NOT_FOUND');
  assert.equal((await patch(a.application_id+'?x=1')).body.error.code,'NOT_FOUND');
  const url=base+`/api/applications/${a.application_id}/status`;
  for(const [suffix,headers,body,code] of [['?x=1',{'Content-Type':'application/json'},'{}','INVALID_QUERY'],['',{'Content-Type':'text/plain'},'{}','UNSUPPORTED_MEDIA_TYPE'],['',{'Content-Type':'application/json'},'{','VALIDATION_ERROR']]) {
    const r=await fetch(url+suffix,{method:'PATCH',headers:{Authorization:'Bearer '+f.token(f.owner),...headers},body});assert.equal((await r.json()).error.code,code);
  }
  assert.equal((await state(a.application_id)).notifications.length,0);
});
test('D10 late ONE_TIME no/false confirmation mutates nothing; confirm preserves past slots and decided_at effects',async()=>{
  const a=await history(),before=await state(a.application_id);
  for(const body of [{status:'APPROVED'},{status:'APPROVED',confirm_late_approval:false}]) {
    const r=await patch(a.application_id,body);assert.equal(r.status,409);assert.equal(r.body.error.code,'LATE_APPROVAL_CONFIRMATION_REQUIRED');assert.equal(r.body.error.details.length,1);assert.deepEqual(await state(a.application_id),before);
  }
  const r=await patch(a.application_id,{status:'APPROVED',confirm_late_approval:true});assert.equal(r.status,200);
  assert.deepEqual(r.body.data.selected_slots.map(s=>s.approval_effect),['PASSED_BEFORE_APPROVAL','EFFECTIVE']);
  const s=await state(a.application_id);assert.deepEqual(s.slots,before.slots);assert.equal(s.notifications.length,1);
});
test('D10 past selected shifts expire atomically even if job has another future unselected shift',async()=>{
  const a=await history({offsets:[-10000,86400000]});
  await f.db.query('DELETE FROM application_selected_slots WHERE application_id=$1 AND job_slot_id=(SELECT max(job_slot_id) FROM job_time_slots WHERE job_id=$2)',[a.application_id,a.job_id]);
  const slots=(await state(a.application_id)).slots;
  assert.equal((await patch(a.application_id,{status:'APPROVED',confirm_late_approval:true})).body.error.code,'APPLICATION_EXPIRED');
  const s=await state(a.application_id);assert.equal(s.row.status,'JOB_EXPIRED');assert.equal(s.row.decided_at,null);assert.deepEqual(s.slots,slots);assert.equal(s.notifications.length,1);assert.match(s.notifications[0].message,/hết hạn/);
  assert.equal((await f.db.query('SELECT status FROM job_posts WHERE job_id=$1',[a.job_id])).rows[0].status,'RECRUITING');
  await patch(a.application_id);assert.deepEqual(await state(a.application_id),s);
});
test('D10 weekly bounded/unbounded/overnight and future first occurrence use VN occurrence starts',async()=>{
  const slot={day_of_week:7,start_time:'22:00',end_time:'02:00'};
  for(const end of [null,'2099-12-31']) {
    const a=await history({type:'WEEKLY',slots:[slot],end});
    assert.equal((await patch(a.application_id)).body.error.code,'LATE_APPROVAL_CONFIRMATION_REQUIRED');
    const r=await patch(a.application_id,{status:'APPROVED',confirm_late_approval:true});assert.equal(r.status,200);assert.equal(r.body.data.selected_slots[0].end_time,'02:00');
  }
  const future=await history({type:'WEEKLY',slots:[slot],start:'2099-01-01'});assert.equal((await patch(future.application_id)).status,200);
  const past=await history({type:'WEEKLY',slots:[slot],end:'2000-01-02'});assert.equal((await patch(past.application_id)).body.error.code,'APPLICATION_EXPIRED');
});
test('D10 legacy without slots permits explicit decisions without inferring work_time',async()=>{
  for(const status of ['APPROVED','REJECTED']){const a=await history({type:null});const r=await patch(a.application_id,{status});assert.equal(r.status,200);assert.deepEqual(r.body.data.selected_slots,[]);}
});
test('D10 locked student blocks new approval; job terminal and decided states reject without notifications',async()=>{
  const a=await history({offsets:[86400000]}),before=await state(a.application_id);
  await lockUser(f.a.user_id);
  try{const r=await patch(a.application_id);assert.equal(r.status,403);assert.equal(r.body.error.code,'ACCOUNT_LOCKED');assert.equal(r.body.error.details[0].field,'student_id');}finally{await unlockUser(f.a.user_id);}
  assert.deepEqual(await state(a.application_id),before);
  for(const status of ['FILLED','COMPLETED','EXPIRED','CANCELLED']) {
    await f.db.query("UPDATE job_posts SET status=$2::varchar,completed_at=CASE WHEN $2::varchar='COMPLETED' THEN now() END,cancelled_at=CASE WHEN $2::varchar='CANCELLED' THEN now() END,cancel_reason=CASE WHEN $2::varchar='CANCELLED' THEN 'D10 fixture cancellation' END WHERE job_id=$1",[a.job_id,status]);
    for(const decision of ['APPROVED','REJECTED'])assert.equal((await patch(a.application_id,{status:decision})).body.error.code,'JOB_NOT_RECRUITING');
  }
  assert.deepEqual(await state(a.application_id),before);
});
test('D10 concurrent approve/reject commit exactly one decision and notification',async()=>{
  const a=await history({offsets:[86400000]});
  const results=await Promise.all([patch(a.application_id),patch(a.application_id,{status:'REJECTED'})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const s=await state(a.application_id);assert.equal(s.notifications.length,1);assert.equal(s.row.status,results.find(r=>r.status===200).body.data.status);
});
test('D10 SQL notification failure rolls back approval, rejection and expiry including decision timestamp',async()=>{
  const db=boundaryDb(sql=>sql.startsWith('INSERT INTO notifications'),c=>c.query('SELECT 1/0'));
  for(const [status,offsets] of [['APPROVED',[86400000]],['REJECTED',[86400000]],['APPROVED',[-86400000]]]) {
    const a=await history({offsets}),before=await state(a.application_id);
    await assert.rejects(applicationService({db}).decide(claims(f.owner),a.application_id,{status}),e=>e.code==='22012');
    assert.deepEqual(await state(a.application_id),before);
  }
});
test('D10 rechecks actor version/role/lock and student lock after waiting for user locks',async()=>{
  for(const target of ['version','role','actorLock','studentLock']) {
    const a=await history({offsets:[86400000]}),c=await f.db.connect();let started,release;
    const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r);
    await c.query('BEGIN');
    const uid=target==='studentLock'?f.a.user_id:f.owner.user_id;
    await c.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE',[uid]);
    const db=boundaryDb(sql=>sql.includes('ORDER BY user_id FOR NO KEY UPDATE'),async()=>{started();await gate;});
    const result=applicationService({db}).decide(claims(f.owner),a.application_id,{status:'APPROVED'}).then(()=>null,e=>e);
    try {
      await ready;
      if(target==='version')await c.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[uid]);
      else if(target==='role')await c.query("UPDATE users SET role='ADMIN' WHERE user_id=$1",[uid]);
      else await c.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='D10 fixture race' WHERE user_id=$1",[uid,f.admin.user_id]);
      release();await c.query('COMMIT');
      assert.equal((await result).code,['version','role'].includes(target)?'INVALID_TOKEN':'ACCOUNT_LOCKED');assert.equal((await state(a.application_id)).notifications.length,0);
    }finally{release();await c.query('ROLLBACK');c.release();await result;await f.db.query("UPDATE users SET role=$2,account_status='ACTIVE',token_version=$3,locked_at=NULL,locked_by=NULL,lock_reason=NULL WHERE user_id=$1",[uid,target==='studentLock'?'STUDENT':'EMPLOYER',target==='studentLock'?f.a.token_version:f.owner.token_version]);}
  }
});
test('D10 rechecks job and application after worker-equivalent locks; no duplicate expiry or cancellation notification',async()=>{
  for(const event of ['expire','cancel','close']) {
    const a=await history({offsets:[86400000]}),c=await f.db.connect();let started,release;const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r);
    await c.query('BEGIN');await c.query('SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',[a.job_id]);
    const db=boundaryDb(sql=>sql.includes('FOR UPDATE OF j'),async()=>{started();await gate;});
    const result=applicationService({db}).decide(claims(f.owner),a.application_id,{status:'APPROVED'}).then(()=>null,e=>e);
    try {
      await ready;
      if(event==='close')await c.query("UPDATE job_posts SET status='FILLED' WHERE job_id=$1",[a.job_id]);
      else {
        await c.query('SELECT application_id FROM applications WHERE application_id=$1 FOR UPDATE',[a.application_id]);
        await c.query('UPDATE applications SET status=$2,status_before_cancel=$3 WHERE application_id=$1',[a.application_id,event==='expire'?'JOB_EXPIRED':'JOB_CANCELLED',event==='cancel'?'PENDING':null]);
        await c.query("INSERT INTO notifications(application_id,recipient_id,message) VALUES($1,$2,'D12 equivalent fixture event')",[a.application_id,f.a.user_id]);
      }
      release();await c.query('COMMIT');const error=await result;
      assert.equal(error.code,event==='close'?'JOB_NOT_RECRUITING':event==='expire'?'APPLICATION_EXPIRED':'APPLICATION_ALREADY_DECIDED');assert.equal((await state(a.application_id)).notifications.length,event==='close'?0:1);
    }finally{release();await c.query('ROLLBACK');c.release();}
  }
});
test('D10 uses wall clock after locks: a shift starts while waiting and requires late confirmation or expires',async()=>{
  for(const future of [false,true]) {
    const a=await history({offsets:future?[1000,86400000]:[1000]}),c=await f.db.connect();let started;const ready=new Promise(r=>started=r);
    const first=(await f.db.query('SELECT min(start_at) AS first FROM job_time_slots WHERE job_id=$1',[a.job_id])).rows[0].first;
    await c.query('BEGIN');await c.query('SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',[a.job_id]);
    const db=boundaryDb(sql=>sql.includes('FOR UPDATE OF j'),async()=>started());
    const result=applicationService({db}).decide(claims(f.owner),a.application_id,{status:'APPROVED'}).then(()=>null,e=>e);
    try {
      await ready;await new Promise(r=>setTimeout(r,Math.max(0,first.getTime()-Date.now()+100)));
      await c.query('COMMIT');assert.equal((await result).code,future?'LATE_APPROVAL_CONFIRMATION_REQUIRED':'APPLICATION_EXPIRED');
    }finally{await c.query('ROLLBACK');c.release();}
    const s=await state(a.application_id);assert.equal(s.row.status,future?'PENDING':'JOB_EXPIRED');assert.equal(s.notifications.length,future?0:1);
  }
});
