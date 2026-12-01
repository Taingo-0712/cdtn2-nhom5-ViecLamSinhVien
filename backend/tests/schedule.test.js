'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {openRegistrationFixture,registrationApp,SECRET}=require('./helpers/registrationFixture');
const {signToken}=require('../src/config/jwt');
const {employerJobService}=require('../src/services/jobService');
const {validateSchedule,matchesSchedule}=require('../src/services/scheduleRules');
const {jobInput}=require('../src/validators/jobInputValidator');
let db,server,base,employer,other,student,admin,category,location;
const prefix='d07a-'+Date.now()+'-'+process.pid;
const weekly=(patch={})=>({schedule_type:'WEEKLY',schedule_mode:'ANY',schedule_start_date:'2099-01-01',schedule_end_date:null,time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}],...patch});
const onceSlot=(start='2099-01-01T22:00:00+07:00',end='2099-01-02T02:00:00+07:00')=>({start_at:start,end_at:end});
const oneTime=(patch={})=>({schedule_type:'ONE_TIME',schedule_start_date:null,schedule_end_date:null,time_slots:[onceSlot()],...patch});
const input=patch=>({title:prefix,description:'Mô tả fixture',work_time:'Không suy lịch từ văn bản',category_id:category.category_id,salary_min:'25000',salary_max:'30000',salary_unit:'HOUR',...location,location_detail:'Fixture',...weekly(),...patch});
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function user(role) {
  const u=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD',$2) RETURNING *",[prefix+'-'+Math.random()+'@example.invalid',role])).rows[0];
  if(role==='EMPLOYER')await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D07A fixture')",[u.user_id]);
  if(role==='STUDENT')await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'D07A fixture')",[u.user_id]);
  return u;
}
async function request(path,{actor=employer,body,method=body===undefined?'GET':'POST',headers={}}={}) {
  const response=await fetch(base+path,{method,headers:{...(actor?{Authorization:'Bearer '+signToken(actor,SECRET)}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:response.status,body:await response.json(),headers:response.headers};
}
async function create(patch) {const r=await request('/api/jobs',{body:input(patch)});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.data;}
const edit=(id,body,actor)=>request('/api/jobs/'+id,{method:'PATCH',body,...(actor?{actor}:{})});
const snapshot=async id=>(await request('/api/jobs/'+id)).body.data;
async function moderate(id,status='APPROVED') {await db.query('UPDATE job_posts SET moderation_status=$2,moderated_by=$3,moderated_at=clock_timestamp(),moderation_reason=$4 WHERE job_id=$1',[id,status,admin.user_id,status==='REJECTED'?'Private fixture reason':null]);}
async function apply(id,status='REJECTED') {
  const {rows:[a]}=await db.query(`INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,status,decided_at)
    VALUES($1,$2,$5,'fixture.pdf','application/pdf',12,$3,$4) RETURNING application_id`,[id,student.user_id,status,['APPROVED','REJECTED'].includes(status)?new Date():null,prefix+'-cv-'+id]);
  const slots=(await snapshot(id)).time_slots;
  if(slots.length)await db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[a.application_id,slots[0].job_slot_id]);
  return a;
}
before(async()=>{
  db=await openRegistrationFixture();employer=await user('EMPLOYER');other=await user('EMPLOYER');student=await user('STUDENT');admin=await user('ADMIN');
  category=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING *',[prefix])).rows[0];
  location=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active ORDER BY ward_code LIMIT 1')).rows[0];
  server=registrationApp(db).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.end();});
test('D07A create/read WEEKLY unlimited and ONE_TIME night are atomic, UTC DTO, ANY default/ALL stored',async()=>{
  const w=await create();assert.equal(w.schedule_mode,'ANY');assert.equal(w.schedule_end_date,null);assert.equal(w.schedule_start_date,'2099-01-01');assert.equal(w.status,'RECRUITING');assert.equal(w.moderation_status,'PENDING');assert.equal(w.moderation_reason,null);assert.equal(w.time_slots.length,1);assert.equal(w.time_slots[0].end_time,'02:00');assert.equal(typeof w.time_slots[0].job_slot_id,'string');
  assert.deepEqual(await snapshot(w.job_id),w);
  const j=await create(oneTime({schedule_mode:'ALL',time_slots:[onceSlot('2000-01-01T00:00:00Z','2000-01-01T01:00:00Z'),onceSlot(),onceSlot('2099-01-03T08:00:00+07:00','2099-01-03T09:00:00+07:00')]}));
  assert.equal(j.time_slots.length,3);assert.equal(j.time_slots[1].start_at,'2099-01-01T15:00:00.000Z');assert.equal(j.time_slots[1].end_at,'2099-01-01T19:00:00.000Z');assert.equal(j.schedule_mode,'ALL');
  assert.equal((await request('/api/jobs/'+j.job_id,{actor:null})).status,404);assert.equal((await request('/api/jobs/'+j.job_id,{actor:other})).status,404);
  assert.doesNotMatch(JSON.stringify(j),/storage_key|token_version|password_hash|account_status/);
});
test('D07A rejects invalid shapes/dates/offset, equal/24:00, duplicates and cyclic overlap without writes',async()=>{
  const before=(await db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[employer.user_id])).rows[0].n;
  const bad=[weekly({schedule_start_date:null}),weekly({schedule_start_date:'2099-02-30'}),weekly({schedule_end_date:'2000-01-01'}),weekly({schedule_start_date:'2099-01-01',schedule_end_date:'2099-01-01',time_slots:[{day_of_week:1,start_time:'08:00',end_time:'09:00'}]}),weekly({time_slots:[]}),weekly({time_slots:Array(22).fill({day_of_week:1,start_time:'08:00',end_time:'09:00'})}),weekly({time_slots:[{day_of_week:null,start_time:'08:00',end_time:'09:00'}]}),weekly({time_slots:[{day_of_week:'1',start_time:'08:00',end_time:'09:00'}]}),weekly({time_slots:[{day_of_week:1,start_time:'24:00',end_time:'09:00'}]}),weekly({time_slots:[{day_of_week:1,start_time:'08:00',end_time:'08:00'}]}),weekly({time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'},{day_of_week:1,start_time:'01:59',end_time:'03:00'}]}),weekly({time_slots:[...weekly().time_slots,...weekly().time_slots]}),oneTime({schedule_start_date:'2099-01-01'}),oneTime({time_slots:[onceSlot('2099-01-01T22:00:00','2099-01-02T02:00:00+07:00')]}),oneTime({time_slots:[onceSlot('2099-02-30T22:00:00Z','2099-03-01T02:00:00Z')]}),oneTime({time_slots:[onceSlot('2099-01-01T24:00:00Z','2099-01-02T02:00:00Z')]}),oneTime({time_slots:[onceSlot('2099-01-01T22:00:00Z','2099-01-01T22:00:00Z')]}),oneTime({time_slots:[onceSlot('2000-01-01T08:00:00Z','2000-01-01T09:00:00Z')]}),oneTime({time_slots:[onceSlot(),onceSlot('2099-01-02T01:59:00+07:00','2099-01-02T03:00:00+07:00')]})];
  bad.push(weekly({time_slots:[null]}),weekly({time_slots:[[]]}),weekly({time_slots:['invalid']}),oneTime({time_slots:[null]}),oneTime({time_slots:[{}]}));
  for(const patch of bad)assert.equal((await request('/api/jobs',{body:input(patch)})).body.error?.code,'VALIDATION_ERROR',JSON.stringify(patch));
  for(const patch of [weekly({time_slots:[{...weekly().time_slots[0],start_at:null}]}),oneTime({time_slots:[{...onceSlot(),job_slot_id:'1'}]})])assert.equal((await request('/api/jobs',{body:input(patch)})).body.error.code,'FIELD_NOT_ALLOWED');
  assert.equal((await db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[employer.user_id])).rows[0].n,before);
  const boundary=weekly({time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'},{day_of_week:1,start_time:'02:00',end_time:'03:00'}]});assert.equal((await create(boundary)).time_slots.length,2);
  const max=weekly({time_slots:Array.from({length:21},(_,i)=>({day_of_week:Math.floor(i/3)+1,start_time:['08:00','10:00','12:00'][i%3],end_time:['09:00','11:00','13:00'][i%3]}))});assert.equal((await create(max)).time_slots.length,21);
});
test('D07A PATCH merges final schedule, replaces slots atomically and resets moderation without lifecycle change',async()=>{
  const j=await create();await moderate(j.job_id);const old=await snapshot(j.job_id);
  const r=await edit(j.job_id,oneTime({schedule_mode:'ALL'}));assert.equal(r.status,200,JSON.stringify(r.body));const next=r.body.data;
  assert.equal(next.schedule_type,'ONE_TIME');assert.equal(next.schedule_mode,'ALL');assert.equal(next.status,'RECRUITING');assert.equal(next.moderation_status,'PENDING');assert.equal(next.moderated_at,null);assert.equal(next.moderated_by,null);assert.equal(next.moderation_reason,null);assert.equal(next.title,j.title);assert.notEqual(next.time_slots[0].job_slot_id,old.time_slots[0].job_slot_id);
  await moderate(j.job_id,'REJECTED');const mode=await edit(j.job_id,{schedule_mode:'ANY'});assert.equal(mode.status,200);assert.equal(mode.body.data.moderation_reason,null);assert.deepEqual(mode.body.data.time_slots,next.time_slots);
  const saved=await snapshot(j.job_id);for(const body of [{time_slots:[]},{schedule_type:'WEEKLY'},{salary_min:'99999'},{province_code:location.province_code}])assert.equal((await edit(j.job_id,body)).status,400);
  assert.deepEqual(await snapshot(j.job_id),saved);
  assert.equal((await edit(j.job_id,{})).body.error.code,'EMPTY_PATCH');assert.equal((await edit(j.job_id,{status:'FILLED'})).body.error.code,'FIELD_NOT_ALLOWED');
});
test('D07A PATCH role, ownership, lifecycle, account lock and stale version guards',async()=>{
  const j=await create();assert.equal((await edit(j.job_id,{schedule_mode:'ALL'},other)).body.error.code,'RESOURCE_FORBIDDEN');
  for(const actor of [student,admin])assert.equal((await edit(j.job_id,{schedule_mode:'ALL'},actor)).body.error.code,'ROLE_FORBIDDEN');
  assert.equal((await edit('9223372036854775807',{schedule_mode:'ALL'})).body.error.code,'JOB_NOT_FOUND');assert.equal((await edit('01',{schedule_mode:'ALL'})).body.error.code,'INVALID_ID');
  await db.query("UPDATE job_posts SET status='FILLED' WHERE job_id=$1",[j.job_id]);assert.equal((await edit(j.job_id,{schedule_mode:'ALL'})).body.error.code,'JOB_NOT_EDITABLE');
  const actor=await user('EMPLOYER');await db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='Fixture',token_version=token_version+1 WHERE user_id=$1",[actor.user_id,admin.user_id]);
  assert.equal((await edit(j.job_id,{schedule_mode:'ALL'},actor)).body.error.code,'ACCOUNT_LOCKED');await db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[actor.user_id]);assert.equal((await edit(j.job_id,{schedule_mode:'ALL'},actor)).body.error.code,'INVALID_TOKEN');
  assert.equal((await request('/api/jobs/'+j.job_id,{headers:{Authorization:'Bearer invalid'}})).body.error.code,'INVALID_TOKEN');
});
test('D07A any application locks all edits, preserves slot IDs/selected history; owner editability header',async()=>{
  for(const status of ['PENDING','APPROVED','REJECTED','JOB_EXPIRED']) {
    const j=await create();await apply(j.job_id,status);const old=await snapshot(j.job_id),selected=(await db.query('SELECT * FROM application_selected_slots WHERE job_slot_id=$1',[old.time_slots[0].job_slot_id])).rows;
    const get=await request('/api/jobs/'+j.job_id);assert.equal(get.headers.get('x-job-edit-locked'),'true');assert.equal(Object.hasOwn(get.body,'editLocked'),false);
    assert.equal((await edit(j.job_id,{schedule_mode:j.schedule_mode})).body.error.code,'SCHEDULE_LOCKED');assert.equal((await edit(j.job_id,{salary_min:j.salary_min})).body.error.code,'MODERATION_EDIT_NOT_ALLOWED');assert.deepEqual(await snapshot(j.job_id),old);assert.deepEqual((await db.query('SELECT * FROM application_selected_slots WHERE job_slot_id=$1',[old.time_slots[0].job_slot_id])).rows,selected);
    const history=await request('/api/jobs/'+j.job_id,{actor:student});assert.equal(history.status,200);assert.equal(history.headers.get('x-job-edit-locked'),null);assert.equal(Object.hasOwn(history.body.data,'moderation_reason'),false);
  }
});
test('D07A job and slot SQL failures roll back create and replacement, releasing locks',async()=>{
  const j=await create();await moderate(j.job_id);const old=await snapshot(j.job_id);
  for(const action of ['create','edit']) {
    let inserts=0;
    const faulty={connect:async()=>{const c=await db.connect();return {release:()=>c.release(),query:async(sql,args)=>{if(sql.startsWith('INSERT INTO job_time_slots') && ++inserts===2)throw Error('D07A_INJECTED_SLOT_FAILURE');return c.query(sql,args);}};}};
    const service=employerJobService({db:faulty}),body=oneTime({time_slots:[onceSlot(),onceSlot('2099-01-03T08:00:00Z','2099-01-03T09:00:00Z')]});
    const count=(await db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[employer.user_id])).rows[0].n;
    await assert.rejects(action==='create'?service.create(claims(employer),jobInput(input(body))):service.update(claims(employer),j.job_id,jobInput(body,{partial:true})),/D07A_INJECTED_SLOT_FAILURE/);
    assert.equal((await db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[employer.user_id])).rows[0].n,count);assert.deepEqual(await snapshot(j.job_id),old);
    const c=await db.connect();try{await c.query('BEGIN');await c.query('SELECT 1 FROM job_posts WHERE job_id=$1 FOR UPDATE NOWAIT',[j.job_id]);await c.query('ROLLBACK');}finally{c.release();}
  }
});
test('D07A application committed while PATCH waits for job lock is rechecked; auth rechecked after wait',async()=>{
  const j=await create(),blocker=await db.connect();let writer;
  const wrapped={connect:async()=>writer=await db.connect()};
  async function waitLock() {for(let i=0;i<150;i++){if(writer && (await db.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'",[writer.processID])).rowCount)return;await new Promise(r=>setTimeout(r,20));}throw Error('Expected lock wait');}
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM job_posts WHERE job_id=$1 FOR UPDATE',[j.job_id]);
    const pending=assert.rejects(employerJobService({db:wrapped}).update(claims(employer),j.job_id,{schedule_mode:'ALL'}),e=>e.code==='SCHEDULE_LOCKED');await waitLock();
    await blocker.query("INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) VALUES($1,$2,$3,'fixture.pdf','application/pdf',12)",[j.job_id,student.user_id,prefix+'-race-cv-'+j.job_id]);await blocker.query('COMMIT');await pending;assert.equal((await snapshot(j.job_id)).schedule_mode,'ANY');
    writer=null;await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[employer.user_id]);
    const stale=assert.rejects(employerJobService({db:wrapped}).update(claims(employer),j.job_id,{schedule_mode:'ALL'}),e=>e.code==='INVALID_TOKEN');await waitLock();await blocker.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[employer.user_id]);await blocker.query('COMMIT');await stale;
    employer=(await db.query('SELECT * FROM users WHERE user_id=$1',[employer.user_id])).rows[0];
  }finally{await blocker.query('ROLLBACK');blocker.release();}
});
test('D07A legacy reads never infer slots, schedule-only upgrade preserves legacy location/category',async()=>{
  const {rows:[j]}=await db.query(`INSERT INTO job_posts(employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail) VALUES($1,$2,'Legacy','Legacy','CN 22:00-02:00',1,2,'HOUR','Legacy city','Legacy') RETURNING job_id`,[employer.user_id,category.category_id]);
  const legacy=await snapshot(j.job_id);assert.equal(legacy.schedule_type,null);assert.equal(legacy.schedule_mode,'ANY');assert.deepEqual(legacy.time_slots,[]);
  await db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[category.category_id]);
  const upgraded=await edit(j.job_id,weekly());assert.equal(upgraded.status,200);assert.equal(upgraded.body.data.city,'Legacy city');assert.equal(upgraded.body.data.province_code,null);assert.equal(upgraded.body.data.time_slots.length,1);
  await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category.category_id]);
});
test('D07A real DB slot shape NULL and unique constraints reject invalid data with rollback',async()=>{
  const j=await create(),c=await db.connect();try{await c.query('BEGIN');for(const sql of ["INSERT INTO job_time_slots(job_id,start_time,end_time) VALUES($1,'08:00','09:00')","INSERT INTO job_time_slots(job_id,day_of_week,start_time,end_time) VALUES($1,7,'22:00','02:00')"]){await c.query('SAVEPOINT bad');await assert.rejects(c.query(sql,[j.job_id]),e=>['23514','23505'].includes(e.code));await c.query('ROLLBACK TO bad');}await c.query('ROLLBACK');}finally{c.release();}
});
test('D07A schedule filter same-slot conjunction, effective dates, local day and overnight containment',()=>{
  const w=weekly({time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'},{day_of_week:1,start_time:'08:00',end_time:'12:00'}]});
  assert.equal(matchesSchedule(w,{day_of_week:'7',time_from:'21:00',time_to:'03:00'}),true);assert.equal(matchesSchedule(w,{day_of_week:'7',time_from:'07:00',time_to:'13:00'}),false);
  assert.equal(matchesSchedule(w,{date_from:'2098-01-01',date_to:'2098-12-31'}),false);assert.equal(matchesSchedule(w,{date_from:'2099-01-04',date_to:'2099-01-04',day_of_week:'7'}),true);
  const j=oneTime({time_slots:[onceSlot('2099-01-04T15:00:00Z','2099-01-04T19:00:00Z')]});assert.equal(matchesSchedule(j,{day_of_week:'7',date_from:'2099-01-04',date_to:'2099-01-04',time_from:'21:00',time_to:'03:00'}),true);assert.equal(matchesSchedule(j,{time_from:'22:00',time_to:'01:59'}),false);
  assert.equal(matchesSchedule({schedule_type:null,time_slots:[]},{schedule_type:'WEEKLY'}),false);
  assert.equal(validateSchedule(weekly()).schedule_end_date,null);
});
test('D07A edit return-to is internal and employer-only',async()=>{
  const {safeReturnTo}=await import('../../frontend/src/auth/returnTo.js');const url='/employer/jobs/123/edit';assert.equal(safeReturnTo(url,'EMPLOYER'),url);for(const role of ['STUDENT','ADMIN'])assert.equal(safeReturnTo(url,role),null);for(const path of [url+'?x=1','/employer/jobs/01/edit','//evil.invalid'+url,'/employer/jobs/9223372036854775808/edit'])assert.equal(safeReturnTo(path,'EMPLOYER'),null);
});
