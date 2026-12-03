'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {openLifecycleFixture}=require('./helpers/lifecycleFixture');
const {workflowService}=require('../src/services/workflowService');
const {applicationService}=require('../src/services/applicationService');
const {startJobLifecycleWorker}=require('../src/workers/jobLifecycleWorker');
const {lifecycleBounds}=require('../src/services/scheduleRules');
const {pdfBytes}=require('./helpers/applicationFixture');
let f,server,base;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
const at=time=>workflowService({db:f.db,clock:async()=>new Date(time)});
const real=()=>workflowService({db:f.db});
async function patch(id,body,actor=f.owner,options={}) {
  const r=await fetch(base+`/api/jobs/${id}/status`,{method:'PATCH',headers:{'Content-Type':'application/json',...(actor?{Authorization:'Bearer '+f.token(actor)}:{})},body:JSON.stringify(body),...options});
  return {status:r.status,body:await r.json()};
}
async function get(url,actor=f.a) {const r=await fetch(base+url,{headers:{Authorization:'Bearer '+f.token(actor)}});return {status:r.status,body:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.arrayBuffer()};}
async function state(id) {
  return {job:(await f.db.query('SELECT * FROM job_posts WHERE job_id=$1',[id])).rows[0],
    apps:(await f.db.query('SELECT * FROM applications WHERE job_id=$1 ORDER BY application_id',[id])).rows,
    slots:(await f.db.query('SELECT * FROM application_selected_slots WHERE application_id IN(SELECT application_id FROM applications WHERE job_id=$1) ORDER BY application_id,job_slot_id',[id])).rows,
    notifications:(await f.db.query('SELECT * FROM notifications WHERE application_id IN(SELECT application_id FROM applications WHERE job_id=$1) ORDER BY notification_id',[id])).rows};
}
async function scenario({statuses=[],type='ONE_TIME',slots=[{start_at:'2099-01-04T22:00+07:00',end_at:'2099-01-05T02:00+07:00'}],start='2099-01-01',end=null,status='RECRUITING',moderation='APPROVED'}={}) {
  const id=await f.job('D12 vòng đời fixture',{type,slots:type===null?[]:slots,start,end,status,moderation});
  const ids=await f.slots(id),apps=[];
  for(const [i,s] of statuses.entries()) {
    const row=(await f.db.query('INSERT INTO applications(job_id,student_id,status,decided_at) VALUES($1,$2,$3,$4) RETURNING *',[id,f.students[i].user_id,s,['APPROVED','REJECTED'].includes(s)?new Date():null])).rows[0];
    for(const sid of ids)await f.db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[row.application_id,sid]);
    apps.push(row);
  }
  return {id,ids,apps};
}
function boundaryDb(match,work) {return {query:(...args)=>f.db.query(...args),async connect(){const c=await f.db.connect();return {release:()=>c.release(),async query(sql,params){if(match(sql,params))await work(c,params);return c.query(sql,params);}};}};}
async function locked(user,work) {
  await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='D12 fixture' WHERE user_id=$1",[user.user_id,f.admin.user_id]);
  try{return await work();}finally{await f.db.query("UPDATE users SET account_status='ACTIVE',locked_at=NULL,locked_by=NULL,lock_reason=NULL WHERE user_id=$1",[user.user_id]);}
}
before(async()=>{f=await openLifecycleFixture();server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(async()=>{try{if(server)await new Promise(r=>server.close(r));}finally{if(f)await f.close();}});

test('D12 HTTP manual close keeps decisions/slots, stops D08 submission, explicit completion and D11 reads',async()=>{
  const s=await scenario({statuses:['APPROVED','REJECTED']}),old=await state(s.id);
  const r=await patch(s.id,{status:'FILLED'});assert.equal(r.status,200);assert.equal(r.body.data.status,'FILLED');
  assert.deepEqual(Object.keys(r.body.data).sort(),['job_id','status','completed_at','cancelled_at','cancel_reason','updated_at'].sort());assert.match(r.body.data.updated_at,/Z$/);
  assert.equal(r.body.data.completed_at,null);const closed=await state(s.id);assert.deepEqual(closed.apps,old.apps);assert.deepEqual(closed.slots,old.slots);assert.deepEqual(closed.notifications,[]);
  const form=new FormData();form.append('selected_slot_ids',JSON.stringify(s.ids));
  const submit=await fetch(base+`/api/jobs/${s.id}/applications`,{method:'POST',headers:{Authorization:'Bearer '+f.token(f.students[2])},body:form});assert.equal((await submit.json()).error.code,'JOB_NOT_RECRUITING');
  const d=(await get('/api/applications/'+s.apps[0].application_id)).body.data;assert.equal(d.status,'APPROVED');assert.equal(d.job.status,'FILLED');
  assert.equal((await patch(s.id,{status:'COMPLETED'})).status,200);const done=await state(s.id);assert.ok(done.job.completed_at);assert.deepEqual(done.apps,old.apps);
  assert.equal((await get('/api/applications/'+s.apps[0].application_id)).body.data.job.status,'COMPLETED');
  for(const status of ['FILLED','COMPLETED','CANCELLED'])assert.equal((await patch(s.id,{status,cancel_reason:undefined})).body.error.code,'INVALID_JOB_TRANSITION');
  assert.deepEqual(await state(s.id),done);
});

test('D12 manual close prioritizes PENDING, needs APPROVED; completion rejects RECRUITING, no mutation',async()=>{
  for(const statuses of [[],['PENDING'],['REJECTED'],['APPROVED','PENDING']]) {
    const s=await scenario({statuses}),before=await state(s.id);
    assert.equal((await patch(s.id,{status:'FILLED'})).body.error.code,statuses.includes('PENDING')?'PENDING_APPLICATIONS_EXIST':'NO_APPROVED_APPLICATION');
    assert.equal((await patch(s.id,{status:'COMPLETED'})).body.error.code,'INVALID_JOB_TRANSITION');assert.deepEqual(await state(s.id),before);
  }
});

test('D12 HTTP authentication, role, ownership, LOCKED, version, ID and strict JSON validation',async()=>{
  const s=await scenario(),before=await state(s.id);
  for(const [actor,code] of [[null,'AUTH_REQUIRED'],[f.a,'ROLE_FORBIDDEN'],[f.admin,'ROLE_FORBIDDEN'],[{...f.owner,token_version:99},'INVALID_TOKEN']])assert.equal((await patch(s.id,{status:'CANCELLED'},actor)).body.error.code,code);
  const other=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE','EMPLOYER') RETURNING *",['d12-other-'+Date.now()+'@example.invalid'])).rows[0];
  await f.db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D12 other employer')",[other.user_id]);
  try {assert.equal((await patch(s.id,{status:'CANCELLED'},other)).body.error.code,'RESOURCE_FORBIDDEN');}
  finally {await f.db.query('DELETE FROM employer_profiles WHERE user_id=$1',[other.user_id]);await f.db.query('DELETE FROM users WHERE user_id=$1',[other.user_id]);}
  await locked(f.owner,async()=>assert.equal((await patch(s.id,{status:'CANCELLED'})).body.error.code,'ACCOUNT_LOCKED'));
  for(const body of [{},[],null,{status:'RECRUITING'},{status:'EXPIRED'},{status:'FILLED',employer_id:f.owner.user_id},{status:'CANCELLED',cancel_reason:17},{status:'FILLED',cancel_reason:null},{status:'CANCELLED',cancel_reason:'x'.repeat(1001)}])assert.equal((await patch(s.id,body)).body.error.code,'VALIDATION_ERROR');
  for(const id of ['0','01','abc','9223372036854775808'])assert.equal((await patch(id,{status:'FILLED'})).body.error.code,'INVALID_ID');
  assert.equal((await patch('9223372036854775807',{status:'FILLED'})).body.error.code,'JOB_NOT_FOUND');
  const url=base+`/api/jobs/${s.id}/status`;
  for(const [suffix,type,body,code] of [['?x=1','application/json','{}','INVALID_QUERY'],['','text/plain','{}','UNSUPPORTED_MEDIA_TYPE'],['','application/json','{','VALIDATION_ERROR']]) {
    const r=await fetch(url+suffix,{method:'PATCH',headers:{Authorization:'Bearer '+f.token(f.owner),'Content-Type':type},body});assert.equal((await r.json()).error.code,code);
  }
  assert.deepEqual(await state(s.id),before);
});

test('D12 cancellation of all four application states preserves decided_at/CV/selected slots, atomic notifications and D11 history',async()=>{
  const s=await scenario({statuses:['PENDING','APPROVED','REJECTED','JOB_EXPIRED']});
  const key=await f.storage.save({buffer:pdfBytes('D12 history'),mimetype:'application/pdf',originalname:'history.pdf'});
  await f.db.query("UPDATE applications SET cv_storage_key=$2,cv_original_name='history.pdf',cv_mime_type='application/pdf',cv_size_bytes=$3 WHERE application_id=$1",[s.apps[1].application_id,key,pdfBytes('D12 history').length]);
  const before=await state(s.id),reason='Sự kiện bị hủy.\nGiữ nguyên lý do <script>không chạy</script>.';
  for(const cancel_reason of [undefined,null,'  '])assert.equal((await patch(s.id,{status:'CANCELLED',cancel_reason})).body.error.code,'CANCEL_REASON_REQUIRED');
  assert.deepEqual(await state(s.id),before);
  const r=await patch(s.id,{status:'CANCELLED',cancel_reason:'  '+reason+'  '});assert.equal(r.status,200);assert.equal(r.body.data.cancel_reason,reason);assert.ok(r.body.data.cancelled_at);
  const after=await state(s.id);assert.equal(after.apps.length,4);assert.equal(after.notifications.length,4);assert.deepEqual(after.slots,before.slots);
  for(const [i,row] of after.apps.entries()) {
    assert.deepEqual(row,{...before.apps[i],status:'JOB_CANCELLED',status_before_cancel:before.apps[i].status});
    assert.equal(after.notifications[i].recipient_id,row.student_id);assert.equal(after.notifications[i].application_id,row.application_id);assert.ok(after.notifications[i].message.endsWith(reason));
    assert.equal(after.notifications[i].created_at.toISOString(),after.job.cancelled_at.toISOString());
    const d=(await get('/api/applications/'+row.application_id,f.students[i])).body.data;
    assert.equal(d.status,'JOB_CANCELLED');assert.equal(d.status_before_cancel,before.apps[i].status);assert.equal(d.job.status,'CANCELLED');assert.equal(d.job.cancel_reason,reason);
  }
  const cv=await get('/api/applications/'+s.apps[1].application_id+'/cv',f.b);assert.equal(cv.status,200);assert.deepEqual(Buffer.from(cv.body),pdfBytes('D12 history'));
  const list=(await get('/api/student/applications?status=JOB_CANCELLED')).body.data;assert(list.some(a=>a.application_id===s.apps[0].application_id&&a.job.cancel_reason===reason));
  assert.equal((await get('/api/applications/'+s.apps[0].application_id,f.b)).body.error.code,'RESOURCE_FORBIDDEN');
  await locked(f.owner,async()=>{assert.equal((await get('/api/jobs/'+s.id)).body.data.cancel_reason,reason);assert.equal((await get('/api/applications/'+s.apps[0].application_id)).body.data.job.status,'CANCELLED');});
  assert.equal((await patch(s.id,{status:'CANCELLED',cancel_reason:reason})).body.error.code,'INVALID_JOB_TRANSITION');assert.deepEqual(await state(s.id),after);
});

test('D12 empty RECRUITING/FILLED cancellation, optional trimmed reason, terminal and legacy guards',async()=>{
  for(const status of ['RECRUITING','FILLED']) {
    const s=await scenario({status});assert.equal((await patch(s.id,{status:'CANCELLED'})).status,200);const row=(await state(s.id)).job;assert.equal(row.cancel_reason,null);assert.ok(row.cancelled_at);
  }
  const s=await scenario();assert.equal((await patch(s.id,{status:'CANCELLED',cancel_reason:'  lý do  '})).body.data.cancel_reason,'lý do');
  const legacy=await scenario({type:null}),before=await state(legacy.id);
  assert.equal((await patch(legacy.id,{status:'CANCELLED'})).body.error.code,'JOB_CANCEL_WINDOW_UNDETERMINED');assert.deepEqual(await state(legacy.id),before);
  const expired=await scenario({slots:[{start_at:'2000-01-01T18:00+07:00',end_at:'2000-01-01T20:00+07:00'}]});await real().reconcile(expired.id);
  assert.equal((await patch(expired.id,{status:'CANCELLED'})).body.error.code,'INVALID_JOB_TRANSITION');
});

test('D12 cancellation Vietnam midnight, not first start hour; WEEKLY actual first occurrence',async()=>{
  const s=await scenario(),before=await state(s.id);
  for(const time of ['2099-01-04T00:00+07:00','2099-01-04T21:59+07:00'])await assert.rejects(at(time).changeStatus(claims(f.owner),s.id,{status:'CANCELLED'}),e=>e.code==='JOB_CANCEL_WINDOW_CLOSED');
  assert.deepEqual(await state(s.id),before);
  await at('2099-01-03T23:59:59.999+07:00').changeStatus(claims(f.owner),s.id,{status:'CANCELLED'});assert.equal((await state(s.id)).job.status,'CANCELLED');
  const weekly=await scenario({type:'WEEKLY',start:'2099-01-01',end:'2099-01-31',slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}]});
  // 2099-01-01 is Thursday; the actual first Sunday is January 4.
  await at('2099-01-02T00:00+07:00').changeStatus(claims(f.owner),weekly.id,{status:'CANCELLED'});assert.equal((await state(weekly.id)).job.status,'CANCELLED');
});

