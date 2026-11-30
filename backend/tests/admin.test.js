'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {openRegistrationFixture,registrationApp,SECRET} = require('./helpers/registrationFixture');
const {signToken} = require('../src/config/jwt');
const {hashPassword} = require('../src/services/authService');
const {isPublicJob,eligibleForList} = require('../src/services/jobVisibility');
let db,server,base,admin,otherAdmin,student,employer,passwordHash;
const prefix = 'd15-'+Date.now()+'-'+process.pid, password=' D15FixturePassword! ';
const created = [];
async function makeUser(role) {
  const {rows:[user]} = await db.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) RETURNING *',[`${prefix}-${created.length}@example.invalid`,passwordHash,role]);
  created.push(user.user_id);
  if(role==='STUDENT') await db.query('INSERT INTO student_profiles(user_id,full_name) VALUES($1,$2)',[user.user_id,'Sinh viên '+user.user_id]);
  if(role==='EMPLOYER') await db.query('INSERT INTO employer_profiles(user_id,display_name) VALUES($1,$2)',[user.user_id,'Đơn vị '+user.user_id]);
  return user;
}
const auth = user=>({Authorization:'Bearer '+signToken(user,SECRET)});
async function request(url,{user=admin,body,method=body===undefined?'GET':'PATCH',...rest}={}) {
  const response=await fetch(base+url,{method,headers:{...(user?auth(user):{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),...rest});
  return {status:response.status,headers:response.headers,body:await response.json()};
}
const change=(target,body,caller=admin)=>request(`/api/admin/users/${target.user_id}/status`,{user:caller,body});
const lock=target=>change(target,{account_status:'LOCKED',lock_reason:'  Vi phạm fixture D15  '});
const unlock=target=>change(target,{account_status:'ACTIVE'});
const snapshot=async user=>(await db.query('SELECT row_to_json(u) data FROM users u WHERE user_id=$1',[user.user_id])).rows[0].data;
const profile=user=>`/api/${user.role.toLowerCase()}/profile`;
before(async()=>{
  db=await openRegistrationFixture();passwordHash=await hashPassword(password);
  admin=await makeUser('ADMIN');otherAdmin=await makeUser('ADMIN');student=await makeUser('STUDENT');employer=await makeUser('EMPLOYER');
  server=registrationApp(db).listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.end();});
test('D15 API-23 DTO, AND filters, sorting, pagination and empty page without private data',async()=>{
  const client=await db.connect();let listServer;
  try {
    // A stable real snapshot avoids coupling this test to rows created by other suites/browser runs.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    listServer=registrationApp(client).listen(0,'127.0.0.1');await once(listServer,'listening');
    const expected=(await client.query("SELECT user_id FROM users WHERE role IN ('STUDENT','EMPLOYER') ORDER BY created_at DESC,user_id DESC LIMIT 2")).rows;
    const response=await fetch(`http://127.0.0.1:${listServer.address().port}/api/admin/users?size=2`,{headers:auth(admin)}),body=await response.json();
    assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
    assert.deepEqual(body.data.map(u=>u.user_id),expected.map(u=>u.user_id));
    assert.deepEqual(Object.keys(body.data[0]).sort(),['user_id','display_name','email','role','created_at','account_status'].sort());
    assert.match(body.data[0].created_at,/Z$/);assert.doesNotMatch(JSON.stringify(body),/password|token_version|storage|introduction|phone|locked_by/);
    const second=await fetch(`http://127.0.0.1:${listServer.address().port}/api/admin/users?page=2&size=1`,{headers:auth(admin)});
    assert.equal((await second.json()).data[0].user_id,expected[1].user_id);
  } finally {if(listServer)await new Promise(resolve=>listServer.close(resolve));await client.query('ROLLBACK');client.release();}
  await lock(student);
  for(const role of ['STUDENT','EMPLOYER']) for(const status of ['ACTIVE','LOCKED']) {
    const {body}=await request(`/api/admin/users?role=${role}&account_status=${status}&size=100`);
    assert.ok(body.data.every(item=>item.role===role&&item.account_status===status));
    assert.equal(body.meta.total_pages,Math.ceil(body.meta.total_elements/100));
    if(role==='STUDENT'&&status==='LOCKED')assert.ok(body.data.some(item=>item.user_id===student.user_id));
  }
  await unlock(student);
  student=(await db.query('SELECT * FROM users WHERE user_id=$1',[student.user_id])).rows[0];
  const page=await request('/api/admin/users?page=999999&size=100');assert.deepEqual(page.body.data,[]);assert.equal(page.body.meta.page,999999);assert.ok(page.body.meta.total_elements>=2);
});
test('D15 rejects guest, SV/NTD, Admin targets and malformed list/status requests atomically',async()=>{
  for(const user of [null,student,employer]) {
    const status=user?403:401;
    assert.equal((await request('/api/admin/users',{user})).status,status);
    assert.equal((await change(student,{account_status:'LOCKED',lock_reason:'x'},user)).status,status);
  }
  for(const target of [admin,otherAdmin])for(const account_status of ['ACTIVE','LOCKED'])assert.equal((await change(target,{account_status,...(account_status==='LOCKED'?{lock_reason:'x'}:{})})).body.error.code,'ROLE_FORBIDDEN');
  const before=await snapshot(employer);
  for(const query of ['role=ADMIN','role=ALL','role=','role=student','role=STUDENT&role=EMPLOYER','size=101','size=0','page=-1','page=1.5','page=9007199254740991&size=100','account_status=ALL','x=1','page=1&page=2','role=%00STUDENT'])assert.equal((await request('/api/admin/users?'+query)).body.error.code,'INVALID_QUERY',query);
  for(const body of [{},null,[],{account_status:'OTHER'},{account_status:'LOCKED'},{account_status:'LOCKED',lock_reason:'  '},{account_status:'LOCKED',lock_reason:3},{account_status:'LOCKED',lock_reason:'x'.repeat(1001)},{account_status:'ACTIVE',lock_reason:'new'},{account_status:'ACTIVE',lock_reason:null},{account_status:'LOCKED',lock_reason:'x',token_version:0}])assert.equal((await change(employer,body)).status,400);
  for(const id of ['0','01','-1','1e2','9223372036854775808','abc'])assert.equal((await request(`/api/admin/users/${id}/status`,{body:{account_status:'ACTIVE'}})).body.error.code,'INVALID_ID');
  assert.equal((await request('/api/admin/users/9223372036854775807/status',{body:{account_status:'ACTIVE'}})).body.error.code,'USER_NOT_FOUND');
  assert.equal((await request(`/api/admin/users/${employer.user_id}/status?x=1`,{body:{account_status:'ACTIVE'}})).body.error.code,'INVALID_QUERY');
  assert.equal((await request(`/api/admin/users/${employer.user_id}/status`,{method:'PATCH',headers:{...auth(admin),'Content-Type':'text/plain'},body:'{}'})).status,415);
  assert.equal((await request(`/api/admin/users/${employer.user_id}/status`,{method:'PATCH',headers:{...auth(admin),'Content-Type':'application/json'},body:'{'})).status,400);
  const http=require('node:http');const getBody=await new Promise((resolve,reject)=>{const req=http.request(base+'/api/admin/users',{method:'GET',headers:{...auth(admin),'Content-Length':2}},res=>{let data='';res.on('data',c=>data+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(data)}));});req.on('error',reject);req.end('{}');});
  assert.equal(getBody.body.error.code,'INVALID_QUERY');assert.deepEqual(await snapshot(employer),before);
});
test('D15 real lock/unlock invalidates JWT, preserves metadata and regresses API-02/03-06/42 for both roles',async()=>{
  for(const role of ['STUDENT','EMPLOYER']) {
    const target=await makeUser(role), before=await snapshot(target);
    const login=()=>request('/api/auth/login',{user:null,method:'POST',body:{email:target.email,password}});
    assert.equal((await login()).status,200);
    const locked=await lock(target);assert.equal(locked.status,200);
    assert.deepEqual(Object.keys(locked.body.data).sort(),['user_id','role','account_status','locked_at','locked_by','lock_reason','unlocked_at','unlocked_by'].sort());
    assert.equal(locked.body.data.locked_by,admin.user_id);assert.equal(locked.body.data.lock_reason,'Vi phạm fixture D15');assert.match(locked.body.data.locked_at,/Z$/);
    assert.equal((await snapshot(target)).token_version,before.token_version+1);
    assert.equal((await login()).body.error.code,'ACCOUNT_LOCKED');
    for(const body of [undefined,{introduction:'Không lưu khi khóa'}])assert.equal((await request(profile(target),{user:target,body})).body.error.code,'ACCOUNT_LOCKED');
    if(role==='EMPLOYER')assert.equal((await request(`/api/employers/${target.user_id}/logo`,{user:target})).body.error.code,'ACCOUNT_LOCKED');
    const lockedState=await snapshot(target);assert.equal((await lock(target)).body.error.code,'INVALID_ACCOUNT_TRANSITION');assert.deepEqual(await snapshot(target),lockedState);
    const opened=await unlock(target);assert.equal(opened.status,200);assert.equal(opened.body.data.locked_at,locked.body.data.locked_at);assert.equal(opened.body.data.lock_reason,locked.body.data.lock_reason);assert.equal(opened.body.data.unlocked_by,admin.user_id);assert.match(opened.body.data.unlocked_at,/Z$/);
    assert.equal((await snapshot(target)).token_version,lockedState.token_version);assert.equal((await unlock(target)).body.error.code,'INVALID_ACCOUNT_TRANSITION');
    for(const body of [undefined,{introduction:'Không lưu JWT cũ'}])assert.equal((await request(profile(target),{user:target,body})).body.error.code,'INVALID_TOKEN');
    if(role==='EMPLOYER')assert.equal((await request(`/api/employers/${target.user_id}/logo`,{user:target})).body.error.code,'INVALID_TOKEN');
    const fresh=await login();assert.equal(fresh.status,200);assert.ok(fresh.body.data.access_token);assert.equal(fresh.body.data.user.account_status,'ACTIVE');assert.ok(!Object.hasOwn(fresh.body.data.user,'token_version'));
    const headers={Authorization:'Bearer '+fresh.body.data.access_token};assert.equal((await request(profile(target),{headers})).status,200);
    assert.equal((await request(profile(target),{body:{introduction:'Đăng nhập mới D15'},headers:{...headers,'Content-Type':'application/json'}})).status,200);
    const second=await lock(target);assert.equal(second.status,200);assert.equal(second.body.data.unlocked_at,opened.body.data.unlocked_at);assert.equal((await snapshot(target)).token_version,before.token_version+2);await unlock(target);
  }
});
test('D15 concurrent locks/unlocks serialize with one success and one conflict, version increments once',async()=>{
  const target=await makeUser('STUDENT');
  const results=await Promise.all([lock(target),change(target,{account_status:'LOCKED',lock_reason:'Khác'},otherAdmin)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal((await snapshot(target)).token_version,1);
  const opens=await Promise.all([unlock(target),change(target,{account_status:'ACTIVE'},otherAdmin)]);
  assert.deepEqual(opens.map(r=>r.status).sort(),[200,409]);assert.equal((await snapshot(target)).token_version,1);
});
async function waitForLock(pid) {
  for(let i=0;i<100;i++) {
    const {rows:[row]}=await db.query("SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1",[pid]);
    if(row?.wait_event_type==='Lock')return;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Error('Expected a PostgreSQL row lock wait.');
}
async function waitForWriter(ready) {
  for(let i=0;i<100;i++) {if(ready())return;await new Promise(resolve=>setTimeout(resolve,20));}
  throw Error('Expected transaction client.');
}
test('D15 rechecks actor after waiting for target lock; stale actor JWT cannot write',async()=>{
  const target=await makeUser('EMPLOYER'),actor=await makeUser('ADMIN');
  const blocker=await db.connect();let writer;
  // Capture the real transaction pid while retaining the production HTTP route/service.
  const wrapped={query:(...args)=>db.query(...args),connect:async()=>{writer=await db.connect();return writer;}};
  const appServer=registrationApp(wrapped).listen(0,'127.0.0.1');await once(appServer,'listening');
  try {
    await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[target.user_id]);
    const pending=fetch(`http://127.0.0.1:${appServer.address().port}/api/admin/users/${target.user_id}/status`,{method:'PATCH',headers:{...auth(actor),'Content-Type':'application/json'},body:JSON.stringify({account_status:'LOCKED',lock_reason:'Không được lưu'})});
    await waitForWriter(()=>writer);await waitForLock(writer.processID);
    await blocker.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[actor.user_id]);await blocker.query('COMMIT');
    const result=await pending;assert.equal(result.status,401);assert.equal((await result.json()).error.code,'INVALID_TOKEN');assert.equal((await snapshot(target)).account_status,'ACTIVE');
  } finally {await blocker.query('ROLLBACK');blocker.release();await new Promise(resolve=>appServer.close(resolve));}
});
test('D15 lock races D04 profile write; after lock wins waiting write is rejected without changes',async()=>{
  for(const role of ['STUDENT','EMPLOYER']) {
    const target=await makeUser(role),blocker=await db.connect(),writers=[];
    const wrapped={query:(...args)=>db.query(...args),connect:async()=>{const client=await db.connect();writers.push(client);return client;}};
    const appServer=registrationApp(wrapped).listen(0,'127.0.0.1');await once(appServer,'listening');const url=`http://127.0.0.1:${appServer.address().port}`;
    try {
      await blocker.query('BEGIN');await blocker.query('SELECT 1 FROM users WHERE user_id=$1 FOR UPDATE',[target.user_id]);
      const locked=fetch(url+`/api/admin/users/${target.user_id}/status`,{method:'PATCH',headers:{...auth(admin),'Content-Type':'application/json'},body:JSON.stringify({account_status:'LOCKED',lock_reason:'Race D04'})});
      await waitForWriter(()=>writers.length>=1);await waitForLock(writers[0].processID);
      const patched=fetch(url+profile(target),{method:'PATCH',headers:{...auth(target),'Content-Type':'application/json'},body:JSON.stringify({introduction:'Không được ghi'})});
      await waitForWriter(()=>writers.length>=2);await waitForLock(writers[1].processID);
      await blocker.query('COMMIT');assert.equal((await locked).status,200);const denied=await patched;assert.equal(denied.status,403);assert.equal((await denied.json()).error.code,'ACCOUNT_LOCKED');
      const table=role==='STUDENT'?'student_profiles':'employer_profiles';assert.equal((await db.query(`SELECT introduction FROM ${table} WHERE user_id=$1`,[target.user_id])).rows[0].introduction,null);
      await unlock(target);
    } finally {await blocker.query('ROLLBACK');blocker.release();await new Promise(resolve=>appServer.close(resolve));}
  }
});
test('D15 SQL failure rolls back status/metadata/version; no partial user update',async()=>{
  const target=await makeUser('STUDENT'),before=await snapshot(target);
  const wrapped={query:(...args)=>db.query(...args),connect:async()=>{const client=await db.connect();return {release:()=>client.release(),query:async(sql,values)=>{const result=await client.query(sql,values);if(sql.startsWith('UPDATE users SET account_status='))throw Error('D15 injected failure after real UPDATE');return result;}};}};
  const service=require('../src/services/adminService').adminService({db:wrapped});
  await assert.rejects(service.changeUserStatus({sub:admin.user_id,role:'ADMIN',token_version:admin.token_version},target.user_id,{account_status:'LOCKED',lock_reason:'Rollback fixture'}),/D15 injected/);
  assert.deepEqual(await snapshot(target),before);
});
test('D15 lock preserves real job/application/slot/CV metadata and eligibility depends on current employer state',async()=>{
  const owner=await makeUser('EMPLOYER'),sv=await makeUser('STUDENT');
  const category=(await db.query('SELECT category_id FROM job_categories ORDER BY category_id LIMIT 1')).rows[0].category_id;
  const job=(await db.query(`INSERT INTO job_posts(employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail)
    VALUES($1,$2,'D15 history','Fixture','Legacy',1,2,'HOUR','Fixture','Fixture') RETURNING job_id`,[owner.user_id,category])).rows[0];
  const application=(await db.query(`INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes) VALUES($1,$2,$3,'fixture.pdf','application/pdf',12) RETURNING application_id`,[job.job_id,sv.user_id,prefix+'/private.pdf'])).rows[0];
  const slot=(await db.query("INSERT INTO job_time_slots(job_id,start_at,end_at) VALUES($1,'2099-01-01T00:00:00Z','2099-01-01T04:00:00Z') RETURNING job_slot_id",[job.job_id])).rows[0];
  await db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[application.application_id,slot.job_slot_id]);
  const history=async()=> (await db.query(`SELECT row_to_json(j) job,row_to_json(a) application,row_to_json(s) slot,row_to_json(sel) selection
    FROM job_posts j JOIN applications a USING(job_id) JOIN job_time_slots s USING(job_id)
    JOIN application_selected_slots sel ON sel.application_id=a.application_id AND sel.job_slot_id=s.job_slot_id WHERE a.application_id=$1`,[application.application_id])).rows[0];
  const before=await history();
  const eligibility=async moderation_status=>isPublicJob({moderation_status,employer_role:'EMPLOYER',account_status:(await snapshot(owner)).account_status});
  assert.equal(await eligibility('APPROVED'),true);await lock(owner);assert.equal(await eligibility('APPROVED'),false);assert.deepEqual(await history(),before);
  assert.equal(eligibleForList({moderation_status:'APPROVED',employer_role:'EMPLOYER',account_status:'LOCKED',status:'RECRUITING',schedule_type:null}),false);
  await lock(sv);assert.deepEqual(await history(),before);await unlock(owner);await unlock(sv);assert.deepEqual(await history(),before);
  assert.equal(await eligibility('APPROVED'),true);assert.equal(await eligibility('PENDING'),false);assert.equal(await eligibility('REJECTED'),false);
});
