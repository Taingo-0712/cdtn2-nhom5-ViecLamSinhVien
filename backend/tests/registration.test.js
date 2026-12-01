'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { openRegistrationFixture,registrationApp,SECRET,PNG } = require('./helpers/registrationFixture');
const { logoStorageService,logoType } = require('../src/services/logoStorageService');
const { signToken } = require('../src/config/jwt');
const { ApiError } = require('../src/middleware/errorHandler');
let db,server,base,root,category,location,otherWard;
const prefix = 'd03-'+randomUUID(), password = ' D03Password! ';
let serial = 0;
function student(extra={}) { return {email:`${prefix}-${serial++}@example.invalid`,password,role:'STUDENT',full_name:' Sinh viên fixture ',...extra}; }
function employer(extra={}) { return {email:`${prefix}-${serial++}@example.invalid`,password,role:'EMPLOYER',display_name:' Đơn vị fixture ',contact_name:' Người liên hệ ',phone:'0901234567',business_type:'COMPANY',industry_id:category,province_code:location.province_code,ward_code:location.ward_code,address_detail:' Địa chỉ fixture ',...extra}; }
async function request(url,options={}) {
  const response = await fetch(base+url,options);
  const bytes = Buffer.from(await response.arrayBuffer());
  return {status:response.status,headers:response.headers,bytes,body:response.headers.get('content-type')?.includes('application/json') ? JSON.parse(bytes) : null};
}
function json(body) { return {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}; }
const post = body => request('/api/auth/register',json(body));
function multipart(profile,{bytes=PNG,type='image/png',name='logo.png',field='logo',extraField,omitFile=false}={}) {
  const form = new FormData(); form.append('profile',typeof profile === 'string' ? profile : JSON.stringify(profile));
  if (!omitFile) form.append(field,new Blob([bytes],{type}),name);
  if (extraField) form.append(extraField,'unexpected');
  return {method:'POST',body:form};
}
const bearer = token => ({headers:{Authorization:'Bearer '+token}});
function token(user) { return signToken({...user,token_version:0},SECRET); }
async function absent(email) { assert.equal((await db.query('SELECT 1 FROM users WHERE email=$1',[email.trim().toLowerCase()])).rowCount,0); }
before(async()=>{
  db = await openRegistrationFixture(); root = await fs.mkdtemp(path.join(os.tmpdir(),'cdtn2-d03-logo-'));
  category = (await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING category_id',[prefix])).rows[0].category_id;
  location = (await db.query('SELECT w.province_code,w.ward_code FROM administrative_wards w JOIN administrative_provinces p USING(province_code) WHERE w.is_active AND p.is_active ORDER BY w.ward_code LIMIT 1')).rows[0];
  otherWard = (await db.query('SELECT ward_code FROM administrative_wards WHERE province_code<>$1 LIMIT 1',[location.province_code])).rows[0].ward_code;
  server = registrationApp(db,root).listen(0,'127.0.0.1'); await once(server,'listening'); base = 'http://127.0.0.1:'+server.address().port;
});
after(async()=>{
  if (server) await new Promise(resolve=>server.close(resolve));
  if (db) { await db.query('DROP TRIGGER IF EXISTS d03_fail_profile ON employer_profiles'); await db.query('DROP FUNCTION IF EXISTS d03_fail_profile()'); await db.end(); }
  // Only this test's freshly generated private directory, never app storage.
  if (root) await fs.rm(root,{recursive:true,force:true});
});
test('D03 SV: normalized email, exactly one profile, ACTIVE/version 0, no token/secrets; login works',async()=>{
  const input = student(); input.email = ' '+input.email.toUpperCase()+' ';
  const result = await post(input); assert.equal(result.status,201);
  const {user,profile} = result.body.data;
  assert.deepEqual(Object.keys(user).sort(),['account_status','created_at','email','role','user_id']);
  assert.equal(user.email,input.email.trim().toLowerCase()); assert.equal(user.account_status,'ACTIVE'); assert.equal(profile.user_id,user.user_id); assert.equal(profile.full_name,'Sinh viên fixture'); assert.equal(profile.phone,null);
  assert.equal(profile.email,user.email); assert.match(profile.updated_at,/Z$/); assert.match(user.created_at,/Z$/);
  assert.equal(JSON.stringify(result.body).includes('password'),false); assert.equal(result.body.data.access_token,undefined);
  const {rows:[row]} = await db.query('SELECT token_version,password_hash,(SELECT count(*)::int FROM student_profiles WHERE user_id=u.user_id) profiles,(SELECT count(*)::int FROM employer_profiles WHERE user_id=u.user_id) other FROM users u WHERE user_id=$1',[user.user_id]);
  assert.equal(row.token_version,0); assert.equal(row.profiles,1); assert.equal(row.other,0); assert.notEqual(row.password_hash,password);
  assert.equal((await request('/api/auth/login',json({email:user.email,password}))).status,200);
  assert.equal((await request('/api/auth/login',json({email:user.email,password:password.trim()}))).status,401);
});
test('D03 NTD: JSON COMPANY/INDIVIDUAL_SHOP without tax/logo, all profile fields, login and legacy nulls preserved',async()=>{
  for (const business_type of ['COMPANY','INDIVIDUAL_SHOP']) {
    const input = employer({business_type}); const r = await post(input); assert.equal(r.status,201);
    const {user,profile} = r.body.data;
    assert.equal(profile.display_name,'Đơn vị fixture'); assert.equal(profile.contact_name,'Người liên hệ'); assert.equal(profile.tax_code,null); assert.equal(profile.logo_url,null); assert.equal(profile.industry_id,category); assert.equal(profile.province_code,location.province_code); assert.equal(profile.ward_code,location.ward_code); assert.equal(profile.business_type,business_type);
    assert.equal(profile.logo_storage_key,undefined); assert.equal(user.role,'EMPLOYER'); assert.equal((await request('/api/auth/login',json({email:user.email,password}))).status,200);
    assert.equal((await db.query('SELECT count(*)::int n FROM employer_profiles WHERE user_id=$1',[user.user_id])).rows[0].n,1);
  }
});
test('D03 email unique including concurrent normalized requests, one committed user/profile',async()=>{
  const input = student(); const r = await Promise.all([post(input),post({...input,email:input.email.toUpperCase()})]);
  assert.deepEqual(r.map(x=>x.status).sort(),[201,409]); assert.equal(r.find(x=>x.status===409).body.error.code,'EMAIL_ALREADY_EXISTS');
  assert.equal((await db.query('SELECT count(*)::int n FROM users u JOIN student_profiles s USING(user_id) WHERE email=$1',[input.email])).rows[0].n,1);
});
test('D03 role/field validation, malformed JSON/media/query and all required/range fields reject without writes',async()=>{
  assert.equal((await post({role:'ADMIN'})).body.error.code,'ROLE_NOT_ALLOWED');
  for (const extra of [{role:'OTHER'},{email:'bad'},{password:'1234567'},{password:'x'.repeat(129)},{full_name:' '},{full_name:'x'.repeat(151)},{phone:123},{phone:'abc'},{introduction:'x'.repeat(5001)}]) {
    const input = student(extra); const r = await post(input); assert.equal(r.status,400); await absent(input.email);
  }
  for (const extra of [{account_status:'ACTIVE'},{token_version:0},{logo_storage_key:'logos/abc'},{display_name:'wrong role'}]) assert.equal((await post(student(extra))).body.error.code,'FIELD_NOT_ALLOWED');
  for (const field of ['display_name','contact_name','phone','business_type','industry_id','province_code','ward_code','address_detail']) {
    const input = employer(); delete input[field]; const r = await post(input); assert.equal(r.body.error.code,'VALIDATION_ERROR',field); await absent(input.email);
  }
  for (const extra of [{full_name:'wrong role'},{business_type:'OTHER'},{industry_id:'01'},{industry_id:1},{industry_id:'9223372036854775808'},{tax_code:'x'.repeat(51)},{website_url:'javascript:alert(1)'},{website_url:'https://'}, {phone:'123'}]) {
    const input = employer(extra); assert.equal((await post(input)).status,400); await absent(input.email);
  }
  for (const body of ['{','[]','null']) assert.equal((await request('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body})).status,400);
  assert.equal((await request('/api/auth/register',{method:'POST',body:'plain'})).status,415);
  assert.equal((await request('/api/auth/register?role=STUDENT',json(student()))).body.error.code,'INVALID_QUERY');
});
test('D03 API-29 active shared catalog sorted/mapped only; no query',async()=>{
  await db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[category]);
  const client=await db.connect();let readServer;
  try {
    // Catalog writers in other test files must not change the comparison snapshot.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    readServer=registrationApp(client,root).listen(0,'127.0.0.1');await once(readServer,'listening');
    const response=await fetch('http://127.0.0.1:'+readServer.address().port+'/api/business-industries');assert.equal(response.status,200);const body=await response.json();
    assert.deepEqual(body.data,(await client.query('SELECT category_id industry_id,name FROM job_categories WHERE is_active ORDER BY name,category_id')).rows);
    assert.equal(body.data.some(x=>x.industry_id===category),false);
    const input = employer(); assert.equal((await post(input)).body.error.code,'INDUSTRY_NOT_FOUND'); await absent(input.email);
  } finally { if(readServer)await new Promise(resolve=>readServer.close(resolve));await client.query('ROLLBACK');client.release();await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category]); }
  assert.equal((await request('/api/business-industries?x=1')).body.error.code,'INVALID_QUERY');
});
test('D03 location: wrong parent, missing/inactive ward/province; no partial user',async()=>{
  for (const extra of [{ward_code:otherWard},{ward_code:'W_INVALID'},{province_code:'P_INVALID'}]) { const input = employer(extra); assert.equal((await post(input)).body.error.code,'INVALID_LOCATION'); await absent(input.email); }
  // Do not deactivate the official location used by parallel job tests.
  const province='D03P'+process.pid,ward='D03W'+process.pid;
  await db.query("INSERT INTO administrative_provinces(province_code,name,source_version) VALUES($1,'D03 isolated fixture','TEST_ONLY') ON CONFLICT DO NOTHING",[province]);
  await db.query("INSERT INTO administrative_wards(ward_code,province_code,name,source_version) VALUES($1,$2,'D03 isolated fixture','TEST_ONLY') ON CONFLICT DO NOTHING",[ward,province]);
  for (const [table,column,value] of [['administrative_wards','ward_code',ward],['administrative_provinces','province_code',province]]) {
    await db.query(`UPDATE ${table} SET is_active=false WHERE ${column}=$1`,[value]);
    try { const input = employer({province_code:province,ward_code:ward}); assert.equal((await post(input)).body.error.code,'INVALID_LOCATION'); await absent(input.email); }
    finally { await db.query(`UPDATE ${table} SET is_active=true WHERE ${column}=$1`,[value]); }
  }
});
test('D03 logo upload: valid PNG/JPG/WebP signatures, exact 2MiB accepted; false/empty/mismatched/oversize rejected',async()=>{
  assert.equal(logoType(PNG),'image/png');
  for (const [bytes,type] of [[PNG,'image/png'],[Buffer.from([255,216,255,224,0,0]),'image/jpeg'],[Buffer.from('RIFF0000WEBPVP8 ','ascii'),'image/webp'],[Buffer.concat([PNG,Buffer.alloc(2097152-PNG.length)]),'image/png']]) {
    const r = await request('/api/auth/register',multipart(employer(),{bytes,type})); assert.equal(r.status,201);
    assert.match(r.body.data.profile.logo_url,/^\/api\/employers\/[1-9]\d*\/logo$/); assert.equal(r.body.data.profile.logo_storage_key,undefined);
  }
  for (const [bytes,type,code] of [[Buffer.alloc(0),'image/png','LOGO_TYPE_NOT_ALLOWED'],[Buffer.from('fake png'),'image/png','LOGO_TYPE_NOT_ALLOWED'],[PNG,'image/jpeg','LOGO_TYPE_NOT_ALLOWED'],[PNG,'application/pdf','LOGO_TYPE_NOT_ALLOWED'],[Buffer.alloc(2097153),'image/png','LOGO_TOO_LARGE']]) {
    const input = employer(); const r = await request('/api/auth/register',multipart(input,{bytes,type})); assert.equal(r.body.error.code,code); await absent(input.email);
  }
});
test('D03 multipart: invalid profile, wrong/extra files/fields, missing file and student rejected',async()=>{
  for (const [input,options] of [['{',{}],['[]',{}],[employer(),{field:'evidence'}],[employer(),{extraField:'actor'}],[employer(),{omitFile:true}],[student(),{}]]) {
    const r = await request('/api/auth/register',multipart(input,options)); assert.equal(r.body.error.code,'INVALID_MULTIPART');
    if (typeof input === 'object') await absent(input.email);
  }
  const form = new FormData();form.append('profile',JSON.stringify(employer()));for(let i=0;i<2;i++)form.append('logo',new Blob([PNG],{type:'image/png'}),'x.png');
  assert.equal((await request('/api/auth/register',{method:'POST',body:form})).body.error.code,'INVALID_MULTIPART');
});
test('D03 DB profile failure rolls back user and removes newly written logo; storage save failure rolls back',async()=>{
  await db.query("CREATE OR REPLACE FUNCTION d03_fail_profile() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.display_name='FAIL_D03' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END$$");
  await db.query('CREATE TRIGGER d03_fail_profile BEFORE INSERT ON employer_profiles FOR EACH ROW EXECUTE FUNCTION d03_fail_profile()');
  const files = await fs.readdir(path.join(root,'logos')); const input = employer({display_name:'FAIL_D03'});
  try { assert.equal((await request('/api/auth/register',multipart(input))).status,500); await absent(input.email); assert.deepEqual(await fs.readdir(path.join(root,'logos')),files); }
  finally { await db.query('DROP TRIGGER d03_fail_profile ON employer_profiles'); await db.query('DROP FUNCTION d03_fail_profile()'); }
  const temporary = registrationApp(db,root,{save:async()=>{throw new ApiError(500,'LOGO_SAVE_FAILED','Fixture storage failure.');}}).listen(0,'127.0.0.1');await once(temporary,'listening');
  try { const item = employer(); const response = await fetch('http://127.0.0.1:'+temporary.address().port+'/api/auth/register',multipart(item)); assert.equal((await response.json()).error.code,'LOGO_SAVE_FAILED'); await absent(item.email); }
  finally { await new Promise(resolve=>temporary.close(resolve)); }
  // Real filesystem write failure, rather than only a service stub.
  const blocked = path.join(root,'not-a-directory'); await fs.writeFile(blocked,'fixture');
  await assert.rejects(()=>logoStorageService(blocked).save({buffer:PNG,mimetype:'image/png'}),error=>error.code==='LOGO_SAVE_FAILED');
});
test('D03 API-42: owner/Admin bytes, guest/other 404, bad token/locked/version, ID/query, unavailable file',async()=>{
  const r = await request('/api/auth/register',multipart(employer())); const {user,profile} = r.body.data;
  const own = token(user), url = profile.logo_url;
  const bytes = await request(url,bearer(own)); assert.equal(bytes.status,200); assert.deepEqual(bytes.bytes,PNG); assert.equal(bytes.headers.get('content-type'),'image/png'); assert.equal(bytes.headers.get('cache-control'),'private, no-store'); assert.equal(bytes.headers.get('x-content-type-options'),'nosniff');
  assert.equal((await request(url)).body.error.code,'LOGO_NOT_FOUND');
  const other = (await post(employer())).body.data.user; assert.equal((await request(url,bearer(token(other)))).status,404);
  const sv = (await post(student())).body.data.user; assert.equal((await request(url,bearer(token(sv)))).status,404);
  const admin = (await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'fixture','ADMIN') RETURNING *",[`${prefix}-admin@example.invalid`])).rows[0];
  assert.equal((await request(url,bearer(token(admin)))).status,200);
  assert.equal((await request(url,bearer('invalid'))).status,401);
  await db.query("UPDATE users SET account_status='LOCKED',locked_at=now(),locked_by=$2,lock_reason='D03 fixture',token_version=1 WHERE user_id=$1",[user.user_id,admin.user_id]);
  // Recheck the target owner's state in the logo read, even when authentication
  // was obtained just before a concurrent lock.
  const { registrationService } = require('../src/services/registrationService');
  await assert.rejects(()=>registrationService({db,storage:logoStorageService(root)}).logo(user.user_id,{user_id:user.user_id,role:'EMPLOYER'}),error=>error.code==='LOGO_NOT_FOUND');
  assert.equal((await request(url,bearer(own))).body.error.code,'ACCOUNT_LOCKED'); assert.equal((await request(url)).status,404); assert.equal((await request(url,bearer(token(admin)))).status,200);
  await db.query("UPDATE users SET account_status='ACTIVE',unlocked_at=now(),unlocked_by=$2 WHERE user_id=$1",[user.user_id,admin.user_id]);
  assert.equal((await request(url,bearer(own))).body.error.code,'INVALID_TOKEN');
  assert.equal((await request('/api/employers/01/logo')).body.error.code,'INVALID_ID'); assert.equal((await request('/api/employers/9223372036854775808/logo')).status,400); assert.equal((await request(url+'?x=1')).body.error.code,'INVALID_QUERY');
  assert.equal((await request('/api/employers/'+other.user_id+'/logo',bearer(token(other)))).status,404);
  const key = (await db.query('SELECT logo_storage_key FROM employer_profiles WHERE user_id=$1',[user.user_id])).rows[0].logo_storage_key;
  await fs.unlink(path.join(root,key)); assert.equal((await request(url,bearer(token(admin)))).body.error.code,'LOGO_UNAVAILABLE');
});
test('D03 category concurrency: deactivate holding row lock then registration rechecks latest state',async()=>{
  const lock = await db.connect(); await lock.query('BEGIN'); await lock.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[category]);
  const input = employer(); const pending = post(input);
  try {
    let waiting = false;
    for(let i=0;i<100;i++) { const r = await db.query("SELECT 1 FROM pg_stat_activity WHERE datname='d03_fixture' AND wait_event_type='Lock' AND query LIKE 'SELECT category_id FROM job_categories%'"); if(r.rowCount){waiting=true;break;} await new Promise(resolve=>setTimeout(resolve,25)); }
    assert.equal(waiting,true,'registration must wait for category row lock');
    await lock.query('COMMIT'); assert.equal((await pending).body.error.code,'INDUSTRY_NOT_FOUND'); await absent(input.email);
  } finally { await lock.query('ROLLBACK'); lock.release(); await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category]); }
});
test('D03 128-character passwords: distinguish suffix after 72 bytes, unicode, no trimming; legacy login regression in D02 suite',async()=>{
  for (const value of ['x'.repeat(127)+'A','ậ'.repeat(100)+'suffix']) {
    const item = student({password:value}); assert.equal((await post(item)).status,201);
    assert.equal((await request('/api/auth/login',json({email:item.email,password:value}))).status,200);
    assert.equal((await request('/api/auth/login',json({email:item.email,password:value.slice(0,-1)+'B'}))).status,401);
  }
});
test('D03 API-42 public eligibility uses approved/active/employer; fixture-only moderation table, no production rollout',async()=>{
  const r = await request('/api/auth/register',multipart(employer())); const {user,profile} = r.body.data;
  const client = await db.connect(); await client.query('BEGIN');
  let temporary;
  try {
    // Shadow only this connection's job table to test future moderation metadata.
    // No legacy job is ever assigned APPROVED.
    await client.query('CREATE TEMP TABLE job_posts(employer_id bigint,moderation_status text) ON COMMIT DROP');
    await client.query("INSERT INTO job_posts VALUES($1,'PENDING')",[user.user_id]);
    temporary = registrationApp(client,root).listen(0,'127.0.0.1'); await once(temporary,'listening');
    const read = async()=>fetch('http://127.0.0.1:'+temporary.address().port+profile.logo_url);
    assert.equal((await read()).status,404);
    await client.query("UPDATE job_posts SET moderation_status='REJECTED'"); assert.equal((await read()).status,404);
    await client.query("UPDATE job_posts SET moderation_status='APPROVED'"); assert.equal((await read()).status,200);
    await client.query("UPDATE users SET role='STUDENT' WHERE user_id=$1",[user.user_id]); assert.equal((await read()).status,404);
    await client.query("UPDATE users SET role='EMPLOYER',account_status='LOCKED',locked_at=now(),locked_by=user_id,lock_reason='Fixture' WHERE user_id=$1",[user.user_id]); assert.equal((await read()).status,404);
  } finally { if(temporary) await new Promise(resolve=>temporary.close(resolve)); await client.query('ROLLBACK'); client.release(); }
});
test('D03 V010 SQL on clean and legacy schemas: defaults, nullable legacy, composite FK, industry/business constraints, rollback',async()=>{
  const client = await db.connect();
  try {
    for (const legacy of [false,true]) {
      await client.query('BEGIN'); await client.query('CREATE SCHEMA d03_migration_test');
      const sql = async file=>(await fs.readFile(path.join(__dirname,'../migrations',file),'utf8')).replaceAll('public.','d03_migration_test.');
      await client.query(await sql('V001__create_users_profiles_categories.sql'));
      await client.query(await sql('V007__create_administrative_catalogs.sql'));
      if(legacy) {
        await client.query("INSERT INTO d03_migration_test.users(user_id,email,password_hash,role) VALUES(1,'legacy@example.invalid','HASH_UNCHANGED','EMPLOYER')");
        await client.query("INSERT INTO d03_migration_test.employer_profiles(user_id,display_name) VALUES(1,'Legacy'); INSERT INTO d03_migration_test.job_categories(category_id,name) VALUES(1,'Legacy category')");
      }
      await client.query(await sql('V010__extend_categories_employer_profiles.sql'));
      if(legacy) {
        const row=(await client.query('SELECT * FROM d03_migration_test.employer_profiles')).rows[0];assert.equal(row.user_id,'1'); assert.equal(row.business_type,null);assert.equal(row.province_code,null);assert.equal(row.logo_storage_key,null);
        assert.equal((await client.query('SELECT is_active FROM d03_migration_test.job_categories')).rows[0].is_active,true);
        assert.equal((await client.query('SELECT password_hash FROM d03_migration_test.users')).rows[0].password_hash,'HASH_UNCHANGED');
      } else {
        await client.query("INSERT INTO d03_migration_test.users(user_id,email,password_hash,role) VALUES(1,'new@example.invalid','HASH','EMPLOYER'); INSERT INTO d03_migration_test.employer_profiles(user_id,display_name) VALUES(1,'New')");
      }
      await client.query("INSERT INTO d03_migration_test.administrative_provinces VALUES('P1','Province 1','FIXTURE',true),('P2','Province 2','FIXTURE',true); INSERT INTO d03_migration_test.administrative_wards VALUES('W1','P1','Ward','FIXTURE',true)");
      for (const set of ["industry_id=999","business_type='OTHER'","province_code='P2',ward_code='W1'","province_code=NULL,ward_code='W1'"]) {
        await client.query('SAVEPOINT invalid'); await assert.rejects(client.query('UPDATE d03_migration_test.employer_profiles SET '+set+' WHERE user_id=1'),error=>['23503','23514'].includes(error.code)); await client.query('ROLLBACK TO SAVEPOINT invalid');
      }
      await client.query("UPDATE d03_migration_test.employer_profiles SET province_code='P1',ward_code='W1',business_type='INDIVIDUAL_SHOP' WHERE user_id=1");
      await client.query('ROLLBACK');
    }
  } finally { await client.query('ROLLBACK'); client.release(); }
  assert.equal((await db.query("SELECT 1 FROM pg_namespace WHERE nspname='d03_migration_test'")).rowCount,0);
});
