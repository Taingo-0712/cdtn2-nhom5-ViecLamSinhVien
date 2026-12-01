'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const {openRegistrationFixture,registrationApp,SECRET} = require('./helpers/registrationFixture');
const {signToken} = require('../src/config/jwt');
const {adminService} = require('../src/services/adminService');
let db,server,base,admin,otherAdmin,student,employer,location;
const prefix='d15c-'+Date.now()+'-'+process.pid;
const route='/api/admin/job-categories';
const claims=user=>({sub:user.user_id,role:user.role,token_version:user.token_version});
async function user(role) {
  const u=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD',$2) RETURNING *",[`${prefix}-${role.toLowerCase()}-${Math.random()}@example.invalid`,role])).rows[0];
  if(role==='STUDENT')await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'SV D15C')",[u.user_id]);
  if(role==='EMPLOYER')await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'NTD D15C')",[u.user_id]);
  return u;
}
async function request(url,{actor=admin,body,method=body===undefined?'GET':'POST',baseUrl=base,headers={}}={}) {
  const r=await fetch(baseUrl+url,{method,headers:{...(actor?{Authorization:'Bearer '+signToken(actor,SECRET)}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:r.status,headers:r.headers,body:await r.json()};
}
const create=name=>request(route,{body:{name}});
const patch=(id,body,options={})=>request(route+'/'+id,{body,method:'PATCH',...options});
async function category(suffix) {return (await create(prefix+'-'+suffix)).body.data;}
async function waitForLock(pid) {
  for(let i=0;i<150;i++) {
    if(pid() && (await db.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'",[pid()])).rowCount)return;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Error('Expected PostgreSQL lock wait.');
}
before(async()=>{
  db=await openRegistrationFixture();admin=await user('ADMIN');otherAdmin=await user('ADMIN');student=await user('STUDENT');employer=await user('EMPLOYER');
  location=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active ORDER BY ward_code LIMIT 1')).rows[0];
  server=registrationApp(db).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.end();});
test('D15C API-39/40 trim, DTO, rename, deactivate/reactivate and idempotent patches',async()=>{
  const c=await create('  '+prefix+'-Đào tạo  ');assert.equal(c.status,201);
  assert.deepEqual(Object.keys(c.body.data).sort(),['category_id','name','is_active'].sort());assert.equal(c.body.data.name,prefix+'-Đào tạo');assert.equal(c.body.data.is_active,true);assert.match(c.body.data.category_id,/^[1-9]\d*$/);
  const id=c.body.data.category_id;
  assert.equal((await patch(id,{name:'  '+prefix+'-Gia sư  ',is_active:false})).body.data.name,prefix+'-Gia sư');
  assert.equal((await patch(id,{is_active:false})).body.data.is_active,false);
  assert.equal((await patch(id,{is_active:true})).body.data.is_active,true);
  assert.equal((await patch(id,{name:prefix+'-Gia sư'})).status,200);
  assert.equal((await create((prefix+'-').padEnd(100,'x'))).status,201);
});
test('D15C API-07 scopes, API-29 active mapping and API-38 snapshot pagination/filter/order',async()=>{
  const c=await category('filter');await patch(c.category_id,{is_active:false});
  const selection=await request('/api/job-categories',{actor:null}),filter=await request('/api/job-categories?scope=filter',{actor:null});
  assert.equal(selection.status,200);assert.equal(selection.body.meta,undefined);assert.ok(selection.body.data.every(c=>c.is_active));assert.ok(!selection.body.data.some(x=>x.category_id===c.category_id));assert.ok(filter.body.data.some(x=>x.category_id===c.category_id&&!x.is_active));
  const client=await db.connect();let stable;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');stable=registrationApp(client).listen(0,'127.0.0.1');await once(stable,'listening');const baseUrl='http://127.0.0.1:'+stable.address().port;
    const stableSelection=await request('/api/job-categories',{actor:null,baseUrl}),industries=await request('/api/business-industries',{actor:null,baseUrl});assert.deepEqual(industries.body.data,stableSelection.body.data.map(({category_id,name})=>({industry_id:category_id,name})));
    for(const active of [undefined,true,false]) {
      const q=active===undefined?'':`is_active=${active}&`;
      const expected=(await client.query('SELECT category_id,name,is_active FROM job_categories WHERE $1::boolean IS NULL OR is_active=$1 ORDER BY name,category_id',[active??null])).rows;
      const result=await request(route+'?'+q+'size=2',{baseUrl});assert.equal(result.status,200);assert.deepEqual(result.body.data,expected.slice(0,2));assert.equal(result.body.meta.total_elements,expected.length);assert.equal(result.body.meta.total_pages,Math.ceil(expected.length/2));
      assert.deepEqual((await request(route+'?'+q+'size=2&page=2',{baseUrl})).body.data,expected.slice(2,4));
      const empty=await request(route+'?'+q+'page=999999',{baseUrl});assert.deepEqual(empty.body.data,[]);assert.equal(empty.body.meta.total_elements,expected.length);
    }
  } finally {if(stable)await new Promise(resolve=>stable.close(resolve));await client.query('ROLLBACK');client.release();}
});
test('D15C rejects malformed bodies, IDs, queries, media and unauthorized/locked/stale users',async()=>{
  const c=await category('validation');
  for(const actor of [null,student,employer])for(const [url,options] of [[route,{}],[route,{body:{name:prefix+'-denied'}}],[route+'/'+c.category_id,{method:'PATCH',body:{is_active:false}}]]) assert.equal((await request(url,{actor,...options})).status,actor?403:401);
  for(const query of ['scope=','scope=all','scope=selection&scope=filter','is_active=true','x=1','scope=%00selection'])assert.equal((await request('/api/job-categories?'+query)).body.error.code,'INVALID_QUERY');
  for(const query of ['is_active=1','is_active=','is_active=TRUE','is_active=true&is_active=false','page=0','page=1.5','size=101','size=-1','page=9007199254740991&size=100','x=1'])assert.equal((await request(route+'?'+query)).body.error.code,'INVALID_QUERY');
  for(const body of [{},{name:''},{name:'  '},{name:null},{name:1},{name:'a\u0000b'},{name:'x'.repeat(101)},{name:'a',is_active:true},{name:'a',category_id:'1'},[],null])assert.equal((await request(route,{body})).status,400,JSON.stringify(body));
  assert.equal((await patch(c.category_id,{})).body.error.code,'EMPTY_PATCH');
  for(const body of [{name:''},{name:null},{is_active:null},{is_active:'false'},{is_active:0},{category_id:'1'}])assert.equal((await patch(c.category_id,body)).status,400);
  for(const id of ['0','01','abc','9223372036854775808'])assert.equal((await patch(id,{name:'a'})).body.error.code,'INVALID_ID');
  assert.equal((await patch('9223372036854775807',{name:'a'})).body.error.code,'CATEGORY_NOT_FOUND');
  assert.equal((await request(route+'?x=1',{body:{name:'a'}})).body.error.code,'INVALID_QUERY');
  assert.equal((await request(route,{body:{name:'a'},headers:{'Content-Type':'text/plain'}})).status,415);
  const noDelete=await request(route+'/'+c.category_id,{method:'DELETE'});assert.equal(noDelete.status,404);
  const locked=await user('ADMIN');await db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='Fixture D15C',token_version=token_version+1 WHERE user_id=$1",[locked.user_id,admin.user_id]);assert.equal((await request(route,{actor:locked})).body.error.code,'ACCOUNT_LOCKED');
  await db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[locked.user_id]);assert.equal((await request(route,{actor:locked,body:{name:'a'}})).body.error.code,'INVALID_TOKEN');
  assert.equal((await db.query('SELECT is_active FROM job_categories WHERE category_id=$1',[c.category_id])).rows[0].is_active,true);
});
test('D15C duplicate inactive/case/trim names and concurrent creates/renames return 409 atomically',async()=>{
  const c=await category('DuPlicate');await patch(c.category_id,{is_active:false});
  for(const name of [c.name,c.name.toUpperCase(),' '+c.name+' '])assert.equal((await create(name)).body.error.code,'CATEGORY_ALREADY_EXISTS');
  const other=await category('other');assert.equal((await patch(other.category_id,{name:c.name.toUpperCase(),is_active:false})).body.error.code,'CATEGORY_ALREADY_EXISTS');
  assert.equal((await db.query('SELECT is_active FROM job_categories WHERE category_id=$1',[other.category_id])).rows[0].is_active,true);
  const name=prefix+'-concurrent';const responses=await Promise.all([request(route,{actor:admin,body:{name}}),request(route,{actor:otherAdmin,body:{name:name.toUpperCase()}})]);assert.deepEqual(responses.map(x=>x.status).sort(),[201,409]);
  const a=await category('rename-a'),b=await category('rename-b'),rename=prefix+'-renamed';
  const renamed=await Promise.all([patch(a.category_id,{name:rename}),patch(b.category_id,{name:rename.toUpperCase()},{actor:otherAdmin})]);assert.deepEqual(renamed.map(x=>x.status).sort(),[200,409]);
  const merged=await Promise.all([patch(other.category_id,{name:prefix+'-merged'}),patch(other.category_id,{is_active:false},{actor:otherAdmin})]);assert.ok(merged.every(x=>x.status===200));assert.deepEqual((await db.query('SELECT name,is_active FROM job_categories WHERE category_id=$1',[other.category_id])).rows[0],{name:prefix+'-merged',is_active:false});
});
test('D15C deactivate keeps job/application/profile FK and current category name; API-01/06 forbid new inactive choice',async()=>{
  const c=await category('history');
  await db.query('UPDATE employer_profiles SET industry_id=$2 WHERE user_id=$1',[employer.user_id,c.category_id]);
  const job=(await db.query("INSERT INTO job_posts(employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail) VALUES($1,$2,'D15C history','Fixture','Legacy',1,2,'HOUR','Fixture','Fixture') RETURNING job_id",[employer.user_id,c.category_id])).rows[0];
  const app=(await db.query("INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) VALUES($1,$2,$3,'fixture.pdf','application/pdf',12) RETURNING application_id",[job.job_id,student.user_id,prefix+'/private.pdf'])).rows[0];
  const history=async()=>(await db.query('SELECT row_to_json(j) job,row_to_json(a) application,row_to_json(e) employer FROM job_posts j JOIN applications a USING(job_id) JOIN employer_profiles e ON e.user_id=j.employer_id WHERE a.application_id=$1',[app.application_id])).rows[0];
  const before=await history();await patch(c.category_id,{name:prefix+'-history-renamed',is_active:false});assert.deepEqual(await history(),before);
  assert.equal((await db.query('SELECT c.name FROM job_posts j JOIN job_categories c USING(category_id) WHERE job_id=$1',[job.job_id])).rows[0].name,prefix+'-history-renamed');
  assert.equal((await request('/api/employer/profile',{actor:employer,method:'PATCH',body:{industry_id:c.category_id,introduction:'Giữ lĩnh vực cũ'}})).status,200);
  const another=await category('inactive');await patch(another.category_id,{is_active:false});
  assert.equal((await request('/api/employer/profile',{actor:employer,method:'PATCH',body:{industry_id:another.category_id}})).body.error.code,'INDUSTRY_NOT_FOUND');
  const input={role:'EMPLOYER',email:prefix+'-inactive@example.invalid',password:'D15cPassword!',display_name:'Fixture',contact_name:'Fixture',phone:'0901234567',business_type:'COMPANY',industry_id:another.category_id,...location,address_detail:'Fixture'};
  assert.equal((await request('/api/auth/register',{actor:null,body:input})).body.error.code,'INDUSTRY_NOT_FOUND');
  assert.equal((await db.query('SELECT 1 FROM users WHERE email=$1',[input.email])).rowCount,0);
});
test('D15C writes recheck actor after lock and roll back a SQL failure after actual category UPDATE',async()=>{
  const c=await category('rollback'),actor=await user('ADMIN'),blocker=await db.connect();let writer;
  const wrapped={query:(...args)=>db.query(...args),connect:async()=>{writer=await db.connect();return writer;}};
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[actor.user_id]);
    const pending=adminService({db:wrapped}).saveCategory(claims(actor),c.category_id,{name:prefix+'-not-saved'});
    const result=assert.rejects(pending,e=>e.code==='INVALID_TOKEN');await waitForLock(()=>writer?.processID);
    await blocker.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[actor.user_id]);await blocker.query('COMMIT');await result;
  } finally {await blocker.query('ROLLBACK');blocker.release();}
  const failing={connect:async()=>{const client=await db.connect();return {release:()=>client.release(),query:async(sql,values)=>{const r=await client.query(sql,values);if(sql.startsWith('UPDATE job_categories'))throw Error('D15C injected after UPDATE');return r;}};}};
  await assert.rejects(adminService({db:failing}).saveCategory(claims(admin),c.category_id,{name:prefix+'-not-saved',is_active:false}),/D15C injected/);
  assert.deepEqual((await db.query('SELECT category_id,name,is_active FROM job_categories WHERE category_id=$1',[c.category_id])).rows[0],c);
});
test('D15C category deactivation wins race with API-01/06; waiting choices recheck active state',async()=>{
  for(const registering of [true,false]) {
    const c=await category('race-'+registering),blocker=await db.connect();let writer;
    const wrapped={query:(...args)=>db.query(...args),connect:async()=>{writer=await db.connect();return writer;}};
    const app=registrationApp(wrapped).listen(0,'127.0.0.1');await once(app,'listening');const baseUrl='http://127.0.0.1:'+app.address().port;
    try {
      await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM job_categories WHERE category_id=$1 FOR UPDATE',[c.category_id]);
      const body=registering?{role:'EMPLOYER',email:prefix+'-race@example.invalid',password:'D15cPassword!',display_name:'Fixture',contact_name:'Fixture',phone:'0901234567',business_type:'COMPANY',industry_id:c.category_id,...location,address_detail:'Fixture'}:{industry_id:c.category_id};
      const pending=request(registering?'/api/auth/register':'/api/employer/profile',{baseUrl,actor:registering?null:employer,method:registering?'POST':'PATCH',body});
      await waitForLock(()=>writer?.processID);await blocker.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[c.category_id]);await blocker.query('COMMIT');
      const result=await pending;assert.equal(result.status,400);assert.equal(result.body.error.code,'INDUSTRY_NOT_FOUND');
      if(registering)assert.equal((await db.query('SELECT 1 FROM users WHERE email=$1',[body.email])).rowCount,0);
    } finally {await blocker.query('ROLLBACK');blocker.release();await new Promise(resolve=>app.close(resolve));}
  }
});
test('D15C V011 clean/history index, legacy duplicates abort without data loss (transaction schemas)',async()=>{
  const client=await db.connect();
  const sql=await fs.readFile(path.join(__dirname,'../migrations/V011__enforce_category_normalized_name.sql'),'utf8');
  try {
    for(const legacy of [false,true]) {
      await client.query('BEGIN');
      await client.query('CREATE SCHEMA d15c_migration_test');
      await client.query('CREATE TABLE d15c_migration_test.job_categories(category_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,name varchar(100) NOT NULL UNIQUE,is_active boolean NOT NULL DEFAULT true)');
      await client.query('CREATE TABLE d15c_migration_test.jobs(category_id bigint REFERENCES d15c_migration_test.job_categories(category_id))');
      if(legacy){await client.query("INSERT INTO d15c_migration_test.job_categories(name) VALUES('Legacy'),(' legacy ')");await client.query('INSERT INTO d15c_migration_test.jobs VALUES(1)');}
      const count=(await client.query('SELECT count(*) n FROM d15c_migration_test.job_categories')).rows[0].n;
      await client.query('SAVEPOINT migration');
      if(legacy) {
        await assert.rejects(client.query(sql.replaceAll('public.','d15c_migration_test.')),/Duplicate normalized/);await client.query('ROLLBACK TO migration');assert.equal((await client.query('SELECT count(*) n FROM d15c_migration_test.job_categories')).rows[0].n,count);
        await client.query("UPDATE d15c_migration_test.job_categories SET name='Reconciled' WHERE category_id=2");
      }
      await client.query(sql.replaceAll('public.','d15c_migration_test.'));
      if(!legacy)await client.query("INSERT INTO d15c_migration_test.job_categories(name) VALUES('Legacy')");
      await client.query('SAVEPOINT duplicate');await assert.rejects(client.query("INSERT INTO d15c_migration_test.job_categories(name) VALUES(' LEGACY ')"),e=>e.code==='23505');await client.query('ROLLBACK TO duplicate');
      if(legacy)assert.equal((await client.query('SELECT count(*) n FROM d15c_migration_test.jobs j JOIN d15c_migration_test.job_categories c USING(category_id)')).rows[0].n,'1');
      await client.query('ROLLBACK');
    }
  } finally {await client.query('ROLLBACK');client.release();}
});
