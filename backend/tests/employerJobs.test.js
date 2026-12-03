'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {readMigrations} = require('../scripts/migrate');
const {openRegistrationFixture,registrationApp,SECRET} = require('./helpers/registrationFixture');
const {signToken} = require('../src/config/jwt');
const {employerJobService} = require('../src/services/jobService');
const {jobInput} = require('../src/validators/jobInputValidator');
const prefix = 'd05-'+Date.now()+'-'+process.pid;
let db,server,base,employer,other,student,admin,category,location,otherWard;
const claims = u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function user(role) {
  const u=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD',$2) RETURNING *",[`${prefix}-${role.toLowerCase()}-${Math.random()}@example.invalid`,role])).rows[0];
  if(role==='EMPLOYER')await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'NTD D05')",[u.user_id]);
  return u;
}
async function request(path,{actor=employer,body,method=body===undefined?'GET':'POST',headers={}}={}) {
  const response=await fetch(base+path,{method,headers:{...(actor?{Authorization:'Bearer '+signToken(actor,SECRET)}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:response.status,body:await response.json(),headers:response.headers};
}
const input = patch=>({title:'  Tin D05  ',description:'Mô tả',work_time:'Ca mô tả',category_id:category.category_id,salary_min:'0',salary_max:'9999999999.99',salary_unit:'HOUR',...location,location_detail:'Địa điểm fixture',schedule_type:'ONE_TIME',time_slots:[{start_at:'2099-12-01T08:00:00+07:00',end_at:'2099-12-01T12:00:00+07:00'}],...patch});
async function job(owner,status='RECRUITING',moderation='PENDING',index=0) {
  return (await db.query(`INSERT INTO job_posts(employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail,status,completed_at,cancelled_at,moderation_status,moderated_at,moderated_by,moderation_reason,created_at,updated_at)
    VALUES($1,$2,$3,'Mô tả','Giữ văn bản legacy',25000.10,30000.20,'HOUR','Legacy city','Fixture',$4,$5,$6,$7,$8,$9,$10,'2026-11-24T00:00:00Z','2026-11-24T00:00:00Z') RETURNING *`,
    [owner.user_id,category.category_id,prefix+' tin '+index,status,status==='COMPLETED'?'2026-11-25T00:00:00Z':null,status==='CANCELLED'?'2026-11-25T00:00:00Z':null,moderation,moderation==='PENDING'?null:'2026-11-25T00:00:00Z',moderation==='PENDING'?null:admin.user_id,moderation==='REJECTED'?'Lý do riêng D05':null])).rows[0];
}
async function waitLock(pid) {
  for(let i=0;i<150;i++) {
    if(pid() && (await db.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'",[pid()])).rowCount)return;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Error('Expected PostgreSQL lock wait.');
}
before(async()=>{
  db=await openRegistrationFixture();employer=await user('EMPLOYER');other=await user('EMPLOYER');student=await user('STUDENT');admin=await user('ADMIN');
  category=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING *',[prefix])).rows[0];
  location=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active ORDER BY ward_code LIMIT 1')).rows[0];
  otherWard=(await db.query('SELECT ward_code FROM administrative_wards WHERE province_code<>$1 AND is_active LIMIT 1',[location.province_code])).rows[0].ward_code;
  server=registrationApp(db).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.end();});
test('D05 API-12 owner-only, all lifecycle/moderation states, AND filters, stable pagination and DTO',async()=>{
  const expected=[];
  for(const s of ['RECRUITING','FILLED','COMPLETED','EXPIRED','CANCELLED'])for(const m of ['PENDING','APPROVED','REJECTED'])expected.unshift(await job(employer,s,m,expected.length));
  await job(other,'RECRUITING','REJECTED',99);
  const list=await request('/api/employer/jobs');assert.equal(list.status,200);assert.equal(list.headers.get('cache-control'),'no-store');
  assert.deepEqual(list.body.data.map(j=>j.job_id),expected.map(j=>j.job_id));assert.deepEqual(list.body.meta,{page:1,size:20,total_elements:15,total_pages:1});
  const j=list.body.data[0];assert.equal(j.employer.user_id,employer.user_id);assert.equal(j.employer.logo_url,null);assert.equal(j.salary_min,'25000.10');assert.equal(j.salary_max,'30000.20');assert.equal(j.currency,'VND');assert.equal(j.province_code,null);assert.equal(j.ward_code,null);assert.equal(j.schedule_type,null);assert.equal(j.schedule_start_date,null);assert.equal(j.moderated_by,admin.user_id);assert.match(j.created_at,/Z$/);
  assert.equal(j.moderation_reason,'Lý do riêng D05');assert.doesNotMatch(JSON.stringify(list.body),/password_hash|token_version|storage_key|description|time_slots|total_elements.*total_elements/);
  assert.deepEqual(Object.keys(j).sort(),['job_id','employer','category','title','work_time','salary_min','salary_max','salary_unit','currency','city','location_detail','status','schedule_type','schedule_start_date','schedule_end_date','completed_at','cancelled_at','created_at','updated_at','province_code','ward_code','moderation_status','moderation_reason','moderated_at','moderated_by'].sort());
  for(const s of ['RECRUITING','FILLED','COMPLETED','EXPIRED','CANCELLED'])for(const m of ['PENDING','APPROVED','REJECTED']) {
    const response=await request('/api/employer/jobs?'+new URLSearchParams({status:s,moderation_status:m,size:'1'}));
    assert.equal(response.body.meta.total_elements,1);assert.equal(response.body.data[0].status,s);assert.equal(response.body.data[0].moderation_status,m);
  }
  assert.deepEqual((await request('/api/employer/jobs?page=2&size=2')).body.data.map(j=>j.job_id),expected.slice(2,4).map(j=>j.job_id));
  const empty=await request('/api/employer/jobs?page=100&size=2');assert.deepEqual(empty.body.data,[]);assert.equal(empty.body.meta.total_elements,15);
  await db.query('UPDATE job_categories SET name=$2,is_active=false WHERE category_id=$1',[category.category_id,prefix+' renamed']);
  assert.equal((await request('/api/employer/jobs')).body.data[0].category.name,prefix+' renamed');
  assert.equal((await request('/api/jobs',{body:input()})).body.error.code,'CATEGORY_INACTIVE');
  await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category.category_id]);
});
test('D05 writes enforce auth/role/account lock/token version; D07 public list is open',async()=>{
  for(const actor of [null,student,admin])for(const [path,options] of [['/api/employer/jobs',{}],['/api/jobs',{body:input()}]]) {
    const r=await request(path,{actor,...options});assert.equal(r.status,actor?403:401);assert.equal(r.body.error.code,actor?'ROLE_FORBIDDEN':'AUTH_REQUIRED');
  }
  const locked=await user('EMPLOYER');
  await db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='Fixture D05',token_version=token_version+1 WHERE user_id=$1",[locked.user_id,admin.user_id]);
  for(const path of ['/api/employer/jobs','/api/jobs'])assert.equal((await request(path,{actor:locked,...(path==='/api/jobs'?{body:input()}: {})})).body.error.code,'ACCOUNT_LOCKED');
  await db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[locked.user_id]);
  for(const path of ['/api/employer/jobs','/api/jobs'])assert.equal((await request(path,{actor:locked,...(path==='/api/jobs'?{body:input()}: {})})).body.error.code,'INVALID_TOKEN');
  assert.equal((await request('/api/jobs')).status,200);
  const pending=await job(employer,'RECRUITING','PENDING','visibility');
  const detail='/api/jobs/'+pending.job_id;
  for(const actor of [null,other,student])assert.equal((await request(detail,{actor})).status,404);
  assert.equal((await request(detail,{actor:employer})).status,200);
});
test('D05 rejects unknown/duplicate/invalid queries, GET body and non-JSON POST',async()=>{
  for(const q of ['employer_id='+other.user_id,'status=OTHER','status=','moderation_status=other','page=0','page=1.5','size=101','page=9007199254740991&size=100','page=1&page=2','status=RECRUITING&status=FILLED','moderation_status=PENDING&moderation_status=APPROVED','size=%00'])assert.equal((await request('/api/employer/jobs?'+q)).body.error.code,'INVALID_QUERY',q);
  assert.equal((await request('/api/jobs?employer_id=1',{body:input()})).body.error.code,'INVALID_QUERY');
  assert.equal((await request('/api/jobs',{body:input(),headers:{'Content-Type':'text/plain'}})).status,415);
  const http=require('node:http');
  const getBody=await new Promise((resolve,reject)=>{const r=http.request(base+'/api/employer/jobs',{method:'GET',headers:{Authorization:'Bearer '+signToken(employer,SECRET),'Content-Length':'2'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});r.on('error',reject);r.end('{}');});assert.equal(getBody,400);
});
test('D05 content limits, exact decimal, allowlist and missing schedule never write jobs/slots',async()=>{
  const count=async()=>(await db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[employer.user_id])).rows[0].n,before=await count();
  for(const patch of [{title:''},{description:'  '},{work_time:' '},{location_detail:null},{title:'x'.repeat(201)},{description:'x'.repeat(20001)},{work_time:'x'.repeat(5001)},{location_detail:'x'.repeat(256)},{title:'a\u0000b'},{province_code:''},{ward_code:'x'.repeat(17)},{category_id:1},{category_id:'01'},{category_id:'9223372036854775808'},{salary_min:1},{salary_min:'-1'},{salary_min:'1e2'},{salary_min:'1.001'},{salary_max:'10000000000.00'},{salary_min:'2.01',salary_max:'2.00'},{salary_unit:'YEAR'},{schedule_type:null},{schedule_mode:null},{time_slots:[]},{time_slots:Array(22).fill({})}])assert.equal((await request('/api/jobs',{body:input(patch)})).body.error.code,'VALIDATION_ERROR',JSON.stringify(patch));
  for(const field of ['status','employer_id','required_workers','moderation_status','moderated_at','moderated_by','moderation_reason','completed_at','cancelled_at','cancel_reason','storage_key'])assert.equal((await request('/api/jobs',{body:input({[field]:'fake'})})).body.error.code,'FIELD_NOT_ALLOWED',field);
  for(const body of [[],null,{},Object.fromEntries(Object.entries(input()).filter(([k])=>!['time_slots','schedule_type'].includes(k)))])assert.equal((await request('/api/jobs',{body})).body.error.code,'VALIDATION_ERROR');
  assert.equal(await count(),before);
  const r=await request('/api/jobs',{body:input()});assert.equal(r.status,201);assert.equal(r.body.data.moderation_status,'PENDING');assert.equal(r.body.data.time_slots.length,1);assert.equal(Number(await count()),Number(before)+1);
  const normalized=jobInput(input());assert.equal(normalized.title,'Tin D05');assert.equal(normalized.salary_min,'0.00');assert.equal(normalized.salary_max,'9999999999.99');assert.equal(normalized.schedule_mode,'ANY');
});
test('D05 category and province/ward checks; stale choices and city spoofing are rejected',async()=>{
  assert.equal((await request('/api/jobs',{body:input({category_id:'9223372036854775807'})})).body.error.code,'CATEGORY_NOT_FOUND');
  for(const patch of [{ward_code:otherWard},{province_code:'NO_SUCH_PROVINCE'},{ward_code:'NO_SUCH_WARD'},{city:'Spoofed city'}])assert.equal((await request('/api/jobs',{body:input(patch)})).body.error.code,'INVALID_LOCATION');
  const suffix=require('node:crypto').randomBytes(5).toString('hex'),p='D05P'+suffix,w='D05W'+suffix;
  try {
    await db.query("INSERT INTO administrative_provinces(province_code,name,source_version) VALUES($1,'Fixture D05','TEST_ONLY')",[p]);
    await db.query("INSERT INTO administrative_wards(ward_code,province_code,name,source_version,is_active) VALUES($1,$2,'Fixture D05','TEST_ONLY',false)",[w,p]);
    assert.equal((await request('/api/jobs',{body:input({province_code:p,ward_code:w})})).body.error.code,'INVALID_LOCATION');
    await db.query('UPDATE administrative_wards SET is_active=true WHERE ward_code=$1',[w]);await db.query('UPDATE administrative_provinces SET is_active=false WHERE province_code=$1',[p]);
    assert.equal((await request('/api/jobs',{body:input({province_code:p,ward_code:w})})).body.error.code,'INVALID_LOCATION');
  } finally {
    await db.query('DELETE FROM administrative_wards WHERE ward_code=$1 AND province_code=$2',[w,p]);
    await db.query("DELETE FROM administrative_provinces WHERE province_code=$1 AND source_version='TEST_ONLY'",[p]);
  }
});
test('D05 rechecks actor after user lock; category deactivation wins lock race; SQL error releases transaction',async()=>{
  const actor=await user('EMPLOYER'),blocker=await db.connect();let writer;
  const wrapped={query:(...args)=>db.query(...args),connect:async()=>{writer=await db.connect();return writer;}};
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[actor.user_id]);
    const pending=employerJobService({db:wrapped}).create(claims(actor),jobInput(input()));
    const rejected=assert.rejects(pending,e=>e.code==='INVALID_TOKEN');await waitLock(()=>writer?.processID);
    await blocker.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[actor.user_id]);await blocker.query('COMMIT');await rejected;
    writer=undefined;await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM job_categories WHERE category_id=$1 FOR UPDATE',[category.category_id]);
    const race=assert.rejects(employerJobService({db:wrapped}).create(claims(employer),jobInput(input())),e=>e.code==='CATEGORY_INACTIVE');await waitLock(()=>writer?.processID);
    await blocker.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[category.category_id]);await blocker.query('COMMIT');await race;
    await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category.category_id]);
    const faulty={connect:async()=>{const client=await db.connect();return {release:()=>client.release(),query:async(sql,args)=>{const r=await client.query(sql,args);if(sql.includes('FOR SHARE OF p,w'))throw Error('INJECTED_D05_FAILURE');return r;}};}};
    await assert.rejects(employerJobService({db:faulty}).create(claims(employer),jobInput(input())),/INJECTED_D05_FAILURE/);
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE NOWAIT',[employer.user_id]);await blocker.query('SELECT 1 FROM job_categories WHERE category_id=$1 FOR UPDATE NOWAIT',[category.category_id]);await blocker.query('ROLLBACK');
    assert.equal((await db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[actor.user_id])).rows[0].n,'0');
  } finally {await blocker.query('ROLLBACK');blocker.release();}
});
test('D05 V012 on clean and historical schemas: defaults, FK, metadata CHECK, preserved legacy/history',async()=>{
  const migrations=await readMigrations(require('node:path').join(__dirname,'../migrations')),client=await db.connect();
  try {
    for(const legacy of [false,true]) {
      await client.query('BEGIN');await client.query('CREATE SCHEMA d05_migration_test');
      for(const migration of migrations.filter(m=>m.version<'012'))await client.query(migration.sql.replaceAll('public.','d05_migration_test.'));
      if(legacy) {
        await client.query("INSERT INTO d05_migration_test.users(user_id,email,password_hash,role) VALUES(1,'employer@example.invalid','FIXTURE','EMPLOYER'),(2,'student@example.invalid','FIXTURE','STUDENT'),(3,'admin@example.invalid','FIXTURE','ADMIN'); INSERT INTO d05_migration_test.employer_profiles(user_id,display_name) VALUES(1,'Legacy'); INSERT INTO d05_migration_test.student_profiles(user_id,full_name) VALUES(2,'Legacy'); INSERT INTO d05_migration_test.job_categories(category_id,name) VALUES(1,'Legacy'); INSERT INTO d05_migration_test.job_posts(job_id,employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail) VALUES(1,1,1,'Legacy','Legacy','No guessing',1,2,'HOUR','Legacy city','Legacy'); INSERT INTO d05_migration_test.applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) VALUES(1,2,'fixture/private.pdf','fixture.pdf','application/pdf',12)");
      }
      const before=(await client.query('SELECT row_to_json(j) data FROM d05_migration_test.job_posts j')).rows;
      const apps=(await client.query('SELECT row_to_json(a) data FROM d05_migration_test.applications a')).rows;
      await client.query(migrations.find(m=>m.version==='012').sql.replaceAll('public.','d05_migration_test.'));
      const after=(await client.query("SELECT to_jsonb(j)-ARRAY['province_code','ward_code','moderation_status','moderation_reason','moderated_at','moderated_by'] data FROM d05_migration_test.job_posts j")).rows;
      assert.deepEqual(after,before);assert.deepEqual((await client.query('SELECT row_to_json(a) data FROM d05_migration_test.applications a')).rows,apps);
      if(legacy) {
        const j=(await client.query('SELECT * FROM d05_migration_test.job_posts')).rows[0];assert.equal(j.moderation_status,'PENDING');assert.equal(j.province_code,null);assert.equal(j.ward_code,null);assert.equal(j.status,'RECRUITING');assert.equal(j.schedule_type,null);
        const invalid=["moderation_status='WRONG'","moderation_status='APPROVED'","moderated_by=3","moderation_status='REJECTED',moderated_by=3,moderated_at=now(),moderation_reason='   '","ward_code='MISSING'","province_code='MISSING'",`province_code='${location.province_code}',ward_code='${otherWard}'`,"moderation_status='APPROVED',moderated_at=now(),moderated_by=999999"];
        for(const patch of invalid) {await client.query('SAVEPOINT bad');await assert.rejects(client.query('UPDATE d05_migration_test.job_posts SET '+patch),e=>['23514','23503'].includes(e.code));await client.query('ROLLBACK TO bad');}
        await client.query("UPDATE d05_migration_test.job_posts SET moderation_status='APPROVED',moderated_by=3,moderated_at=now()");
        await client.query("UPDATE d05_migration_test.job_posts SET moderation_status='REJECTED',moderation_reason='Lý do'");
        await client.query('UPDATE d05_migration_test.job_posts SET province_code=$1,ward_code=$2',[location.province_code,location.ward_code]);
      }
      await client.query('ROLLBACK');
    }
  } finally {await client.query('ROLLBACK');client.release();}
});
test('D05 return-to allows only employer management routes for the employer role',async()=>{
  const {safeReturnTo}=await import('../../frontend/src/auth/returnTo.js');
  for(const route of ['/employer/jobs','/employer/jobs/new']) {
    assert.equal(safeReturnTo(route,'EMPLOYER'),route);
    for(const role of ['STUDENT','ADMIN'])assert.equal(safeReturnTo(route,role),null);
    assert.equal(safeReturnTo(route+'?employer_id=1','EMPLOYER'),null);
  }
});