test('D12 notification insert failure after first recipient rolls back job, every application and history',async()=>{
  const s=await scenario({statuses:['PENDING','APPROVED','REJECTED','JOB_EXPIRED']}),before=await state(s.id);let writes=0;
  const db=boundaryDb(sql=>sql.startsWith('INSERT INTO notifications'),async c=>{if(++writes===2)await c.query('INSERT INTO notifications(application_id,recipient_id,message) VALUES(0,0,\'\')');});
  await assert.rejects(workflowService({db}).changeStatus(claims(f.owner),s.id,{status:'CANCELLED',cancel_reason:'Rollback D12'}));assert.equal(writes,2);assert.deepEqual(await state(s.id),before);
});

test('D12 worker expires selected application at start, job remains RECRUITING through later shifts; D08/D11 real HTTP',async()=>{
  const now=Date.now(),s=await scenario({statuses:['PENDING'],slots:[{start_at:new Date(now-3600000),end_at:new Date(now+3600000)},{start_at:new Date(now+86400000),end_at:new Date(now+90000000)}]});
  await f.db.query('DELETE FROM application_selected_slots WHERE application_id=$1 AND job_slot_id=$2',[s.apps[0].application_id,s.ids[1]]);
  await real().reconcile(s.id);const after=await state(s.id);assert.equal(after.job.status,'RECRUITING');assert.equal(after.apps[0].status,'JOB_EXPIRED');assert.equal(after.apps[0].decided_at,null);assert.equal(after.notifications.length,1);
  const form=new FormData();form.append('selected_slot_ids',JSON.stringify([s.ids[1]]));
  const r=await fetch(base+`/api/jobs/${s.id}/applications`,{method:'POST',headers:{Authorization:'Bearer '+f.token(f.b)},body:form});assert.equal(r.status,201);
  assert.equal((await get('/api/applications/'+s.apps[0].application_id)).body.data.job.status,'RECRUITING');assert.equal((await get('/api/applications/'+s.apps[0].application_id)).body.data.status,'JOB_EXPIRED');
  const list=(await get('/api/student/applications?status=JOB_EXPIRED')).body;assert(list.data.some(a=>a.application_id===s.apps[0].application_id&&a.job.status==='RECRUITING'));
  await real().reconcile(s.id);assert.equal((await state(s.id)).notifications.length,1);
});

