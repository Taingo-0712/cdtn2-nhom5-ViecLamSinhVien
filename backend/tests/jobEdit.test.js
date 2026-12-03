'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {openRegistrationFixture,registrationApp,SECRET}=require('./helpers/registrationFixture');
const {signToken}=require('../src/config/jwt');
const {employerJobService}=require('../src/services/jobService');
const {jobInput}=require('../src/validators/jobInputValidator');
let db,server,base,owner,other,student,admin,category,alternate,location,secondLocation;
const prefix='d06-'+Date.now()+'-'+process.pid;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
const weekly=()=>({schedule_type:'WEEKLY',schedule_mode:'ANY',schedule_start_date:'2099-01-01',schedule_end_date:null,time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}]});
async function user(role) {
  const u=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD',$2) RETURNING *",[prefix+'-'+Math.random()+'@example.invalid',role])).rows[0];
  if(role==='EMPLOYER')await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D06 fixture')",[u.user_id]);
  if(role==='STUDENT')await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'D06 fixture')",[u.user_id]);
  return u;
}
async function request(path,{actor=owner,body,method=body===undefined?'GET':'POST',headers={}}={}) {
  const r=await fetch(base+path,{method,headers:{...(actor?{Authorization:'Bearer '+signToken(actor,SECRET)}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:r.status,body:await r.json(),headers:r.headers};
}
async function create(patch={}) {
  const r=await request('/api/jobs',{body:{title:prefix,description:'Nội dung gốc',work_time:'Không suy ca từ TEXT',category_id:category.category_id,salary_min:'25000.10',salary_max:'30000.20',salary_unit:'HOUR',...location,location_detail:'Địa điểm gốc',...weekly(),...patch}});
  assert.equal(r.status,201,JSON.stringify(r.body));return r.body.data;
}
const edit=(id,body,actor=owner)=>request('/api/jobs/'+id,{body,method:'PATCH',actor});
const detail=async id=>(await request('/api/jobs/'+id)).body.data;
async function moderate(id,status='APPROVED') {
  const r=await request('/api/admin/jobs/'+id+'/moderation',{actor:admin,method:'PATCH',body:{moderation_status:status,...(status==='REJECTED'?{moderation_reason:'Sửa nội dung fixture'}:{})}});
  assert.equal(r.status,200,JSON.stringify(r.body));
}
async function history(id) {
  return {job:(await db.query('SELECT * FROM job_posts WHERE job_id=$1',[id])).rows,slots:(await db.query('SELECT * FROM job_time_slots WHERE job_id=$1 ORDER BY job_slot_id',[id])).rows,
    applications:(await db.query('SELECT * FROM applications WHERE job_id=$1 ORDER BY application_id',[id])).rows,
    selected:(await db.query('SELECT s.* FROM application_selected_slots s JOIN applications a USING(application_id) WHERE a.job_id=$1 ORDER BY application_id,job_slot_id',[id])).rows};
}
async function apply(job,status) {
  const a=(await db.query(`INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,status,decided_at,status_before_cancel)
    VALUES($1,$2,$3,'fixture.pdf','application/pdf',12,$4,$5,$6) RETURNING application_id`,[job.job_id,student.user_id,prefix+'-cv-'+job.job_id,status,['APPROVED','REJECTED','JOB_CANCELLED'].includes(status)?new Date():null,status==='JOB_CANCELLED'?'REJECTED':null])).rows[0];
  await db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[a.application_id,job.time_slots[0].job_slot_id]);
}
async function waitLock(writer) {
  for(let i=0;i<150;i++) {
    if(writer() && (await db.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'",[writer().processID])).rowCount)return;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Error('D06 expected database lock wait');
}
before(async()=>{
  db=await openRegistrationFixture();owner=await user('EMPLOYER');other=await user('EMPLOYER');student=await user('STUDENT');admin=await user('ADMIN');
  [category,alternate]=(await db.query('INSERT INTO job_categories(name) VALUES($1),($2) RETURNING *',[prefix,prefix+' alternate'])).rows;
  location=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active ORDER BY ward_code LIMIT 1')).rows[0];
  secondLocation=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active AND province_code<>$1 ORDER BY ward_code LIMIT 1',[location.province_code])).rows[0];
  server=registrationApp(db).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.end();});
test('D06 content PATCH from every moderation state resets metadata, preserves lifecycle/IDs, and requires reapproval',async()=>{
  for(const status of ['PENDING','APPROVED','REJECTED']) {
    const j=await create();if(status!=='PENDING')await moderate(j.job_id,status);
    const old=await detail(j.job_id);
    const input={title:'  Tiêu đề đã sửa  ',description:'Mô tả đã sửa\nDòng hai',work_time:'Mô tả lịch đã sửa',salary_min:'35000.10',salary_max:'45000.20',salary_unit:'SHIFT',category_id:alternate.category_id,...secondLocation,location_detail:'Địa điểm đã sửa'};
    const r=await edit(j.job_id,input);assert.equal(r.status,200,JSON.stringify(r.body));const updated=r.body.data;
    for(const [key,value] of Object.entries(input))assert.equal(key==='category_id'?updated.category.category_id:updated[key],typeof value==='string'?value.trim():value,key);
    assert.equal(updated.job_id,j.job_id);assert.equal(updated.status,'RECRUITING');assert.equal(updated.created_at,j.created_at);assert.deepEqual(updated.time_slots,old.time_slots);
    for(const k of ['completed_at','cancelled_at','cancel_reason','schedule_type','schedule_mode','schedule_start_date','schedule_end_date'])assert.equal(updated[k],old[k],k);
    assert.equal(updated.moderation_status,'PENDING');for(const k of ['moderation_reason','moderated_at','moderated_by'])assert.equal(updated[k],null);
    assert.equal(updated.city,(await db.query('SELECT name FROM administrative_provinces WHERE province_code=$1',[secondLocation.province_code])).rows[0].name);
    assert.equal((await request('/api/jobs/'+j.job_id,{actor:null})).status,404);
    assert.doesNotMatch(JSON.stringify(updated),/password_hash|token_version|storage_key/);
    await moderate(j.job_id);assert.equal((await request('/api/jobs/'+j.job_id,{actor:null})).status,200);
  }
});
test('D06 same-value content is a valid edit before applications and still resets APPROVED',async()=>{
  const j=await create();await moderate(j.job_id);
  const r=await edit(j.job_id,{title:j.title});assert.equal(r.status,200);assert.equal(r.body.data.moderation_status,'PENDING');assert.deepEqual(r.body.data.time_slots,j.time_slots);
});
test('D06 all application states lock every content/schedule field, including unchanged values, preserving history',async()=>{
  for(const status of ['PENDING','APPROVED','REJECTED','JOB_EXPIRED','JOB_CANCELLED']) {
    const j=await create();await moderate(j.job_id);await apply(j,status);const old=await history(j.job_id);
    const fields={title:j.title,description:j.description,work_time:j.work_time,salary_min:j.salary_min,salary_max:j.salary_max,salary_unit:j.salary_unit,category_id:j.category.category_id,location_detail:j.location_detail};
    for(const [key,value] of Object.entries(fields)) {
      const r=await edit(j.job_id,{[key]:value});assert.equal(r.status,409,key);assert.equal(r.body.error.code,'MODERATION_EDIT_NOT_ALLOWED',key);
    }
    assert.equal((await edit(j.job_id,location)).body.error.code,'MODERATION_EDIT_NOT_ALLOWED');
    for(const body of [{schedule_type:j.schedule_type},{schedule_mode:j.schedule_mode},{schedule_start_date:j.schedule_start_date},{schedule_end_date:null},{time_slots:weekly().time_slots},{title:'Đổi',schedule_mode:'ALL'}])assert.equal((await edit(j.job_id,body)).body.error.code,'SCHEDULE_LOCKED');
    const r=await request('/api/jobs/'+j.job_id);assert.equal(r.headers.get('x-job-edit-locked'),'true');assert.deepEqual(await history(j.job_id),old);
  }
});
test('D06 ownership/auth/lifecycle/ID/media/query guards reject PATCH without changing job',async()=>{
  const j=await create(),old=await history(j.job_id);
  for(const [actor,code] of [[null,'AUTH_REQUIRED'],[other,'RESOURCE_FORBIDDEN'],[student,'ROLE_FORBIDDEN'],[admin,'ROLE_FORBIDDEN']])assert.equal((await edit(j.job_id,{title:'Sai quyền'},actor)).body.error.code,code);
  for(const id of ['01','0','x','9223372036854775808'])assert.equal((await edit(id,{title:'Sai mã'})).body.error.code,'INVALID_ID');
  assert.equal((await edit('9223372036854775807',{title:'Thiếu'})).body.error.code,'JOB_NOT_FOUND');
  assert.equal((await request('/api/jobs/'+j.job_id+'?x=1',{method:'PATCH',body:{title:'x'}})).body.error.code,'INVALID_QUERY');
  assert.equal((await request('/api/jobs/'+j.job_id,{method:'PATCH',body:{title:'x'},headers:{'Content-Type':'text/plain'}})).status,415);
  assert.deepEqual(await history(j.job_id),old);
  for(const status of ['FILLED','EXPIRED','CANCELLED','COMPLETED']) {
    await db.query('UPDATE job_posts SET status=$2,completed_at=$3,cancelled_at=$4 WHERE job_id=$1',[j.job_id,status,status==='COMPLETED'?new Date():null,status==='CANCELLED'?new Date():null]);
    const before=await history(j.job_id);assert.equal((await edit(j.job_id,{title:'Không được sửa'})).body.error.code,'JOB_NOT_EDITABLE');assert.deepEqual(await history(j.job_id),before);
  }
});
test('D06 allowlist, invalid final salary/location/category and schedule validation roll back entire PATCH',async()=>{
  const j=await create();await moderate(j.job_id,'REJECTED');const old=await history(j.job_id);
  assert.equal((await edit(j.job_id,{})).body.error.code,'EMPTY_PATCH');
  for(const field of ['status','employer_id','required_workers','moderation_status','moderated_at','moderated_by','moderation_reason','completed_at','cancelled_at','cancel_reason','job_id','storage_key'])assert.equal((await edit(j.job_id,{title:'Không lưu',[field]:'x'})).body.error.code,'FIELD_NOT_ALLOWED');
  for(const body of [{title:''},{description:null},{work_time:' '},{location_detail:'x'.repeat(256)},{salary_min:'40000'},{salary_max:'1'},{salary_unit:'YEAR'},{salary_min:123},{province_code:location.province_code},{ward_code:location.ward_code},{category_id:'01'},{time_slots:[]},{schedule_start_date:'2099-02-30'},{time_slots:[...weekly().time_slots,...weekly().time_slots]}])assert.equal((await edit(j.job_id,{...body})).body.error.code,'VALIDATION_ERROR',JSON.stringify(body));
  assert.equal((await edit(j.job_id,{category_id:'9223372036854775807'})).body.error.code,'CATEGORY_NOT_FOUND');
  for(const body of [{...location,ward_code:secondLocation.ward_code},{...location,province_code:'NO_SUCH_PROVINCE'},{city:'Spoofed city'}])assert.equal((await edit(j.job_id,{title:'Không lưu',...body})).body.error.code,'INVALID_LOCATION');
  await db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[alternate.category_id]);
  assert.equal((await edit(j.job_id,{title:'Không lưu',category_id:alternate.category_id})).body.error.code,'CATEGORY_INACTIVE');
  await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[alternate.category_id]);assert.deepEqual(await history(j.job_id),old);
});
test('D06 inactive saved category/location can be retained, but inactive new choices are rejected',async()=>{
  const j=await create(),suffix=require('node:crypto').randomBytes(5).toString('hex'),p='D06P'+suffix,w='D06W'+suffix;
  try {
    await db.query("INSERT INTO administrative_provinces(province_code,name,source_version) VALUES($1,'D06 fixture','TEST_ONLY')",[p]);
    await db.query("INSERT INTO administrative_wards(ward_code,province_code,name,source_version) VALUES($1,$2,'D06 fixture','TEST_ONLY')",[w,p]);
    await db.query('UPDATE job_posts SET province_code=$2,ward_code=$3 WHERE job_id=$1',[j.job_id,p,w]);
    await db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[category.category_id]);await db.query('UPDATE administrative_wards SET is_active=false WHERE ward_code=$1',[w]);
    const r=await edit(j.job_id,{title:'Giữ dữ liệu cũ',category_id:category.category_id});assert.equal(r.status,200);assert.equal(r.body.data.province_code,p);assert.equal(r.body.data.ward_code,w);assert.deepEqual(r.body.data.time_slots,j.time_slots);
    const old=await history(j.job_id);assert.equal((await edit(j.job_id,{province_code:p,ward_code:w})).body.error.code,'INVALID_LOCATION');assert.deepEqual(await history(j.job_id),old);
    await db.query('UPDATE administrative_wards SET is_active=true WHERE ward_code=$1',[w]);await db.query('UPDATE administrative_provinces SET is_active=false WHERE province_code=$1',[p]);assert.equal((await edit(j.job_id,{province_code:p,ward_code:w})).body.error.code,'INVALID_LOCATION');
  }finally{
    await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category.category_id]);
    await db.query('UPDATE job_posts SET province_code=$2,ward_code=$3 WHERE job_id=$1',[j.job_id,j.province_code,j.ward_code]);
    await db.query('DELETE FROM administrative_wards WHERE ward_code=$1 AND province_code=$2',[w,p]);
    await db.query("DELETE FROM administrative_provinces WHERE province_code=$1 AND source_version='TEST_ONLY'",[p]);
  }
});
test('D06 legacy content edits preserve empty schedule/null codes and can add explicit schedule later',async()=>{
  const j=await create();await db.query('DELETE FROM job_time_slots WHERE job_id=$1',[j.job_id]);await db.query("UPDATE job_posts SET schedule_type=NULL,schedule_start_date=NULL,province_code=NULL,ward_code=NULL,city='Legacy city' WHERE job_id=$1",[j.job_id]);
  await moderate(j.job_id);const r=await edit(j.job_id,{title:'Sửa nội dung legacy'});assert.equal(r.status,200);assert.equal(r.body.data.schedule_type,null);assert.deepEqual(r.body.data.time_slots,[]);assert.equal(r.body.data.province_code,null);assert.equal(r.body.data.city,'Legacy city');
  await moderate(j.job_id);const publicRead=await request('/api/jobs/'+j.job_id,{actor:null});assert.equal(publicRead.status,200);assert.deepEqual(publicRead.body.data.time_slots,[]);
  const upgraded=await edit(j.job_id,{description:'Lịch bổ sung rõ ràng',...weekly()});assert.equal(upgraded.status,200);assert.equal(upgraded.body.data.time_slots.length,1);assert.equal(upgraded.body.data.province_code,null);assert.equal(upgraded.body.data.status,'RECRUITING');
});
test('D06 combined content + schedule update replaces slots atomically and SQL failure restores metadata/content/slots',async()=>{
  const j=await create();await moderate(j.job_id,'REJECTED');const old=await history(j.job_id);
  const body={title:'Tiêu đề cùng lịch mới',salary_max:'40000',schedule_type:'ONE_TIME',schedule_start_date:null,schedule_end_date:null,time_slots:[{start_at:'2099-01-04T22:00:00+07:00',end_at:'2099-01-05T02:00:00+07:00'},{start_at:'2099-01-06T08:00:00Z',end_at:'2099-01-06T12:00:00Z'}]};
  for(const failure of ['UPDATE job_posts','DELETE FROM job_time_slots','INSERT INTO job_time_slots']) {
    let inserts=0;
    const faulty={connect:async()=>{const c=await db.connect();return {release:()=>c.release(),query:async(sql,args)=>{const result=await c.query(sql,args);if(sql.startsWith(failure) && (failure!=='INSERT INTO job_time_slots' || ++inserts===2))throw Error('D06_SQL_FAILURE');return result;}};}};
    await assert.rejects(employerJobService({db:faulty}).update(claims(owner),j.job_id,jobInput(body,{partial:true})),/D06_SQL_FAILURE/);assert.deepEqual(await history(j.job_id),old);
  }
  const r=await edit(j.job_id,body);assert.equal(r.status,200);assert.equal(r.body.data.title,body.title);assert.equal(r.body.data.salary_max,'40000.00');assert.equal(r.body.data.time_slots.length,2);assert.equal(r.body.data.time_slots[0].start_at,'2099-01-04T15:00:00.000Z');assert.equal(r.body.data.moderation_reason,null);assert.equal(r.body.data.status,'RECRUITING');
});
test('D06 application and lifecycle changes committed during job lock wait are rechecked before content write',async()=>{
  for(const change of ['application','lifecycle']) {
    const j=await create(),blocker=await db.connect();let writer;
    try {
      await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM job_posts WHERE job_id=$1 FOR UPDATE',[j.job_id]);
      const pending=assert.rejects(employerJobService({db:{connect:async()=>writer=await db.connect()}}).update(claims(owner),j.job_id,{title:'Không ghi sau race'}),e=>e.code===(change==='application'?'MODERATION_EDIT_NOT_ALLOWED':'JOB_NOT_EDITABLE'));
      await waitLock(()=>writer);
      if(change==='application')await blocker.query("INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,status) VALUES($1,$2,$3,'fixture.pdf','application/pdf',12,'JOB_EXPIRED')",[j.job_id,student.user_id,prefix+'-race-'+j.job_id]);
      else await blocker.query("UPDATE job_posts SET status='EXPIRED' WHERE job_id=$1",[j.job_id]);
      await blocker.query('COMMIT');await pending;assert.equal((await detail(j.job_id)).title,j.title);assert.deepEqual((await detail(j.job_id)).time_slots,j.time_slots);
    }finally{await blocker.query('ROLLBACK');blocker.release();}
  }
});
test('D06 user lock/version/role and category deactivation during lock waits reject content writes',async()=>{
  for(const change of ['LOCKED','version','role','category']) {
    const actor=await user('EMPLOYER'),j=await create(),blocker=await db.connect();let writer;
    // Use an actor-owned job and independent category for deterministic races.
    await db.query('UPDATE job_posts SET employer_id=$2 WHERE job_id=$1',[j.job_id,actor.user_id]);
    const old=await history(j.job_id),body={title:'Không ghi sau race',...(change==='category'?{category_id:alternate.category_id}:{})};
    try {
      await blocker.query('BEGIN');
      await blocker.query(change==='category'?'SELECT 1 FROM job_categories WHERE category_id=$1 FOR UPDATE':'SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[change==='category'?alternate.category_id:actor.user_id]);
      const expected={LOCKED:'ACCOUNT_LOCKED',version:'INVALID_TOKEN',role:'INVALID_TOKEN',category:'CATEGORY_INACTIVE'}[change];
      const pending=assert.rejects(employerJobService({db:{connect:async()=>writer=await db.connect()}}).update(claims(actor),j.job_id,body),e=>e.code===expected);await waitLock(()=>writer);
      if(change==='category')await blocker.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[alternate.category_id]);
      else if(change==='LOCKED')await blocker.query("UPDATE users SET account_status='LOCKED',locked_by=$2,locked_at=clock_timestamp(),lock_reason='D06 fixture' WHERE user_id=$1",[actor.user_id,admin.user_id]);
      else await blocker.query(change==='version'?'UPDATE users SET token_version=token_version+1 WHERE user_id=$1':"UPDATE users SET role='STUDENT' WHERE user_id=$1",[actor.user_id]);
      await blocker.query('COMMIT');await pending;assert.deepEqual(await history(j.job_id),old);
      if(change==='category')await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[alternate.category_id]);
    }finally{await blocker.query('ROLLBACK');blocker.release();}
  }
});
test('D06 concurrent disjoint content edits merge under locks without lost update or slot replacement',async()=>{
  const j=await create();await moderate(j.job_id);const replies=await Promise.all([edit(j.job_id,{title:'Tiêu đề đồng thời'}),edit(j.job_id,{salary_max:'45000.20'})]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);const result=await detail(j.job_id);assert.equal(result.title,'Tiêu đề đồng thời');assert.equal(result.salary_max,'45000.20');assert.equal(result.moderation_status,'PENDING');assert.deepEqual(result.time_slots,j.time_slots);
});
