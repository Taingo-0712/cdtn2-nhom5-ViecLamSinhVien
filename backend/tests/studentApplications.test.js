'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {openApplicationFixture,pdfBytes}=require('./helpers/applicationFixture');
const {applicationService}=require('../src/services/applicationService');
let f,server,base,service,a,b;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function get(url='/api/student/applications',actor=f.a,headers) {
  const r=await fetch(base+url,{headers:headers??(actor?{Authorization:'Bearer '+f.token(actor)}:{})});
  return {status:r.status,headers:r.headers,body:await r.json()};
}
async function apply(job,actor=f.a,cv=false) {
  return (await service.apply(claims(actor),job,await f.slots(job),cv?{buffer:pdfBytes('D11'),mimetype:'application/pdf',originalname:'D11.pdf'}:undefined)).data;
}
before(async()=>{
  f=await openApplicationFixture();service=applicationService({db:f.db,cvStorage:f.storage});
  a=await apply(f.ids.all);b=await apply(f.ids.all,f.b,true);
  server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{try{if(server)await new Promise(r=>server.close(r));}finally{if(f)await f.close();}});
test('D11 API-14 uses JWT owner, safe DTO, CV null/object and API-16 ownership',async()=>{
  for(const [actor,own,other] of [[f.a,a,b],[f.b,b,a]]) {
    const r=await get(undefined,actor);assert.equal(r.status,200);assert.equal(r.body.data.length,1);
    assert.equal(r.body.data[0].application_id,own.application_id);assert.equal(r.body.data[0].student_id,actor.user_id);
    assert.equal(r.body.data[0].job.status,'RECRUITING');assert.equal(r.body.data[0].status,'PENDING');
    assert.deepEqual(r.body.meta,{page:1,size:20,total_elements:1,total_pages:1});
    assert.match(r.headers.get('cache-control'),/private.*no-store/);
    assert.doesNotMatch(JSON.stringify(r.body),/storage_key|password_hash|token_version|email|phone|availability|full_name/);
    assert.equal((await get('/api/applications/'+own.application_id,actor)).status,200);
    const forbidden=await get('/api/applications/'+other.application_id,actor);assert.equal(forbidden.status,403);assert.equal(forbidden.body.error.code,'RESOURCE_FORBIDDEN');
  }
  assert.equal((await get()).body.data[0].cv,null);
  const cv=(await get(undefined,f.b)).body.data[0].cv;
  assert.equal(cv.original_name,'D11.pdf');assert.equal(cv.download_url,`/api/applications/${b.application_id}/cv`);
  const r=await fetch(base+cv.download_url,{headers:{Authorization:'Bearer '+f.token(f.b)}});assert.deepEqual(Buffer.from(await r.arrayBuffer()),pdfBytes('D11'));
});
test('D11 guest/role/locked/version denied on API-14/16; unlocked old JWT stays invalid',async()=>{
  assert.equal((await get(undefined,null)).body.error.code,'AUTH_REQUIRED');
  for(const u of [f.owner,f.admin])assert.equal((await get(undefined,u)).body.error.code,'ROLE_FORBIDDEN');
  const token=f.token(f.b),urls=['/api/student/applications','/api/applications/'+b.application_id];
  await f.db.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_at=now(),locked_by=$2,lock_reason='D11 fixture' WHERE user_id=$1",[f.b.user_id,f.admin.user_id]);
  try{for(const url of urls)assert.equal((await get(url,f.b,{Authorization:'Bearer '+token})).body.error.code,'ACCOUNT_LOCKED');}
  finally{await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.b.user_id]);}
  for(const url of urls)assert.equal((await get(url,f.b,{Authorization:'Bearer '+token})).body.error.code,'INVALID_TOKEN');f.b.token_version++;
});
test('D11 strict status/page/size/unknown/duplicate/control query and GET body',async()=>{
  for(const suffix of ['?status=FILLED','?status=','?size=0','?size=101','?page=0','?page=1.1','?page=9007199254740992','?page=9007199254740991&size=100','?status=PENDING&status=APPROVED','?page=1&page=2','?student_id='+f.b.user_id,'?job_id='+f.ids.all,'?status=PENDING%00']) {
    const r=await get('/api/student/applications'+suffix);assert.equal(r.status,400,suffix);assert.equal(r.body.error.code,'INVALID_QUERY');
  }
  const {request}=require('node:http');
  const status=await new Promise((resolve,reject)=>{const r=request(base+'/api/student/applications',{method:'GET',headers:{Authorization:'Bearer '+f.token(f.a),'Content-Length':'2'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});r.on('error',reject);r.end('{}');});assert.equal(status,400);
});
test('D11 D08 submission -> D10 real decision -> API-14/16 refresh, separate FILLED/COMPLETED',async()=>{
  const job=await f.job('D11 real approved'),app=await apply(job);
  assert.equal((await get('/api/applications/'+app.application_id)).body.data.status,'PENDING');
  const response=await fetch(base+`/api/applications/${app.application_id}/status`,{method:'PATCH',headers:{Authorization:'Bearer '+f.token(f.owner),'Content-Type':'application/json'},body:JSON.stringify({status:'APPROVED'})});assert.equal(response.status,200);
  for(const status of ['RECRUITING','FILLED','COMPLETED']) {
    await f.db.query('UPDATE job_posts SET status=$2::varchar,completed_at=CASE WHEN $2::varchar=\'COMPLETED\' THEN now() ELSE NULL END WHERE job_id=$1',[job,status]);
    const list=await get('/api/student/applications?status=APPROVED'),detail=await get('/api/applications/'+app.application_id);
    const item=list.body.data.find(x=>x.application_id===app.application_id);assert.equal(item.status,'APPROVED');assert.equal(item.job.status,status);assert.equal(detail.body.data.job.status,status);assert(item.decided_at);
  }
  const rejected=await apply(await f.job('D11 real rejected'));
  await service.decide(claims(f.owner),rejected.application_id,{status:'REJECTED'});
  assert.equal((await get('/api/student/applications?status=REJECTED')).body.data[0].application_id,rejected.application_id);
});
test('D11 all five app filters retain cancellation date/reason/decision/CV/slots on hidden locked employer',async()=>{
  const job=await f.job('D11 cancellation history'),app=await apply(job,f.a,true),decided=new Date();
  for(const status of ['PENDING','APPROVED','REJECTED','JOB_EXPIRED','JOB_CANCELLED']) {
    await f.db.query('UPDATE applications SET status=$2,decided_at=$3,status_before_cancel=$4 WHERE application_id=$1',[app.application_id,status,['APPROVED','REJECTED','JOB_CANCELLED'].includes(status)?decided:null,status==='JOB_CANCELLED'?'APPROVED':null]);
    await f.db.query('UPDATE job_posts SET status=$2 WHERE job_id=$1',[job,status==='JOB_EXPIRED'?'EXPIRED':'RECRUITING']);
    const items=(await get('/api/student/applications?status='+status)).body.data;assert(items.some(a=>a.application_id===app.application_id));assert(items.every(a=>a.status===status));
    assert.equal(items.find(a=>a.application_id===app.application_id).job.status,status==='JOB_EXPIRED'?'EXPIRED':'RECRUITING');
  }
  await f.db.query("UPDATE job_posts SET status='CANCELLED',cancelled_at=now(),cancel_reason='D11 lý do hủy',moderation_status='PENDING',moderated_by=NULL,moderated_at=NULL WHERE job_id=$1",[job]);
  await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=now(),locked_by=$2,lock_reason='D11 fixture' WHERE user_id=$1",[f.owner.user_id,f.admin.user_id]);
  try {
    const item=(await get('/api/student/applications?status=JOB_CANCELLED')).body.data.find(a=>a.application_id===app.application_id),detail=(await get('/api/applications/'+app.application_id)).body.data;
    for(const a of [item,detail]){assert.equal(a.status_before_cancel,'APPROVED');assert.equal(a.decided_at,decided.toISOString());assert.equal(a.job.status,'CANCELLED');assert.equal(a.job.cancel_reason,'D11 lý do hủy');assert.match(a.job.cancelled_at,/Z$/);assert.equal(a.selected_slots.length,1);assert(a.cv);}
    assert.equal((await get('/api/applications/'+app.application_id,f.b)).body.error.code,'RESOURCE_FORBIDDEN');
    assert.equal((await get('/api/student/applications?status=APPROVED')).body.data.some(a=>a.application_id===app.application_id),false);
  } finally{await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.owner.user_id]);}
});
test('D11 late ONE_TIME effects strictly after decided_at, WEEKLY night/bounds and legacy choices unchanged',async()=>{
  const now=Date.now(),job=await f.job('D11 late',{type:'ONE_TIME',slots:[{start_at:new Date(now-86400000),end_at:new Date(now-82800000)},{start_at:new Date(now+86400000),end_at:new Date(now+90000000)}]});
  const id=(await f.db.query('INSERT INTO applications(job_id,student_id,applied_at) VALUES($1,$2,$3) RETURNING application_id',[job,f.a.user_id,new Date(now-172800000)])).rows[0].application_id;
  for(const slot of await f.slots(job))await f.db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[id,slot]);
  await service.decide(claims(f.owner),id,{status:'APPROVED',confirm_late_approval:true});
  for(const a of [(await get('/api/applications/'+id)).body.data,(await get()).body.data.find(a=>a.application_id===id)])assert.deepEqual(a.selected_slots.map(s=>s.approval_effect),['PASSED_BEFORE_APPROVAL','EFFECTIVE']);
  await f.db.query('UPDATE applications SET decided_at=$2 WHERE application_id=$1',[id,new Date(now+86400000)]);
  assert((await get('/api/applications/'+id)).body.data.selected_slots.every(s=>s.approval_effect==='PASSED_BEFORE_APPROVAL'));
  const weekly=await apply(f.ids.night);await service.decide(claims(f.owner),weekly.application_id,{status:'APPROVED'});
  const detail=(await get('/api/applications/'+weekly.application_id)).body.data;assert.equal(detail.job.schedule_type,'WEEKLY');assert.equal(detail.job.schedule_start_date,'2099-01-01');assert.equal(detail.job.schedule_end_date,null);assert.equal(detail.selected_slots[0].end_time,'02:00');assert.equal(detail.selected_slots[0].day_of_week,7);
  const legacy=(await service.apply(claims(f.a),f.ids.legacy,[])).data;
  assert.deepEqual((await get('/api/applications/'+legacy.application_id)).body.data.selected_slots,[]);
});
test('D11 stable applied_at DESC/id DESC pagination, empty page, GET cannot mutate history',async()=>{
  await f.db.query('UPDATE applications SET applied_at=$2 WHERE student_id=$1',[f.a.user_id,new Date('2026-01-01T00:00:00Z')]);
  await f.db.query('UPDATE applications SET applied_at=$2 WHERE application_id=$1',[a.application_id,new Date('2026-01-02T00:00:00Z')]);
  const before=(await f.db.query('SELECT a.* FROM applications a WHERE student_id=$1 ORDER BY application_id',[f.a.user_id])).rows;
  const expected=[a.application_id,...before.map(x=>x.application_id).filter(id=>id!==a.application_id).sort((a,b)=>BigInt(a)>BigInt(b)?-1:1)],ids=[];
  for(let page=1;page<=Math.ceil(expected.length/2);page++){
    const r=await get('/api/student/applications?size=2&page='+page);assert.equal(r.body.meta.total_elements,expected.length);ids.push(...r.body.data.map(a=>a.application_id));
    for(const a of r.body.data)assert.equal((await get('/api/applications/'+a.application_id)).status,200);
  }
  assert.deepEqual(ids,expected);assert.deepEqual((await get('/api/student/applications?page=100')).body.data,[]);
  assert.deepEqual((await get('/api/student/applications?status=REJECTED',f.b)).body.meta,{page:1,size:20,total_elements:0,total_pages:0});
  assert.deepEqual((await f.db.query('SELECT a.* FROM applications a WHERE student_id=$1 ORDER BY application_id',[f.a.user_id])).rows,before);
});
test('D11 count/page keep one PostgreSQL read-only snapshot while result changes concurrently',async()=>{
  const app=await apply(await f.job('D11 read snapshot'));let changed=false;
  const db={async connect(){const c=await f.db.connect();return {async query(sql,values){const result=await c.query(sql,values);if(sql.startsWith('SELECT count(*) FROM applications WHERE student_id=')&&!changed){changed=true;await f.db.query("UPDATE applications SET status='JOB_EXPIRED' WHERE application_id=$1",[app.application_id]);}return result;},release(){c.release();}};}};
  const result=await applicationService({db}).listStudent(claims(f.a),{status:'PENDING',page:1,size:100});
  assert.equal(result.meta.total_elements,result.data.length);assert(result.data.some(a=>a.application_id===app.application_id));assert(result.data.every(a=>a.status==='PENDING'));
  assert.equal((await get('/api/applications/'+app.application_id)).body.data.status,'JOB_EXPIRED');
});