test('D12 ONE_TIME exact start/end and overnight final shift; APPROVED -> FILLED, else EXPIRED, never COMPLETED',async()=>{
  for(const statuses of [['APPROVED','PENDING'],['REJECTED','PENDING'],[]]) {
    const s=await scenario({statuses});
    await at('2099-01-04T22:00+07:00').reconcile(s.id);let snap=await state(s.id);assert.equal(snap.job.status,'RECRUITING');assert.equal(snap.notifications.length,statuses.includes('PENDING')?1:0);
    await at('2099-01-05T01:59:59.999+07:00').reconcile(s.id);assert.equal((await state(s.id)).job.status,'RECRUITING');
    await at('2099-01-05T02:00+07:00').reconcile(s.id);snap=await state(s.id);assert.equal(snap.job.status,statuses.includes('APPROVED')?'FILLED':'EXPIRED');assert.equal(snap.job.completed_at,null);
    if(statuses.includes('REJECTED'))assert.equal(snap.apps[0].status,'REJECTED');
    assert.equal(snap.notifications.length,statuses.includes('APPROVED')?2:statuses.includes('PENDING')?1:0);
    await at('2099-02-01T00:00+07:00').reconcile(s.id);assert.deepEqual(await state(s.id),snap);
    if(statuses.length) {const d=(await get('/api/applications/'+s.apps[0].application_id)).body.data;assert.equal(d.status,statuses[0]);assert.equal(d.job.status,snap.job.status);}
    assert.equal((await get('/api/jobs/'+s.id)).body.data.status,snap.job.status);
    assert((await get('/api/jobs?status='+snap.job.status)).body.data.some(job=>job.job_id===s.id));
    assert(!(await get('/api/jobs')).body.data.some(job=>job.job_id===s.id));
  }
});

