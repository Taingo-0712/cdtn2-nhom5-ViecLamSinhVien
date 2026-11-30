'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {openRegistrationFixture,registrationApp,SECRET,PNG} = require('./helpers/registrationFixture');
const {signToken} = require('../src/config/jwt');
const {profileService} = require('../src/services/profileService');
const {logoStorageService} = require('../src/services/logoStorageService');
let db,server,base,root,category,category2,location,student,employer,admin;
const prefix = 'd04-'+Date.now()+'-'+process.pid;
async function makeUser(role,missing=false) {
  const {rows:[user]}=await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD',$2) RETURNING *",[`${prefix}-${role.toLowerCase()}-${Math.random().toString(16).slice(2)}@example.invalid`,role]);
  if (!missing && role==='STUDENT') await db.query('INSERT INTO student_profiles(user_id,full_name) VALUES($1,$2)',[user.user_id,'Sinh viên D04']);
  if (!missing && role==='EMPLOYER') await db.query(`INSERT INTO employer_profiles(user_id,display_name,contact_name,phone,business_type,industry_id,province_code,ward_code,address_detail)
    VALUES($1,'Đơn vị D04','Liên hệ D04','0901234567','COMPANY',$2,$3,$4,'Địa chỉ fixture')`,[user.user_id,category,location.province_code,location.ward_code]);
  return user;
}
const claims = user=>({sub:user.user_id,role:user.role,token_version:user.token_version});
const route = user=>`/api/${user.role.toLowerCase()}/profile`;
function options(user,body,method=body===undefined?'GET':'PATCH') {return {method,headers:{Authorization:'Bearer '+signToken(user,SECRET),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})};}
async function request(url,opts={}) {
  const r=await fetch(base+url,opts), bytes=Buffer.from(await r.arrayBuffer());
  return {status:r.status,headers:r.headers,bytes,body:r.headers.get('content-type')?.includes('application/json')?JSON.parse(bytes):null};
}
const get=user=>request(route(user),options(user));
const patch=(user,body)=>request(route(user),options(user,body));
function multipart(user,profile={},bytes=PNG,type='image/png',extra) {
  const form=new FormData();form.append('profile',typeof profile==='string'?profile:JSON.stringify(profile));form.append('logo',new Blob([bytes],{type}),'logo.png');if(extra)form.append(extra,'forbidden');
  return {method:'PATCH',headers:{Authorization:'Bearer '+signToken(user,SECRET)},body:form};
}
async function snapshot(user) {return (await db.query(`SELECT row_to_json(p) data FROM ${user.role==='STUDENT'?'student_profiles':'employer_profiles'} p WHERE user_id=$1`,[user.user_id])).rows[0].data;}
async function logoKey(user) {return (await snapshot(user)).logo_storage_key;}
before(async()=>{
  db=await openRegistrationFixture();root=await fs.mkdtemp(path.join(os.tmpdir(),'cdtn2-d04-test-'));
  category=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING category_id',[prefix])).rows[0].category_id;
  category2=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING category_id',[prefix+'-other'])).rows[0].category_id;
  location=(await db.query('SELECT w.province_code,w.ward_code FROM administrative_wards w JOIN administrative_provinces p USING(province_code) WHERE p.is_active AND w.is_active ORDER BY ward_code LIMIT 1')).rows[0];
  student=await makeUser('STUDENT');employer=await makeUser('EMPLOYER');admin=await makeUser('ADMIN');
  server=registrationApp(db,root).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{
  if(server)await new Promise(resolve=>server.close(resolve));
  if(db){await db.query('DROP TRIGGER IF EXISTS d04_fail_update ON employer_profiles');await db.query('DROP FUNCTION IF EXISTS d04_fail_update()');await db.end();}
  // Only the unique temporary directory created by this suite.
  if(root)await fs.rm(root,{recursive:true,force:true});
});
test('D04 GET own DTO/null/UTC, no profile creation; legacy employer nulls remain null',async()=>{
  for(const user of [student,employer]) {
    const before=await snapshot(user),r=await get(user);
    assert.equal(r.status,200);assert.equal(r.body.data.user_id,user.user_id);assert.equal(r.body.data.email,user.email);assert.equal(r.body.data.introduction,null);assert.match(r.body.data.updated_at,/Z$/);assert.match(r.headers.get('cache-control'),/no-store/);
    assert.deepEqual(await snapshot(user),before);assert.doesNotMatch(JSON.stringify(r.body),/password_hash|token_version|logo_storage_key|cv_storage_key/);
    assert.deepEqual(Object.keys(r.body.data).sort(),(user.role==='STUDENT'?['user_id','email','full_name','phone','introduction','updated_at']:['user_id','email','display_name','contact_name','phone','introduction','updated_at','business_type','tax_code','industry_id','province_code','ward_code','address_detail','website_url','logo_url']).sort());
  }
  const legacy=await makeUser('EMPLOYER',true);await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'Legacy D04')",[legacy.user_id]);
  assert.equal((await get(legacy)).body.data.business_type,null);
  assert.equal((await patch(legacy,{display_name:'Legacy đã sửa'})).status,200);
  assert.equal((await get(legacy)).body.data.industry_id,null);
  for(const role of ['STUDENT','EMPLOYER']) {
    const missing=await makeUser(role,true);assert.equal((await get(missing)).body.error.code,'PROFILE_INCONSISTENT');assert.equal((await patch(missing,{introduction:'x'})).body.error.code,'PROFILE_INCONSISTENT');
    assert.equal((await db.query(`SELECT 1 FROM ${role==='STUDENT'?'student_profiles':'employer_profiles'} WHERE user_id=$1`,[missing.user_id])).rowCount,0);
  }
});
test('D04 guards: no auth, wrong role/Admin, query/body/path attempts, immutable/unknown fields',async()=>{
  for(const user of [student,employer]) {
    const before=await snapshot(user);
    assert.equal((await request(route(user))).status,401);
    for(const caller of [admin,user.role==='STUDENT'?employer:student]) for(const method of ['GET','PATCH']) assert.equal((await request(route(user),options(caller,method==='PATCH'?{}:undefined,method))).status,403);
    for(const suffix of ['?user_id=1','?x=1','?x=1&x=2']) assert.equal((await request(route(user)+suffix,options(user))).body.error.code,'INVALID_QUERY');
    assert.equal((await request(route(user),{...options(user),method:'POST'})).status,404);
    assert.equal((await request(route(user)+'/1',options(user))).status,404);
    for(const body of [{email:'other@example.invalid'},{role:'ADMIN'}]) assert.equal((await patch(user,body)).body.error.code,'FIELD_NOT_EDITABLE');
    for(const body of [{user_id:'1'},{account_status:'ACTIVE'},{logo_storage_key:'logos/key'},{logo_url:'https://example.invalid'},{actor:'1'}]) assert.equal((await patch(user,body)).body.error.code,'FIELD_NOT_ALLOWED');
    assert.equal((await patch(user,{})).body.error.code,'EMPTY_PATCH');
    for(const body of [null,[],true]) assert.equal((await patch(user,body)).status,400);
    const malformed={...options(user,{}),body:'{'};assert.equal((await request(route(user),malformed)).status,400);
    assert.deepEqual(await snapshot(user),before);
  }
  assert.equal((await request(route(student),multipart(student))).status,415);
  assert.equal((await request(route(employer),{...options(employer,{}),headers:{...options(employer).headers,'Content-Type':'text/plain'}})).status,415);
  const r=await new Promise((resolve,reject)=>{const req=require('node:http').request(base+route(student),{method:'GET',headers:{...options(student).headers,'Content-Length':2}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(body)}));});req.on('error',reject);req.end('{}');});
  assert.equal(r.body.error.code,'INVALID_QUERY');
});
test('D04 SV PATCH trims, clears optional fields, rejects invalid atomically and preserves applications/CV',async()=>{
  const job=(await db.query(`INSERT INTO job_posts(employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail)
    VALUES($1,$2,'D04 fixture','D04 fixture','Legacy fixture',0,0,'HOUR','Fixture','Fixture') RETURNING job_id`,[employer.user_id,category])).rows[0].job_id;
  const cv=Buffer.from('%PDF-1.4\nD04 private fixture\n%%EOF');await fs.writeFile(path.join(root,'fixture-cv.pdf'),cv);
  const application=(await db.query(`INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) VALUES($1,$2,$3,'fixture.pdf','application/pdf',$4) RETURNING *`,[job,student.user_id,prefix+'-cv',cv.length])).rows[0];
  const r=await patch(student,{full_name:'  Sinh viên cập nhật  ',phone:' 0901234567 ',introduction:' Giới thiệu '});assert.equal(r.status,200);assert.equal(r.body.data.full_name,'Sinh viên cập nhật');assert.equal((await get(student)).body.data.phone,'0901234567');
  for(const invalid of [{full_name:' '},{full_name:'x'.repeat(151)},{phone:'123'},{phone:123},{phone:'a'.repeat(10)},{introduction:'x'.repeat(5001)},{full_name:null}]) {
    const before=await snapshot(student),bad=await patch(student,{introduction:'Không được lưu',...invalid});assert.equal(bad.body.error.code,'VALIDATION_ERROR');assert.ok(bad.body.error.details.length);assert.deepEqual(await snapshot(student),before);
  }
  assert.equal((await patch(student,{phone:null,introduction:''})).status,200);assert.equal((await get(student)).body.data.phone,null);
  assert.deepEqual((await db.query('SELECT * FROM applications WHERE application_id=$1',[application.application_id])).rows[0],application);assert.deepEqual(await fs.readFile(path.join(root,'fixture-cv.pdf')),cv);
  const current=(await db.query('SELECT email,role FROM users WHERE user_id=$1',[student.user_id])).rows[0];assert.deepEqual(current,{email:student.email,role:'STUDENT'});
});
test('D04 NTD PATCH fields/length/null/url/phone atomic validation and location pairs',async()=>{
  const good={display_name:' Đơn vị mới ',contact_name:' Liên hệ mới ',phone:'01234567890',business_type:'INDIVIDUAL_SHOP',tax_code:'TAX_FIXTURE',website_url:'https://example.invalid',address_detail:' Địa chỉ mới ',introduction:'Giới thiệu'};
  const r=await patch(employer,good);assert.equal(r.status,200);assert.equal(r.body.data.display_name,'Đơn vị mới');assert.equal(r.body.data.business_type,'INDIVIDUAL_SHOP');assert.equal((await get(employer)).body.data.tax_code,'TAX_FIXTURE');
  const invalid=[{display_name:''},{contact_name:' '},{phone:null},{phone:'123'},{business_type:null},{business_type:'OTHER'},{industry_id:null},{industry_id:1},{industry_id:'01'},{industry_id:'9223372036854775808'},{province_code:null,ward_code:null},{province_code:'01'},{ward_code:'001'},{address_detail:null},{website_url:'javascript:alert(1)'},{website_url:'https://'},{introduction:5}];
  for(const [field,max] of Object.entries({display_name:200,contact_name:150,phone:11,tax_code:50,province_code:16,ward_code:16,address_detail:255,website_url:500,introduction:5000})) invalid.push({[field]:'x'.repeat(max+1)});
  for(const body of invalid) {const before=await snapshot(employer),bad=await patch(employer,{introduction:'Không lưu',...body});assert.equal(bad.status,400,JSON.stringify(body));assert.deepEqual(await snapshot(employer),before);}
  assert.equal((await patch(employer,{tax_code:null,website_url:'',introduction:null})).status,200);
  const wrongWard=(await db.query('SELECT ward_code FROM administrative_wards WHERE province_code<>$1 LIMIT 1',[location.province_code])).rows[0].ward_code;
  const before=await snapshot(employer);assert.equal((await patch(employer,{province_code:location.province_code,ward_code:wrongWard})).body.error.code,'INVALID_LOCATION');assert.deepEqual(await snapshot(employer),before);
  const other=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE province_code<>$1 AND is_active LIMIT 1',[location.province_code])).rows[0];assert.equal((await patch(employer,other)).status,200);
});
test('D04 keeps inactive historical industry; changed industry must be active; concurrent disjoint PATCH survives',async()=>{
  await db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[category]);
  try {
    assert.equal((await patch(employer,{industry_id:category,introduction:'Giữ ngành cũ'})).status,200);
    assert.equal((await patch(employer,{industry_id:'9223372036854775807'})).body.error.code,'INDUSTRY_NOT_FOUND');
    assert.equal((await patch(employer,{industry_id:category2})).status,200);
    assert.equal((await patch(employer,{industry_id:category})).body.error.code,'INDUSTRY_NOT_FOUND');
    const responses=await Promise.all([patch(employer,{display_name:'Tên đồng thời'}),patch(employer,{introduction:'Giới thiệu đồng thời'})]);assert.deepEqual(responses.map(r=>r.status),[200,200]);
    const final=(await get(employer)).body.data;assert.equal(final.display_name,'Tên đồng thời');assert.equal(final.introduction,'Giới thiệu đồng thời');
  } finally {await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category]);}
});
test('D04 logo-only and replacement commit, old file retained until commit, no key, API-42 permissions',async()=>{
  let r=await request(route(employer),multipart(employer));assert.equal(r.status,200);const old=await logoKey(employer);assert.ok(old);assert.equal(r.body.data.logo_storage_key,undefined);
  assert.equal((await request(`/api/employers/${employer.user_id}/logo`,options(employer))).status,200);assert.equal((await request(`/api/employers/${employer.user_id}/logo`,options(admin))).status,200);assert.equal((await request(`/api/employers/${employer.user_id}/logo`)).status,404);
  const real=logoStorageService(root);let observed=false;
  const service=profileService({db,storage:{...real,save:async file=>{await fs.access(path.join(root,old));const key=await real.save(file);assert.equal(await logoKey(employer),old);observed=true;return key;}}});
  const result=await service.update(claims(employer),{}, {buffer:PNG,mimetype:'image/png'});assert.ok(observed);assert.equal(result.logo_url,`/api/employers/${employer.user_id}/logo`);await assert.rejects(fs.access(path.join(root,old)),{code:'ENOENT'});
  const key=await logoKey(employer);assert.notEqual(key,old);await fs.access(path.join(root,key));
  // A shared legacy key must survive until its last DB reference disappears.
  const other=await makeUser('EMPLOYER');await db.query('UPDATE employer_profiles SET logo_storage_key=$1 WHERE user_id=$2',[key,other.user_id]);
  assert.equal((await request(route(employer),multipart(employer))).status,200);await fs.access(path.join(root,key));
  assert.equal((await request(`/api/employers/${other.user_id}/logo`,options(employer))).status,404);
  assert.equal((await request(`/api/employers/${other.user_id}/logo`,options(other))).status,200);
});
test('D04 upload signature/size/multipart rejection preserves old profile and file',async()=>{
  const before=await snapshot(employer),files=(await fs.readdir(path.join(root,'logos'))).sort();
  for(const [bytes,type,code] of [[Buffer.alloc(0),'image/png','LOGO_TYPE_NOT_ALLOWED'],[Buffer.from('fake'),'image/png','LOGO_TYPE_NOT_ALLOWED'],[PNG,'image/jpeg','LOGO_TYPE_NOT_ALLOWED'],[Buffer.alloc(2097153),'image/png','LOGO_TOO_LARGE']]) assert.equal((await request(route(employer),multipart(employer,{display_name:'Không lưu'},bytes,type))).body.error.code,code);
  for(const profile of ['{','null','[]']) assert.equal((await request(route(employer),multipart(employer,profile))).body.error.code,'INVALID_MULTIPART');
  assert.equal((await request(route(employer),multipart(employer,{},PNG,'image/png','extra'))).body.error.code,'INVALID_MULTIPART');
  const form=new FormData();form.append('profile','{}');assert.equal((await request(route(employer),{method:'PATCH',headers:options(employer).headers,body:form})).body.error.code,'INVALID_MULTIPART');
  assert.deepEqual(await snapshot(employer),before);assert.deepEqual((await fs.readdir(path.join(root,'logos'))).sort(),files);
  const max=Buffer.alloc(2097152);PNG.copy(max);assert.equal((await request(route(employer),multipart(employer,{},max))).status,200);
});
test('D04 DB rollback removes new logo, preserves old bytes/profile; real filesystem save failure',async()=>{
  const before=await snapshot(employer),files=(await fs.readdir(path.join(root,'logos'))).sort(),oldBytes=await fs.readFile(path.join(root,before.logo_storage_key));
  await db.query("CREATE FUNCTION d04_fail_update() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.display_name='FAIL_D04' THEN RAISE EXCEPTION 'D04 fixture failure'; END IF; RETURN NEW; END$$");await db.query('CREATE TRIGGER d04_fail_update BEFORE UPDATE ON employer_profiles FOR EACH ROW EXECUTE FUNCTION d04_fail_update()');
  try {assert.equal((await request(route(employer),multipart(employer,{display_name:'FAIL_D04'}))).status,500);assert.deepEqual(await snapshot(employer),before);assert.deepEqual((await fs.readdir(path.join(root,'logos'))).sort(),files);assert.deepEqual(await fs.readFile(path.join(root,before.logo_storage_key)),oldBytes);}
  finally {await db.query('DROP TRIGGER d04_fail_update ON employer_profiles');await db.query('DROP FUNCTION d04_fail_update()');}
  const blocked=path.join(root,'blocked');await fs.writeFile(blocked,'fixture');
  const service=profileService({db,storage:logoStorageService(blocked)});await assert.rejects(service.update(claims(employer),{display_name:'Không lưu'},{buffer:PNG,mimetype:'image/png'}),error=>error.code==='LOGO_SAVE_FAILED');assert.deepEqual(await snapshot(employer),before);
});
test('D04 failed old-logo cleanup is retried next write without undoing committed profile',async()=>{
  const real=logoStorageService(root),old=await logoKey(employer);let fail=true;
  const service=profileService({db,storage:{...real,remove:async key=>{if(fail){fail=false;throw Error('fixture transient remove');}return real.remove(key);}}});
  await service.update(claims(employer),{display_name:'Đã commit'},{buffer:PNG,mimetype:'image/png'});assert.equal((await snapshot(employer)).display_name,'Đã commit');await fs.access(path.join(root,old));
  await service.update(claims(employer),{introduction:'Retry cleanup'});await assert.rejects(fs.access(path.join(root,old)),{code:'ENOENT'});await fs.access(path.join(root,await logoKey(employer)));
});
test('D04 concurrent logo replacements serialize; last reference/file survives and superseded files are removed',async()=>{
  const beforeFiles=new Set(await fs.readdir(path.join(root,'logos'))),old=await logoKey(employer);
  const responses=await Promise.all([request(route(employer),multipart(employer,{display_name:'Logo đồng thời A'})),request(route(employer),multipart(employer,{introduction:'Logo đồng thời B'}))]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);
  const current=await snapshot(employer);assert.equal(current.display_name,'Logo đồng thời A');assert.equal(current.introduction,'Logo đồng thời B');
  await fs.access(path.join(root,current.logo_storage_key));await assert.rejects(fs.access(path.join(root,old)),{code:'ENOENT'});
  const newFiles=(await fs.readdir(path.join(root,'logos'))).filter(file=>!beforeFiles.has(file));assert.deepEqual(newFiles,[path.basename(current.logo_storage_key)]);
  const r=await request(`/api/employers/${employer.user_id}/logo`,options(employer));assert.equal(r.status,200);assert.deepEqual(r.bytes,PNG);
});
test('D04 locked/version guards and recheck after waiting user lock (no profile/file write)',async()=>{
  const user=await makeUser('EMPLOYER'),before=await snapshot(user),client=await db.connect();let waiting;
  try {
    await client.query('BEGIN');await client.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[user.user_id]);
    waiting=patch(user,{display_name:'Không được lưu'});
    // Observe the actual PostgreSQL lock wait instead of relying on timing.
    for(let i=0;i<100;i++){const {rows}=await db.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT user_id,email,password_hash%' AND pid<>pg_backend_pid()");if(rows.length)break;if(i===99)throw Error('Profile write did not wait for user lock');await new Promise(r=>setTimeout(r,10));}
    await client.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_at=now(),locked_by=user_id,lock_reason='D04 fixture' WHERE user_id=$1",[user.user_id]);await client.query('COMMIT');
    assert.equal((await waiting).body.error.code,'ACCOUNT_LOCKED');assert.deepEqual(await snapshot(user),before);assert.equal((await get(user)).body.error.code,'ACCOUNT_LOCKED');assert.equal((await request(`/api/employers/${user.user_id}/logo`,options(user))).body.error.code,'ACCOUNT_LOCKED');
    await db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[user.user_id]);assert.equal((await get(user)).body.error.code,'INVALID_TOKEN');assert.equal((await patch(user,{introduction:'x'})).body.error.code,'INVALID_TOKEN');
    assert.equal((await get({...user,token_version:1})).status,200);
  } finally {await client.query('ROLLBACK');client.release();if(waiting)await waiting;}
});
test('D04 category change waits for category lock and rechecks inactive; no partial write',async()=>{
  const user=await makeUser('EMPLOYER'),before=await snapshot(user),client=await db.connect();let waiting;
  try {
    await client.query('BEGIN');await client.query('SELECT 1 FROM job_categories WHERE category_id=$1 FOR UPDATE',[category2]);waiting=patch(user,{industry_id:category2,display_name:'Không lưu'});
    for(let i=0;i<100;i++){const {rows}=await db.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT category_id FROM job_categories%' AND pid<>pg_backend_pid()");if(rows.length)break;if(i===99)throw Error('Profile write did not wait for category lock');await new Promise(r=>setTimeout(r,10));}
    await client.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[category2]);await client.query('COMMIT');assert.equal((await waiting).body.error.code,'INDUSTRY_NOT_FOUND');assert.deepEqual(await snapshot(user),before);
  } finally {await client.query('ROLLBACK');client.release();await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[category2]);if(waiting)await waiting;}
});
