'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const {once}=require('node:events');
const {openJobFixture,closeJobFixture}=require('./helpers/jobFixture');
const {jobTestApp}=require('./helpers/jobTestApp');
const {eligibleForList,canReadPublicDetail,hasFutureSlot}=require('../src/services/jobVisibility');
const {jobQuery}=require('../src/validators/jobQueryValidator');
let db,server,base;
test.before(async()=>{db=await openJobFixture();server=jobTestApp(db).listen(0,'127.0.0.1');await once(server,'listening');base=`http://127.0.0.1:${server.address().port}`;});
test.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(db)await closeJobFixture(db);});
const get=async(path,options)=>{const response=await fetch(base+path,options);return {status:response.status,body:await response.json()};};
test('D01 PostgreSQL + HTTP: default visibility, stable pagination, exact summary DTO',async()=>{
  const {status,body}=await get('/api/jobs');assert.equal(status,200);assert.deepEqual(body.meta,{page:1,size:20,total_elements:8,total_pages:1});
  assert.deepEqual(body.data.map(j=>j.job_id),['308','307','306','305','304','303','302','301']);
  const keys=['job_id','employer','category','title','work_time','salary_min','salary_max','salary_unit','currency','city','location_detail','status','schedule_type','schedule_start_date','schedule_end_date','completed_at','cancelled_at','created_at','updated_at','province_code','ward_code','moderation_status'];
  for(const job of body.data){assert.deepEqual(Object.keys(job).sort(),keys.sort());assert.equal(typeof job.salary_min,'string');assert.equal(typeof job.job_id,'string');assert.equal(job.employer.logo_url,null);assert.equal(job.province_code,null);assert.match(job.created_at,/Z$/);}
  const second=await get('/api/jobs?page=2&size=3');assert.deepEqual(second.body.data.map(j=>j.job_id),['305','304','303']);assert.equal(second.body.meta.total_pages,3);
  const empty=await get('/api/jobs?page=99');assert.deepEqual(empty.body.data,[]);assert.equal(empty.body.meta.total_elements,8);
});
test('D01 PostgreSQL + HTTP: list predicate differs from detail; five states, pending/rejected/locked hidden',async()=>{
  for(const id of ['309','314','315','316']) assert.equal((await get('/api/jobs/'+id)).status,200,id);
  for(const id of ['310','311','312','313','999']) {const r=await get('/api/jobs/'+id);assert.equal(r.status,404,id);assert.equal(r.body.error.code,'JOB_NOT_FOUND');}
  assert.deepEqual((await get('/api/jobs?status=FILLED')).body.data.map(j=>j.job_id),['309']);
});
test('D01 PostgreSQL + HTTP: detail slot shape, night/Sunday, legacy, started+future, no internal metadata',async()=>{
  const weekly=(await get('/api/jobs/301')).body.data;
  assert(weekly.time_slots.some(s=>s.day_of_week===7&&s.start_time==='22:00'&&s.end_time==='02:00'));
  for(const s of weekly.time_slots) assert.deepEqual(Object.keys(s).sort(),['day_of_week','end_time','job_slot_id','start_time']);
  const once=(await get('/api/jobs/302')).body.data;assert.equal(once.time_slots.length,2);
  for(const s of once.time_slots){assert.deepEqual(Object.keys(s).sort(),['end_at','job_slot_id','start_at']);assert.match(s.start_at,/Z$/);}
  const legacy=(await get('/api/jobs/303')).body.data;assert.equal(legacy.schedule_type,null);assert.deepEqual(legacy.time_slots,[]);assert.equal(legacy.schedule_start_date,null);assert.equal(legacy.schedule_mode,'ANY');
  assert.equal((await get('/api/jobs/314')).body.data.cancel_reason,'Lý do hủy minh họa');assert.equal(weekly.cancel_reason,null);
  const full=JSON.stringify([weekly,once,legacy]);assert.doesNotMatch(full,/password_hash|token_version|moderation_reason|moderated_at|moderated_by|account_status|employer_role|storage_key|INTERNAL_FIXTURE/);
});
test('D01 PostgreSQL + HTTP: IDs, pagination, duplicate/unknown query, GET body and auth never downgraded',async()=>{
  for(const id of ['0','01','-1','abc','9223372036854775808']){const r=await get('/api/jobs/'+id);assert.equal(r.status,400);assert.equal(r.body.error.code,'INVALID_ID');}
  for(const q of ['page=0','size=101','page=1&page=2','foo=1','page[]=1','page=9007199254740991&size=100','keyword=%00','salary_min=1','time_from=08:00','locations=%7B%7D']){const r=await get('/api/jobs?'+q);assert.equal(r.status,400,q);assert.equal(r.body.error.code,'INVALID_QUERY');assert(Array.isArray(r.body.error.details));assert(r.body.trace_id);}
  for(const path of ['/api/jobs','/api/jobs/301']){const r=await get(path,{headers:{Authorization:'Bearer invalid'}});assert.equal(r.status,401);assert.equal(r.body.error.code,'INVALID_TOKEN');}
  const http=require('node:http');await new Promise((resolve,reject)=>{const req=http.request(base+'/api/jobs',{method:'GET',headers:{'Content-Length':'2'}},res=>{assert.equal(res.statusCode,400);res.resume();res.on('end',resolve);});req.on('error',reject);req.end('{}');});
});
test('D07: contract query shapes and keyword filtering',async()=>{
  const valid=['keyword=ban','salary_min=0&salary_unit=HOUR','locations=[]','date_from=2026-11-24&date_to=2026-11-25&time_from=22:00&time_to=02:00'];
  for(const q of valid) assert.doesNotThrow(()=>jobQuery(new URLSearchParams(q)));
  for(const q of ['date_from=2026-02-30&date_to=2026-03-01','locations=[]&city=HaNoi','salary_min=20&salary_max=10&salary_unit=HOUR','time_from=24:00&time_to=02:00&day_of_week=7','locations='+encodeURIComponent(JSON.stringify([{province_code:'01',ward_codes:['00004','00004']}]))]) assert.throws(()=>jobQuery(new URLSearchParams(q)));
  const r=await get('/api/jobs?keyword=ban');assert.equal(r.status,200);assert.deepEqual(r.body.data.map(job=>job.job_id),['303','301']);
  const accented=await get('/api/jobs?keyword='+encodeURIComponent('bán'));assert.deepEqual(accented.body.data.map(job=>job.job_id),r.body.data.map(job=>job.job_id));
});
test('D01: weekly effective dates, exact start boundary, Sunday night and future opportunities',()=>{
  const now=new Date('2026-11-29T15:00:00Z'); // Sunday 22:00 Vietnam
  const job={moderation_status:'APPROVED',employer_role:'EMPLOYER',account_status:'ACTIVE',status:'RECRUITING',schedule_type:'WEEKLY',schedule_start_date:'2026-11-29',schedule_end_date:'2026-11-29',time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}]};
  assert.equal(hasFutureSlot(job,now),false);assert.equal(hasFutureSlot(job,new Date(now-1)),true);
  assert.equal(hasFutureSlot({...job,schedule_end_date:null},now),true);
  assert.equal(eligibleForList({...job,status:'FILLED'},undefined,now),false);assert.equal(canReadPublicDetail({...job,status:'FILLED'}),true);
  assert.equal(hasFutureSlot({schedule_type:'ONE_TIME',time_slots:[{start_at:now.toISOString()}]},now),false);
});
test('D07A API-09 fixture: schedule conjunction, effective dates and Vietnam overnight filter over HTTP',async()=>{
  const getIds=async query=>{const r=await get('/api/jobs?'+new URLSearchParams(query));assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data.map(j=>j.job_id);};
  assert.deepEqual(await getIds({schedule_type:'WEEKLY',day_of_week:'7',time_from:'21:00',time_to:'03:00'}),['307','306','305','304','301']);
  assert.deepEqual(await getIds({schedule_type:'WEEKLY',day_of_week:'7',time_from:'07:00',time_to:'13:00'}),[]);
  assert.deepEqual(await getIds({schedule_type:'WEEKLY',date_from:'2025-01-01',date_to:'2025-12-31'}),[]);
  assert.deepEqual(await getIds({schedule_type:'ONE_TIME',date_from:'2099-01-01',date_to:'2099-01-01',time_from:'21:00',time_to:'03:00'}),['308','302']);
  assert.deepEqual(await getIds({schedule_type:'ONE_TIME',date_from:'2099-01-02',date_to:'2099-01-02',time_from:'00:00',time_to:'03:00'}),[]);
});