test('D12 finite WEEKLY real final occurrence, Sunday -> Monday, end date with no shift, indefinite/legacy unchanged',async()=>{
  const slots=[{day_of_week:7,start_time:'22:00',end_time:'02:00'}];
  const s=await scenario({type:'WEEKLY',start:'2099-01-01',end:'2099-01-05',slots,statuses:['PENDING']});
  await at('2099-01-04T21:59:59.999+07:00').reconcile(s.id);assert.equal((await state(s.id)).apps[0].status,'PENDING');
  await at('2099-01-04T22:00+07:00').reconcile(s.id);assert.equal((await state(s.id)).apps[0].status,'JOB_EXPIRED');
  await at('2099-01-05T01:59:59.999+07:00').reconcile(s.id);assert.equal((await state(s.id)).job.status,'RECRUITING');
  await at('2099-01-05T02:00+07:00').reconcile(s.id);assert.equal((await state(s.id)).job.status,'EXPIRED');
  const gap=await scenario({type:'WEEKLY',start:'2099-01-01',end:'2099-01-06',slots});await at('2099-01-05T02:00+07:00').reconcile(gap.id);assert.equal((await state(gap.id)).job.status,'EXPIRED');
  for(const options of [{type:'WEEKLY',start:'2000-01-01',slots},{type:null}]) {
    const infinite=await scenario({...options,statuses:['PENDING']}),before=await state(infinite.id);await at('2199-01-01T00:00Z').reconcile(infinite.id);assert.deepEqual(await state(infinite.id),before);
  }
  const bounds=lifecycleBounds({schedule_type:'WEEKLY',schedule_start_date:'2099-01-01',schedule_end_date:'2099-01-31',time_slots:slots});assert.equal(bounds.firstStart.toISOString(),'2099-01-04T15:00:00.000Z');
});

