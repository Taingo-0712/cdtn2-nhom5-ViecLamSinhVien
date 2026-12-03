'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict'),{once}=require('node:events');
const {openAvailabilityFixture,weeklySlot}=require('./helpers/availabilityFixture');
const {availabilityService}=require('../src/services/availabilityService');
const {futureSlots}=require('../src/services/jobVisibility');
const {slotMatches,recommend}=require('../src/services/matchingService');
const {readMigrations}=require('../scripts/migrate');
const path=require('node:path');
let f,server,base;
before(async()=>{f=await openAvailabilityFixture();server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(async()=>{if(server)await new Promise(r=>server.close(r));if(f)await f.close();});
async function request(route,{actor=f.a,body,method=body===undefined?'GET':'PUT',headers={}}={}) {
  const response=await fetch(base+route,{method,headers:{...(actor?{Authorization:'Bearer '+f.token(actor)}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:response.status,body:await response.json(),headers:response.headers};
}
const save=(slots,actor)=>request('/api/student/availability',{body:{slots},...(actor?{actor}:{})});
const get=actor=>request('/api/student/availability',actor?{actor}:{});
const recommendations=(query='',actor)=>request('/api/student/job-recommendations?category_id='+f.category.category_id+query,actor?{actor}:{});
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
test('D07B HTTP/PG 0/21/22 slots; one-record night; invalid replacement preserves IDs and rows',async()=>{
  assert.deepEqual((await get()).body.data.slots,[]);
  assert.equal((await save([weeklySlot(7,'21:00','03:00')])).status,200);
  const old=(await get()).body.data.slots;assert.equal(old.length,1);assert.equal(typeof old[0].availability_slot_id,'string');assert.equal(old[0].day_of_week,7);
  for(const body of [{},{slots:null},{slots:{}},{slots:[null]},{slots:[weeklySlot(0)]},{slots:[weeklySlot('1')]},{slots:[weeklySlot(1,'24:00')]},{slots:[weeklySlot(1,'08:00','08:00')]},{slots:[weeklySlot(1,'8:00')]},{slots:[weeklySlot(),weeklySlot()]},{slots:[weeklySlot(7,'21:00','03:00'),weeklySlot(1,'02:00','04:00')]},{slots:[{...weeklySlot(),student_id:f.b.user_id}]},{slots:[],student_id:f.b.user_id}]) {
    const r=await request('/api/student/availability',{body});assert.equal(r.body.error.code,'VALIDATION_ERROR',JSON.stringify(body));assert.deepEqual((await get()).body.data.slots,old);
  }
  const slots=Array.from({length:21},(_,i)=>weeklySlot(Math.floor(i/3)+1,['00:00','08:00','16:00'][i%3],['01:00','09:00','17:00'][i%3]));
  assert.equal((await save(slots)).body.data.slots.length,21);const valid=(await get()).body;
  assert.equal((await save([...slots,weeklySlot(1,'02:00','03:00')])).body.error.code,'VALIDATION_ERROR');assert.deepEqual((await get()).body,valid);
  assert.equal((await save([weeklySlot(1,'07:00','08:00'),weeklySlot(1,'08:00','09:00')])).status,200);
});
test('D07B auth/role/query identity/LOCKED/stale JWT; no private metadata',async()=>{
  await save([weeklySlot(7,'21:00','03:00')]);await save([weeklySlot(1,'07:00','11:00')],f.b);
  assert.notDeepEqual((await get()).body,(await get(f.b)).body);
  for(const route of ['/api/student/availability','/api/student/job-recommendations']) {
    assert.equal((await request(route,{actor:null})).body.error.code,'AUTH_REQUIRED');
    for(const actor of [f.owner,f.admin])assert.equal((await request(route,{actor})).body.error.code,'ROLE_FORBIDDEN');
    assert.equal((await request(route+'?student_id='+f.b.user_id)).body.error.code,'INVALID_QUERY');
  }
  assert.equal((await save([],f.owner)).body.error.code,'ROLE_FORBIDDEN');
  const old=(await get(f.b)).body;
  await f.db.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_at=now(),locked_by=$2,lock_reason='FIXTURE' WHERE user_id=$1",[f.b.user_id,f.admin.user_id]);
  assert.equal((await get(f.b)).body.error.code,'ACCOUNT_LOCKED');assert.equal((await save([],f.b)).body.error.code,'ACCOUNT_LOCKED');
  await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.b.user_id]);assert.equal((await get(f.b)).body.error.code,'INVALID_TOKEN');f.b.token_version++;
  assert.deepEqual((await get(f.b)).body,old);
  const r=await get();assert.match(r.headers.get('cache-control'),/no-store/);assert.doesNotMatch(JSON.stringify(r.body),/student_id|password|token_version|storage_key/);
});
test('D07B actual PostgreSQL failed second INSERT rolls back DELETE and first INSERT',async()=>{
  const old=(await get()).body;let inserted=0;
  const fault={async connect(){const client=await f.db.connect();return {query(sql,values){if(sql.startsWith('INSERT INTO student_availability_slots') && ++inserted===2)throw Error('FIXTURE_INSERT_FAILURE');return client.query(sql,values);},release(){client.release();}};}};
  await assert.rejects(availabilityService({db:fault}).replace(claims(f.a),[weeklySlot(1),weeklySlot(3)]),/FIXTURE_INSERT_FAILURE/);
  assert.deepEqual((await get()).body,old);assert.equal((await save([weeklySlot(7,'21:00','03:00')])).status,200);
});
test('D07B concurrent PUT serializes complete sets; rechecks version after waiting for user lock',async()=>{
  const sets=[[weeklySlot(1),weeklySlot(3)],[weeklySlot(2),weeklySlot(4),weeklySlot(6)]];
  const responses=await Promise.all(sets.map(s=>save(s)));assert.ok(responses.every(r=>r.status===200));
  const rows=(await get()).body.data.slots.map(({availability_slot_id,...s})=>s);assert.ok(sets.some(s=>JSON.stringify(s)===JSON.stringify(rows)));
  const old=(await get()).body,blocker=await f.db.connect();
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT user_id FROM users WHERE user_id=$1 FOR UPDATE',[f.a.user_id]);
    let started;const waiting=new Promise(r=>{started=r;});
    const proxy={async connect(){const c=await f.db.connect();return {query(sql,values){if(/FOR UPDATE/.test(sql))started();return c.query(sql,values);},release(){c.release();}};}};
    const pending=availabilityService({db:proxy}).replace(claims(f.a),[]);await waiting;
    await blocker.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[f.a.user_id]);await blocker.query('COMMIT');
    await assert.rejects(pending,e=>e.code==='INVALID_TOKEN');f.a.token_version++;
    assert.deepEqual((await get()).body,old);
  } finally {await blocker.query('ROLLBACK');blocker.release();}
});
test('D07B API-26 A/B personalized ANY 50%, ALL excluded; night single slot and previous-day containment',async()=>{
  await save([weeklySlot(7,'21:00','03:00')]);await save([weeklySlot(1,'07:00','11:00')],f.b);
  const r=await recommendations(),items=r.body.data,ids=items.map(i=>i.job.job_id);
  assert.equal(r.status,200);assert.ok(ids.includes(f.ids.night));assert.ok(ids.includes(f.ids.monday));assert.ok(!ids.includes(f.ids.all));assert.ok(!ids.includes(f.ids.day));
  const any=items.find(i=>i.job.job_id===f.ids.any);assert.equal(any.match_percent,50);assert.equal(any.matched_slots_count,1);assert.equal(any.total_slots_count,2);assert.equal(any.matched_slots[0].day_of_week,7);
  const other=(await recommendations('',f.b)).body.data.map(i=>i.job.job_id);assert.ok(other.includes(f.ids.day));assert.ok(!other.includes(f.ids.night));
  assert.doesNotMatch(JSON.stringify(r.body),/password_hash|storage_key|token_version|moderation_reason|availability_slot_id/);
  assert.equal(typeof any.job.salary_min,'string');assert.equal(typeof any.job.employer.user_id,'string');
});
test('D07B partial overlap or adjacent availability must not combine to cover a shift',async()=>{
  for(const slots of [[weeklySlot(1,'07:00','09:00')],[weeklySlot(1,'07:00','09:00'),weeklySlot(1,'09:00','11:00')]]) {
    await save(slots);assert.ok(!(await recommendations()).body.data.some(i=>i.job.job_id===f.ids.day));
  }
});
test('D07B ONE_TIME local Vietnam weekday, future-only numerator/denominator; no multi-day folding',async()=>{
  await save([weeklySlot(7,'21:00','03:00')]);
  const item=(await recommendations()).body.data.find(i=>i.job.job_id===f.ids.once);assert.ok(item);assert.equal(item.match_percent,100);assert.equal(item.total_slots_count,1);assert.equal(item.matched_slots_count,1);assert.ok(item.matched_slots[0].start_at.endsWith('Z'));
  // UTC Sunday 18:00 is Monday 01:00 in Vietnam, covered by Sunday availability.
  const s={start_at:'2099-01-04T18:00:00Z',end_at:'2099-01-04T19:00:00Z'};
  const day=new Date(Date.parse(s.start_at)+7*3600000).getUTCDay()||7;
  assert.equal(slotMatches(s,'ONE_TIME',[weeklySlot(day,'00:00','03:00')]),true);
  assert.equal(slotMatches({...s,end_at:'2099-01-06T19:00:00Z'},'ONE_TIME',[weeklySlot(day,'00:00','03:00')]),false);
});
test('D07B weekly effective dates and exact start boundary; ALL only counts future occurrences',()=>{
  const now=new Date('2026-11-30T01:00:00Z'); // Monday 08:00 Vietnam
  const job={schedule_type:'WEEKLY',schedule_start_date:'2026-11-30',schedule_end_date:'2026-12-06',time_slots:[{job_slot_id:'1',...weeklySlot(1,'08:00','10:00')},{job_slot_id:'2',...weeklySlot(7,'22:00','02:00')}]};
  assert.deepEqual(futureSlots(job,now).map(s=>s.job_slot_id),['2']);assert.equal(futureSlots({...job,schedule_end_date:null},now).length,2);
  assert.equal(futureSlots({...job,schedule_end_date:'2026-11-30'},now).length,0);
  assert.equal(futureSlots({...job,schedule_start_date:'2026-12-01',schedule_end_date:'2026-12-02'},now).length,0);
  assert.equal(futureSlots({schedule_type:'ONE_TIME',time_slots:[{start_at:now.toISOString()}]},now).length,0);
});
test('D07B eligibility excludes pending/rejected/legacy/no slots/expired/locked employer',async()=>{
  await save([weeklySlot(7,'21:00','03:00')]);const ids=(await recommendations()).body.data.map(i=>i.job.job_id);
  for(const key of ['pending','rejected','legacy','empty','expired','filled'])assert.ok(!ids.includes(f.ids[key]),key);
  try {
    await f.db.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_at=now(),locked_by=$2,lock_reason='FIXTURE' WHERE user_id=$1",[f.owner.user_id,f.admin.user_id]);
    assert.deepEqual((await recommendations()).body.data,[]);
  } finally {await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.owner.user_id]);f.owner.token_version++;}
});
test('D07B query validation, AND locations/category/city, percentage/sort/pagination',async()=>{
  await save([weeklySlot(7,'21:00','03:00')]);
  for(const query of ['&page=0','&size=101','&page=1&page=2','&city='+encodeURIComponent('x'.repeat(101)),'&status=RECRUITING','&student_id=1','&locations=broken','&locations=[]&city=A','&locations='+encodeURIComponent(JSON.stringify([{province_code:f.location.province_code,ward_codes:['NOT_VALID']}]))])assert.equal((await recommendations(query)).body.error.code,'INVALID_QUERY',query);
  const locations=encodeURIComponent(JSON.stringify([{province_code:f.location.province_code,ward_codes:[f.location.ward_code]}]));
  const all=(await recommendations('&locations='+locations)).body;
  assert.ok(all.data.length>=4);assert.deepEqual((await recommendations('&city=wrong')).body.data,[]);
  assert.deepEqual((await recommendations('&city='+encodeURIComponent('tỉnh d07b fixture'))).body.data,all.data);
  const first=(await recommendations('&size=1')).body,second=(await recommendations('&size=1&page=2')).body;
  assert.equal(first.meta.total_elements,all.meta.total_elements);assert.equal(first.data[0].job.job_id,all.data[0].job.job_id);assert.equal(second.data[0].job.job_id,all.data[1].job.job_id);
  for(let i=1;i<all.data.length;i++)assert.ok(all.data[i-1].match_percent>=all.data[i].match_percent);
  const jobs=all.data.map(i=>({...i.job,employer_id:i.job.employer.user_id,display_name:i.job.employer.display_name,category_id:i.job.category.category_id,category_name:i.job.category.name,employer_role:'EMPLOYER',account_status:'ACTIVE',schedule_mode:'ANY',time_slots:[{job_slot_id:'1',...weeklySlot()}]}));
  jobs[0].job_id='9007199254740993';jobs[1].job_id='9007199254740994';jobs[0].created_at=jobs[1].created_at='2020-01-01T00:00Z';
  const sorted=recommend(jobs.slice(0,2),[weeklySlot(7,'21:00','03:00')],{page:1,size:20});assert.equal(sorted.data[0].job.job_id,'9007199254740994');
});
test('D07B clear [] keeps public discovery/detail available; D08 application remains outside this scope',async()=>{
  assert.deepEqual((await save([])).body.data.slots,[]);assert.deepEqual((await recommendations()).body.data,[]);
  const list=await request('/api/jobs?category_id='+f.category.category_id);assert.ok(list.body.data.some(j=>j.job_id===f.ids.all));
  assert.equal((await request('/api/jobs/'+f.ids.all)).status,200);
  assert.equal((await recommendations('&page=2')).body.meta.total_elements,0);
});
test('D07B actual schema preserves V001-V012 checksums, availability FK/unique/night support',async()=>{
  const migrations=(await readMigrations(path.join(__dirname,'../migrations'))).filter(m=>m.version<='012');
  const rows=(await f.db.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
  assert.ok(rows.length>=migrations.length);for(const m of migrations)assert.equal(rows.find(r=>r.version===m.version).checksum,m.checksum);
  const constraints=(await f.db.query("SELECT contype,pg_get_constraintdef(oid) definition FROM pg_constraint WHERE conrelid='public.student_availability_slots'::regclass")).rows;
  assert.ok(constraints.some(r=>r.contype==='f' && r.definition.includes('student_profiles')));assert.ok(constraints.some(r=>r.contype==='u'));
});
test('D07B HTTP JSON/media/body/query errors cannot change availability',async()=>{
  const old=(await get()).body;
  assert.equal((await request('/api/student/availability?page=1',{body:{slots:[]}})).body.error.code,'INVALID_QUERY');
  assert.equal((await request('/api/student/availability',{body:{slots:[]},headers:{'Content-Type':'text/plain'}})).status,415);
  const malformed=await fetch(base+'/api/student/availability',{method:'PUT',headers:{Authorization:'Bearer '+f.token(f.a),'Content-Type':'application/json'},body:'{'});
  assert.equal(malformed.status,400);assert.equal((await malformed.json()).error.code,'VALIDATION_ERROR');
  const http=require('node:http');
  for(const route of ['/api/student/availability','/api/student/job-recommendations']) {
    const result=await new Promise((resolve,reject)=>{const req=http.request(base+route,{method:'GET',headers:{Authorization:'Bearer '+f.token(f.a),'Content-Type':'application/json','Content-Length':'2'}},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(body)}));});req.on('error',reject);req.end('{}');});
    assert.equal(result.status,400);assert.equal(result.body.error.code,'INVALID_QUERY');
  }
  assert.deepEqual((await get()).body,old);
});
test('D07B percentage rounds 1/3 to 33 and 2/3 to 67; ALL appears when every slot fits',async()=>{
  await save([weeklySlot(7,'21:00','03:00')]);
  const third=await f.job('D07B rounding 33%',{slots:[weeklySlot(),weeklySlot(1,'08:00','09:00'),weeklySlot(2,'08:00','09:00')]});
  assert.equal((await recommendations()).body.data.find(i=>i.job.job_id===third).match_percent,33);
  await save([weeklySlot(7,'21:00','03:00'),weeklySlot(1,'07:00','10:00')]);
  assert.equal((await recommendations()).body.data.find(i=>i.job.job_id===third).match_percent,67);
  assert.ok((await recommendations()).body.data.some(i=>i.job.job_id===f.ids.all));
});
test('D07B target runtime READ ONLY: real student API-24/26, migration checksums and 13-table digests unchanged',async()=>{
  const {getPool,closePool}=require('../src/config/db'),{createApp}=require('../src/app'),{signToken}=require('../src/config/jwt');
  const {SECRET}=require('./helpers/registrationFixture');
  const client=await getPool().connect();let runtime;
  try {
    await client.query('SET default_transaction_read_only=on');
    assert.equal((await client.query('SELECT current_database() name')).rows[0].name,'student_jobs_nhom5_v4');
    const tables=['users','student_profiles','employer_profiles','job_categories','job_posts','job_time_slots','student_availability_slots','applications','application_selected_slots','reviews','notifications','administrative_provinces','administrative_wards'];
    async function digest(){const result=[];for(const table of tables)result.push((await client.query(`SELECT count(*)::text count,md5(COALESCE(string_agg(to_jsonb(t)::text,'|' ORDER BY to_jsonb(t)::text),'')) digest FROM public.${table} t`)).rows[0]);return result;}
    const before=await digest(),student=(await client.query("SELECT * FROM users WHERE role='STUDENT' AND account_status='ACTIVE' ORDER BY user_id LIMIT 1")).rows[0];assert.ok(student,'Target checkpoint must have a student fixture.');
    const adapter={query:(...args)=>client.query(...args),async connect(){return {query:(...args)=>client.query(...args),release(){}};}};
    runtime=createApp({authDb:adapter,locationDb:adapter,jwtSecret:SECRET,probe:async()=>{}}).listen(0,'127.0.0.1');await once(runtime,'listening');
    const url='http://127.0.0.1:'+runtime.address().port;
    for(const route of ['/api/student/availability','/api/student/job-recommendations']) {
      const r=await fetch(url+route,{headers:{Authorization:'Bearer '+signToken(student,SECRET)}});assert.equal(r.status,200);const body=await r.json();assert.ok(route.endsWith('availability')?Array.isArray(body.data.slots):Array.isArray(body.data));
    }
    assert.deepEqual(await digest(),before);
    assert.equal((await client.query('SHOW default_transaction_read_only')).rows[0].default_transaction_read_only,'on');
    const migrations=await readMigrations(path.join(__dirname,'../migrations')),rows=(await client.query('SELECT version,checksum FROM schema_migrations')).rows;
    assert.equal(rows.length,migrations.length);for(const m of migrations)assert.equal(rows.find(r=>r.version===m.version).checksum,m.checksum);
  } finally {if(runtime)await new Promise(r=>runtime.close(r));await client.query('SET default_transaction_read_only=off');client.release();await closePool();}
});
