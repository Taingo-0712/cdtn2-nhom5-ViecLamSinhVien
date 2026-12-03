'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {openApplicationFixture}=require('./helpers/applicationFixture');
const {SECRET}=require('./helpers/registrationFixture');
const {createApp}=require('../src/app');
const {demoModerationConfig}=require('../src/config/demoModeration');
const {employerJobService}=require('../src/services/jobService');
const {jobInput}=require('../src/validators/jobInputValidator');
let f,server,base;const extraJobs=[];
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
const input=patch=>({title:'Tin trải nghiệm tự duyệt',description:'Dữ liệu fixture, không có PII.',work_time:'Ca đêm',category_id:f.category.category_id,salary_min:'25000',salary_max:'30000',salary_unit:'HOUR',...f.location,location_detail:'Địa điểm fixture',schedule_type:'ONE_TIME',time_slots:[{start_at:'2099-12-01T22:00:00+07:00',end_at:'2099-12-02T02:00:00+07:00'}],...patch});
async function request(path,{actor=f.owner,body,method=body===undefined?'GET':'POST'}={}) {
  const response=await fetch(base+path,{method,headers:{...(actor?{Authorization:'Bearer '+f.token(actor)}:{}),...(body===undefined || body instanceof FormData?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)})});
  const payload=await response.json();
  if(path==='/api/jobs' && response.status===201)extraJobs.push(payload.data.job_id);
  return {status:response.status,...payload};
}
before(async()=>{
  f=await openApplicationFixture();
  server=createApp({authDb:f.db,locationDb:f.db,jwtSecret:SECRET,cvStorage:f.storage,probe:async()=>{},demoAutoApproveAdminId:f.admin.user_id}).listen(0,'127.0.0.1');
  await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{
  if(server)await new Promise(r=>server.close(r));
  if(f)try {
    await f.db.query('DELETE FROM notifications WHERE application_id IN (SELECT application_id FROM applications WHERE job_id=ANY($1::bigint[]))',[extraJobs]);
    await f.db.query('DELETE FROM application_selected_slots WHERE application_id IN (SELECT application_id FROM applications WHERE job_id=ANY($1::bigint[]))',[extraJobs]);
    await f.db.query('DELETE FROM applications WHERE job_id=ANY($1::bigint[])',[extraJobs]);
    await f.db.query('DELETE FROM job_time_slots WHERE job_id=ANY($1::bigint[])',[extraJobs]);
    await f.db.query('DELETE FROM job_posts WHERE job_id=ANY($1::bigint[])',[extraJobs]);
  } finally {await f.close();}
});
test('Demo chỉ bật tường minh, cần ID Admin hợp lệ; cấu hình mặc định vẫn kiểm duyệt thủ công',()=>{
  assert.equal(demoModerationConfig({}),null);
  assert.equal(demoModerationConfig({DEMO_AUTO_APPROVE_JOBS:'false',DEMO_MODERATOR_USER_ID:'bad'}),null);
  assert.equal(demoModerationConfig({DEMO_AUTO_APPROVE_JOBS:'true',DEMO_MODERATOR_USER_ID:'123'}),'123');
  for(const value of ['1','yes','TRUE'])assert.throws(()=>demoModerationConfig({DEMO_AUTO_APPROVE_JOBS:value}));
  for(const id of [undefined,'','0','01','-1','1.5','9223372036854775808'])assert.throws(()=>demoModerationConfig({DEMO_AUTO_APPROVE_JOBS:'true',DEMO_MODERATOR_USER_ID:id}));
});
test('Demo API-08 tự duyệt nguyên tử, có actor/thời điểm; public và ứng tuyển tiếp tục qua HTTP thật',async()=>{
  const created=await request('/api/jobs',{body:input()});assert.equal(created.status,201);
  const j=created.data;assert.equal(j.status,'RECRUITING');assert.equal(j.moderation_status,'APPROVED');assert.equal(j.moderated_by,f.admin.user_id);assert.ok(j.moderated_at);assert.equal(j.moderation_reason,null);assert.equal(j.time_slots.length,1);
  const publicDetail=await request('/api/jobs/'+j.job_id,{actor:null});assert.equal(publicDetail.status,200);
  const list=await request('/api/jobs?keyword='+encodeURIComponent(j.title),{actor:null});assert.ok(list.data.some(row=>row.job_id===j.job_id));
  const body=new FormData();body.set('selected_slot_ids',JSON.stringify(j.time_slots.map(s=>s.job_slot_id)));
  const applied=await request('/api/jobs/'+j.job_id+'/applications',{actor:f.a,body});assert.equal(applied.status,201);assert.equal(applied.data.status,'PENDING');assert.equal(applied.data.cv,null);
  assert.equal((await request('/api/jobs/'+j.job_id,{method:'PATCH',body:{title:'Không được sửa sau ứng tuyển'}})).error.code,'MODERATION_EDIT_NOT_ALLOWED');
  assert.equal((await f.db.query('SELECT moderation_status FROM job_posts WHERE job_id=$1',[f.ids.pending])).rows[0].moderation_status,'PENDING');
});
test('Demo không bỏ validation/role/khóa tài khoản hoặc nhận trạng thái duyệt từ client',async()=>{
  const count=async()=>Number((await f.db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[f.owner.user_id])).rows[0].n),before=await count();
  for(const actor of [null,f.a,f.admin])assert.equal((await request('/api/jobs',{actor,body:input()})).status,actor?403:401);
  for(const patch of [{moderation_status:'APPROVED'},{moderated_by:f.admin.user_id},{title:''},{time_slots:[]}])assert.equal((await request('/api/jobs',{body:input(patch)})).status,400);
  const service=employerJobService({db:f.db,demoAutoApproveAdminId:f.admin.user_id});
  await f.db.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[f.owner.user_id]);
  try {await assert.rejects(service.create(claims(f.owner),jobInput(input())),e=>e.code==='INVALID_TOKEN');}
  finally {await f.db.query('UPDATE users SET token_version=$2 WHERE user_id=$1',[f.owner.user_id,f.owner.token_version]);}
  assert.equal(await count(),before);
});
test('Tắt demo vẫn PENDING; sửa tin và hàng đợi cũ giữ quy tắc kiểm duyệt',async()=>{
  const normal=await employerJobService({db:f.db}).create(claims(f.owner),jobInput(input({title:'Tin chế độ thường'})));extraJobs.push(normal.data.job_id);
  assert.equal(normal.data.moderation_status,'PENDING');assert.equal(normal.data.moderated_by,null);
  const approved=await request('/api/jobs',{body:input({title:'Tin trước khi sửa'})});
  const updated=await request('/api/jobs/'+approved.data.job_id,{method:'PATCH',body:{title:'Tin đã sửa'}});
  assert.equal(updated.status,200);assert.equal(updated.data.moderation_status,'PENDING');assert.equal(updated.data.moderated_by,null);assert.equal(updated.data.moderated_at,null);
});
test('Admin demo thiếu/sai role/LOCKED đều fail closed; lỗi SQL rollback tin và ca',async()=>{
  const count=async()=>Number((await f.db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[f.owner.user_id])).rows[0].n),before=await count();
  for(const id of ['9223372036854775807',f.owner.user_id])await assert.rejects(employerJobService({db:f.db,demoAutoApproveAdminId:id}).create(claims(f.owner),jobInput(input())),e=>e.code==='DEMO_MODERATOR_UNAVAILABLE');
  await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=user_id,lock_reason='Demo fixture' WHERE user_id=$1",[f.admin.user_id]);
  try {assert.equal((await request('/api/jobs',{body:input()})).error.code,'DEMO_MODERATOR_UNAVAILABLE');}
  finally {await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.admin.user_id]);}
  const faulty={connect:async()=>{const c=await f.db.connect();return {release:()=>c.release(),query:async(sql,values)=>{const result=await c.query(sql,values);if(sql.includes('UPDATE job_posts SET moderation_status'))throw Error('DEMO_APPROVAL_ROLLBACK');return result;}};}};
  await assert.rejects(employerJobService({db:faulty,demoAutoApproveAdminId:f.admin.user_id}).create(claims(f.owner),jobInput(input())),/DEMO_APPROVAL_ROLLBACK/);
  assert.equal(await count(),before);
});
test('Demo đợi khóa Admin rồi đọc lại trạng thái trước khi ghi, không dùng actor cũ',async()=>{
  const blocker=await f.db.connect();let writer;
  const wrapped={connect:async()=>{writer=await f.db.connect();return writer;}};
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[f.admin.user_id]);
    const rejected=assert.rejects(employerJobService({db:wrapped,demoAutoApproveAdminId:f.admin.user_id}).create(claims(f.owner),jobInput(input({title:'Không được lưu trong race'}))),e=>e.code==='DEMO_MODERATOR_UNAVAILABLE');
    let waiting=false;
    for(let i=0;i<100;i++) {if(writer && (await f.db.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'",[writer.processID])).rowCount){waiting=true;break;}await new Promise(r=>setTimeout(r,20));}
    assert.ok(waiting,'Writer must wait for the moderator lock');
    await blocker.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=user_id,lock_reason='Demo race' WHERE user_id=$1",[f.admin.user_id]);
    await blocker.query('COMMIT');await rejected;
    assert.equal((await f.db.query('SELECT 1 FROM job_posts WHERE employer_id=$1 AND title=$2',[f.owner.user_id,'Không được lưu trong race'])).rowCount,0);
  } finally {await blocker.query('ROLLBACK');blocker.release();await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.admin.user_id]);}
});