test('D12 startup catch-up and periodic worker on real PostgreSQL, locked employer/student and hidden moderation still expire',async()=>{
  const s=await scenario({statuses:['PENDING'],moderation:'PENDING'});let time='2099-01-04T22:00+07:00',errors=[];
  await locked(f.owner,()=>locked(f.a,async()=>{
    const worker=startJobLifecycleWorker({db:f.db,clock:async()=>new Date(time),intervalMs:20,onError:e=>errors.push(e)});
    try {
      await worker.ready;assert.equal((await state(s.id)).apps[0].status,'JOB_EXPIRED');assert.equal((await state(s.id)).job.status,'RECRUITING');
      time='2099-01-05T02:00+07:00';
      // Poll only the fixture DB; no system clock mutation or long sleeps.
      for(let i=0;i<100 && (await state(s.id)).job.status==='RECRUITING';i++)await new Promise(r=>setTimeout(r,10));
      assert.equal((await state(s.id)).job.status,'EXPIRED');assert.deepEqual(errors,[]);
    } finally {await worker.stop();}
  }));
  const snap=await state(s.id);await at('2099-01-06T00:00Z').sweep();assert.deepEqual(await state(s.id),snap);
});

test('D12 automatic finalization notification failure rolls back expiration and job, worker retry is idempotent',async()=>{
  const s=await scenario({statuses:['APPROVED','PENDING']}),before=await state(s.id);let writes=0;
  const db=boundaryDb(sql=>sql.startsWith('INSERT INTO notifications'),async c=>{if(++writes===2)await c.query("INSERT INTO notifications(application_id,recipient_id,message) VALUES(0,0,'')");});
  await assert.rejects(workflowService({db,clock:async()=>new Date('2099-01-05T02:00+07:00')}).reconcile(s.id));assert.deepEqual(await state(s.id),before);
  const service=at('2099-01-05T02:00+07:00');await Promise.all([service.reconcile(s.id),service.reconcile(s.id)]);const snap=await state(s.id);assert.equal(snap.job.status,'FILLED');assert.equal(snap.notifications.length,2);
  await service.reconcile(s.id);assert.deepEqual(await state(s.id),snap);
});

test('D12 two cancellations race, decision vs cancellation, application vs cancellation preserve consistent history',async()=>{
  const s=await scenario({statuses:['PENDING']});const results=await Promise.all([patch(s.id,{status:'CANCELLED',cancel_reason:'Một lý do'}),patch(s.id,{status:'CANCELLED',cancel_reason:'Một lý do'})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal((await state(s.id)).notifications.length,1);
  const d=await scenario({statuses:['PENDING']});const [decision,cancel]=await Promise.all([applicationService({db:f.db}).decide(claims(f.owner),d.apps[0].application_id,{status:'APPROVED'}).then(()=>200,e=>e.status),patch(d.id,{status:'CANCELLED',cancel_reason:'Tranh chấp duyệt'})]);
  assert.equal(cancel.status,200);const snap=await state(d.id);assert.equal(snap.apps[0].status,'JOB_CANCELLED');assert.equal(snap.apps[0].status_before_cancel,decision===200?'APPROVED':'PENDING');assert.equal(snap.notifications.length,decision===200?2:1);
  const a=await scenario();const [applied,cancelled]=await Promise.all([applicationService({db:f.db}).apply(claims(f.a),a.id,a.ids).then(()=>200,e=>e.status),patch(a.id,{status:'CANCELLED',cancel_reason:'Tranh chấp nộp'})]);assert.equal(cancelled.status,200);const end=await state(a.id);assert.equal(end.apps.length,applied===200?1:0);assert.equal(end.notifications.length,end.apps.length);assert(end.apps.every(row=>row.status==='JOB_CANCELLED'));
});

test('D12 worker race with decision and cancellation; locks never invert users after job',async()=>{
  const s=await scenario({statuses:['PENDING'],slots:[{start_at:new Date(Date.now()-3600000),end_at:new Date(Date.now()-1800000)}]});
  await Promise.all([real().reconcile(s.id),applicationService({db:f.db}).decide(claims(f.owner),s.apps[0].application_id,{status:'APPROVED'}).catch(e=>assert(['APPLICATION_EXPIRED','JOB_NOT_RECRUITING'].includes(e.code)))]);
  const snap=await state(s.id);assert.equal(snap.job.status,'EXPIRED');assert.equal(snap.apps[0].status,'JOB_EXPIRED');assert.equal(snap.notifications.length,1);
  const c=await scenario({statuses:['PENDING']});await Promise.all([real().reconcile(c.id),patch(c.id,{status:'CANCELLED',cancel_reason:'Worker và hủy'})]);assert.equal((await state(c.id)).apps[0].status,'JOB_CANCELLED');assert.equal((await state(c.id)).notifications.length,1);
});

test('D12 API-19 catches up elapsed schedule immediately even before next worker tick',async()=>{
  const s=await scenario({statuses:['PENDING'],slots:[{start_at:'2000-01-01T18:00+07:00',end_at:'2000-01-01T20:00+07:00'}]});
  assert.equal((await patch(s.id,{status:'FILLED'})).body.error.code,'INVALID_JOB_TRANSITION');const snap=await state(s.id);assert.equal(snap.job.status,'EXPIRED');assert.equal(snap.apps[0].status,'JOB_EXPIRED');assert.equal(snap.notifications.length,1);
});

test('D12 rechecks actor role/version/LOCKED under user lock; fresh schedule after waiting for job lock',async()=>{
  for(const [update,code] of [["role='STUDENT'",'INVALID_TOKEN'],['token_version=token_version+1','INVALID_TOKEN'],["account_status='LOCKED',locked_at=now(),locked_by="+f.admin.user_id+",lock_reason='race'",'ACCOUNT_LOCKED']]) {
    const s=await scenario(),before=await state(s.id);let changed=false;
    const db=boundaryDb(sql=>sql.includes('ORDER BY user_id FOR NO KEY UPDATE'),async()=>{if(!changed){changed=true;await f.db.query('UPDATE users SET '+update+' WHERE user_id=$1',[f.owner.user_id]);}});
    try{await assert.rejects(workflowService({db}).changeStatus(claims(f.owner),s.id,{status:'CANCELLED'}),e=>e.code===code);assert.deepEqual(await state(s.id),before);}
    finally {await f.db.query("UPDATE users SET role='EMPLOYER',token_version=$2,account_status='ACTIVE',locked_at=NULL,locked_by=NULL,lock_reason=NULL WHERE user_id=$1",[f.owner.user_id,f.owner.token_version]);}
  }
  const s=await scenario();let edited=false;
  const db=boundaryDb(sql=>sql==='SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',async()=>{if(!edited){edited=true;await f.db.query("UPDATE job_time_slots SET start_at='2000-01-01T18:00+07:00',end_at='2000-01-01T20:00+07:00' WHERE job_id=$1",[s.id]);}});
  await workflowService({db}).reconcile(s.id);assert.equal((await state(s.id)).job.status,'EXPIRED');
});

test('D12 bounded deadlock retry retains transaction atomicity and does not duplicate notifications',async()=>{
  const s=await scenario({statuses:['PENDING']});let tries=0;
  const db=boundaryDb(sql=>sql.startsWith('INSERT INTO notifications'),async()=>{if(++tries<3) {const e=Error('simulated deadlock boundary');e.code='40P01';throw e;}});
  await workflowService({db}).changeStatus(claims(f.owner),s.id,{status:'CANCELLED',cancel_reason:'Retry fixture'});assert.equal(tries,3);assert.equal((await state(s.id)).notifications.length,1);
  const bad=await scenario();let attempts=0;const unavailable=boundaryDb(sql=>sql==='SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',async()=>{attempts++;const e=Error();e.code='40P01';throw e;});
  await assert.rejects(workflowService({db:unavailable}).reconcile(bad.id));assert.equal(attempts,3);
});

test('D12 finite historical application without selections expires only at trusted final end',async()=>{
  const s=await scenario({statuses:['PENDING']});await f.db.query('DELETE FROM application_selected_slots WHERE application_id=$1',[s.apps[0].application_id]);
  await at('2099-01-04T22:00+07:00').reconcile(s.id);assert.equal((await state(s.id)).apps[0].status,'PENDING');
  await at('2099-01-05T02:00+07:00').reconcile(s.id);const snap=await state(s.id);assert.equal(snap.apps[0].status,'JOB_EXPIRED');assert.equal(snap.job.status,'EXPIRED');assert.equal(snap.notifications.length,1);
});

test('D12 worker samples PostgreSQL wall clock after waiting on a job lock across the first shift start',async()=>{
  const s=await scenario({statuses:['PENDING']});
  const slot=(await f.db.query("UPDATE job_time_slots SET start_at=clock_timestamp()+interval '300 milliseconds',end_at=clock_timestamp()+interval '1 hour' WHERE job_id=$1 RETURNING start_at",[s.id])).rows[0];
  const hold=await f.db.connect();let pending,signal;const started=new Promise(r=>signal=r);
  try {
    await hold.query('BEGIN');await hold.query('SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',[s.id]);
    const db=boundaryDb(sql=>sql==='SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',async()=>signal());
    pending=workflowService({db}).reconcile(s.id);await started;
    await hold.query('SELECT pg_sleep(0.5)');await hold.query('COMMIT');await pending;
    const snap=await state(s.id);assert(new Date()>=slot.start_at);assert.equal(snap.apps[0].status,'JOB_EXPIRED');assert.equal(snap.job.status,'RECRUITING');assert.equal(snap.notifications.length,1);
  } finally {await hold.query('ROLLBACK');hold.release();await pending;}
});

test('D12 startup sweep processes more than a batch, isolates failed transactions and recovers on next run',async()=>{
  const bad=await scenario({statuses:['PENDING']}),good=await scenario({statuses:['PENDING']}),ids=[];
  for(let i=0;i<101;i++)ids.push((await scenario()).id);
  let fail=true;const errors=[];
  const db=boundaryDb((sql,params)=>sql.startsWith('INSERT INTO notifications')&&params[0]===bad.apps[0].application_id,async c=>{if(fail)await c.query("INSERT INTO notifications(application_id,recipient_id,message) VALUES(0,0,'')");});
  const worker=startJobLifecycleWorker({db,clock:async()=>new Date('2100-01-01T00:00Z'),intervalMs:60000,onError:e=>errors.push(e)});
  try {
    await worker.ready;assert.equal(errors.length,1);assert.equal((await state(bad.id)).apps[0].status,'PENDING');assert.equal((await state(bad.id)).job.status,'RECRUITING');
    assert.equal((await state(good.id)).job.status,'EXPIRED');
    assert.equal(Number((await f.db.query("SELECT count(*) FROM job_posts WHERE job_id=ANY($1::bigint[]) AND status='EXPIRED'",[ids])).rows[0].count),101);
    fail=false;await Promise.all([worker.run(),worker.run()]);assert.equal((await state(bad.id)).apps[0].status,'JOB_EXPIRED');assert.equal((await state(bad.id)).notifications.length,1);assert.equal((await state(good.id)).notifications.length,1);
  } finally {await worker.stop();}
  const before=await state(bad.id);await worker.run();assert.deepEqual(await state(bad.id),before);
});
