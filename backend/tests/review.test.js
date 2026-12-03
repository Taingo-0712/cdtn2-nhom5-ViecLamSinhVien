'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {openReviewFixture}=require('./helpers/reviewFixture');
const {workflowService}=require('../src/services/workflowService');
const {applicationService}=require('../src/services/applicationService');
let f,server,base;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function request(id,{actor=f.a,method='GET',body,suffix='',type='application/json',raw}={}) {
  const r=await fetch(base+`/api/applications/${id}/reviews`+suffix,{method,headers:{...(actor?{Authorization:'Bearer '+f.token(actor)}:{}),'Content-Type':type},body:raw??(body===undefined?undefined:JSON.stringify(body))});
  return {status:r.status,body:await r.json(),cache:r.headers.get('cache-control')};
}
const post=(id,body={rating:5},actor=f.a)=>request(id,{method:'POST',body,actor});
const count=async id=>Number((await f.db.query('SELECT count(*) FROM reviews WHERE application_id=$1',[id])).rows[0].count);
before(async()=>{f=await openReviewFixture();server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(async()=>{try{if(server)await new Promise(resolve=>server.close(resolve));}finally{if(f)await f.close();}});

test('D13 D08 apply -> D10 approval -> D12 close/completion -> both HTTP reviews and persisted private GET',async()=>{
  const job=await f.job('D13 toàn luồng'),application=(await applicationService({db:f.db}).apply(claims(f.a),job,await f.slots(job))).data;
  const id=application.application_id,service=workflowService({db:f.db});
  assert.deepEqual((await request(id)).body,{data:[]});
  assert.equal((await post(id)).body.error.code,'REVIEW_NOT_ALLOWED');
  await applicationService({db:f.db}).decide(claims(f.owner),id,{status:'APPROVED'});
  await service.changeStatus(claims(f.owner),job,{status:'FILLED'});
  assert.equal((await post(id)).body.error.code,'REVIEW_NOT_ALLOWED');
  await service.changeStatus(claims(f.owner),job,{status:'COMPLETED'});
  const old=(await f.db.query('SELECT * FROM applications WHERE application_id=$1',[id])).rows[0];
  const a=await post(id,{rating:5,comment:'Phối hợp tốt 👏'}),b=await post(id,{rating:4,comment:null},f.owner);
  assert.equal(a.status,201);assert.equal(b.status,201);assert.match(a.cache,/no-store/);
  for(const r of [a,b]) {
    assert.deepEqual(Object.keys(r.body.data).sort(),['review_id','application_id','reviewer_id','reviewee_id','rating','comment','created_at'].sort());
    for(const key of ['review_id','application_id','reviewer_id','reviewee_id'])assert.equal(typeof r.body.data[key],'string');
    assert.match(r.body.data.created_at,/Z$/);
  }
  assert.equal(a.body.data.reviewer_id,f.a.user_id);assert.equal(a.body.data.reviewee_id,f.owner.user_id);
  assert.equal(b.body.data.reviewer_id,f.owner.user_id);assert.equal(b.body.data.reviewee_id,f.a.user_id);
  const reviews=(await request(id)).body;assert.deepEqual(reviews,{data:[a.body.data,b.body.data]});
  assert.deepEqual((await request(id,{actor:f.owner})).body,reviews);
  assert.deepEqual((await f.db.query('SELECT * FROM applications WHERE application_id=$1',[id])).rows[0],old);
  assert.equal((await post(id,{rating:1,comment:'overwrite'})).body.error.code,'REVIEW_ALREADY_EXISTS');
  assert.deepEqual((await request(id)).body,reviews);
});

test('D13 all job/application status combinations reject ineligible reviews without writes; historical GET remains allowed',async()=>{
  for(const jobStatus of ['RECRUITING','FILLED','COMPLETED','EXPIRED','CANCELLED'])for(const applicationStatus of ['PENDING','APPROVED','REJECTED','JOB_EXPIRED','JOB_CANCELLED']) {
    if(jobStatus==='COMPLETED' && applicationStatus==='APPROVED')continue;
    const {application:a}=await f.reviewScenario({jobStatus,applicationStatus});
    for(const actor of [f.a,f.owner]) {
      const r=await post(a.application_id,{rating:3},actor);assert.equal(r.status,409);assert.equal(r.body.error.code,'REVIEW_NOT_ALLOWED');
      assert.deepEqual((await request(a.application_id,{actor})).body,{data:[]});
    }
    assert.equal(await count(a.application_id),0);
  }
});

test('D13 wrong student/employer and Admin cannot GET/POST even when states are ineligible',async()=>{
  for(const jobStatus of ['COMPLETED','RECRUITING']) {
    const {application:a}=await f.reviewScenario({jobStatus,student:f.b});
    for(const actor of [f.a,f.admin])for(const method of ['GET','POST']) {
      const r=await request(a.application_id,{actor,method,body:method==='POST'?{rating:5}:undefined});assert.equal(r.status,403);assert.equal(r.body.error.code,'RESOURCE_FORBIDDEN');
    }
    const otherJob=(await f.db.query('SELECT employer_id FROM job_posts WHERE job_id=$1',[a.job_id])).rows[0];
    assert.equal(otherJob.employer_id,f.owner.user_id);assert.equal(await count(a.application_id),0);
  }
  // An unrelated employer is a real user, rather than a forged role claim.
  const other=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES('d13-other@example.invalid','FIXTURE','EMPLOYER') RETURNING *")).rows[0];
  try {
    const {application:a}=await f.reviewScenario();
    for(const method of ['GET','POST'])assert.equal((await request(a.application_id,{actor:other,method,body:method==='POST'?{rating:5}:undefined})).body.error.code,'RESOURCE_FORBIDDEN');
  } finally{await f.db.query('DELETE FROM users WHERE user_id=$1',[other.user_id]);}
});

test('D13 authentication, locked actor, invalid token version, query/GET body, IDs and JSON media validation',async()=>{
  const {application:a}=await f.reviewScenario(),id=a.application_id;
  for(const method of ['GET','POST']) {
    for(const [actor,code] of [[null,'AUTH_REQUIRED'],[{...f.a,token_version:99},'INVALID_TOKEN']])assert.equal((await request(id,{method,actor,body:method==='POST'?{rating:5}:undefined})).body.error.code,code);
    await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='D13 fixture' WHERE user_id=$1",[f.a.user_id,f.admin.user_id]);
    try{assert.equal((await request(id,{method,body:method==='POST'?{rating:5}:undefined})).body.error.code,'ACCOUNT_LOCKED');}
    finally{await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.a.user_id]);}
    assert.equal((await request(id,{method,suffix:'?page=1',body:method==='POST'?{rating:5}:undefined})).body.error.code,'INVALID_QUERY');
    for(const bad of ['0','01','x','9223372036854775808'])assert.equal((await request(bad,{method,body:method==='POST'?{rating:5}:undefined})).body.error.code,'INVALID_ID');
    assert.equal((await request('9223372036854775807',{method,body:method==='POST'?{rating:5}:undefined})).body.error.code,'APPLICATION_NOT_FOUND');
  }
  for(const [type,raw,code] of [['text/plain','{}','UNSUPPORTED_MEDIA_TYPE'],['application/json','{','VALIDATION_ERROR'],['application/json','x'.repeat(33000),'VALIDATION_ERROR']])assert.equal((await request(id,{method:'POST',type,raw})).body.error.code,code);
  const http=require('node:http');
  const r=await new Promise((resolve,reject)=>{const req=http.request(base+`/api/applications/${id}/reviews`,{method:'GET',headers:{Authorization:'Bearer '+f.token(f.a),'Content-Length':'2'}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve(JSON.parse(body)));});req.on('error',reject);req.end('{}');});
  assert.equal(r.error.code,'INVALID_QUERY');assert.equal(await count(id),0);
});

test('D13 strict rating/comment/body validation and forged identities never insert a review',async()=>{
  const {application:a}=await f.reviewScenario();
  const invalid=[{},[],null,{rating:'5'},{rating:true},{rating:1.1},{rating:0},{rating:6},{rating:5,comment:3},{rating:5,comment:[]},{rating:5,comment:{}},{rating:5,comment:'x'.repeat(2001)},{rating:5,comment:'😀'.repeat(2001)},{rating:5,comment:'\u0000'},{rating:5,reviewee_id:f.b.user_id},{rating:5,reviewer_id:f.owner.user_id},{rating:5,application_id:a.application_id}];
  for(const body of invalid){const r=await post(a.application_id,body);assert.equal(r.status,400);assert.equal(r.body.error.code,'VALIDATION_ERROR');}
  assert.equal(await count(a.application_id),0);
});

test('D13 optional/null/empty/2000 Unicode comments and full 1..5 rating range persist literally',async()=>{
  for(const [i,comment] of [undefined,null,'','😀'.repeat(2000),"<img src=x onerror=alert(1)> '); DELETE FROM users; --"].entries()) {
    const {application:a}=await f.reviewScenario();
    const r=await post(a.application_id,{rating:i+1,...(comment===undefined?{}:{comment})});assert.equal(r.status,201);assert.equal(r.body.data.comment,comment??null);
    assert.equal((await request(a.application_id)).body.data[0].comment,comment??null);
  }
});

test('D13 concurrent duplicate same side and both sides produce exactly one review per direction',async()=>{
  const {application:a}=await f.reviewScenario(),id=a.application_id;
  const replies=await Promise.all(Array.from({length:10},(_,i)=>post(id,{rating:i%5+1},i%2?f.a:f.owner)));
  assert.equal(replies.filter(r=>r.status===201).length,2);assert.equal(replies.filter(r=>r.body.error?.code==='REVIEW_ALREADY_EXISTS').length,8);
  const rows=(await request(id)).body.data;assert.equal(rows.length,2);assert.equal(new Set(rows.map(r=>r.reviewer_id)).size,2);
  for(const r of rows)assert.equal(r.reviewee_id,r.reviewer_id===f.a.user_id?f.owner.user_id:f.a.user_id);
});

test('D13 employer reviews individual students of the same completed job independently',async()=>{
  const {job,application:a}=await f.reviewScenario();
  const b=(await f.db.query("INSERT INTO applications(job_id,student_id,status,decided_at) VALUES($1,$2,'APPROVED',now()) RETURNING *",[job,f.b.user_id])).rows[0];
  for(const row of [a,b]){const r=await post(row.application_id,{rating:4},f.owner);assert.equal(r.status,201);assert.equal(r.body.data.reviewee_id,row.student_id);}
  assert.equal((await request(b.application_id)).body.error.code,'RESOURCE_FORBIDDEN');
});

test('D13 stable created_at/review_id sorting and BIGINT IDs above JS safe integer stay strings',async()=>{
  const {application:a}=await f.reviewScenario();
  await f.db.query("SELECT setval(pg_get_serial_sequence('reviews','review_id'),9007199254740993)");
  const b=await post(a.application_id,{rating:1},f.owner),c=await post(a.application_id,{rating:5});
  await f.db.query("UPDATE reviews SET created_at='2026-01-01T00:00Z' WHERE application_id=$1",[a.application_id]);
  const rows=(await request(a.application_id)).body.data;assert.equal(rows[0].review_id,b.body.data.review_id);assert.equal(rows[1].review_id,c.body.data.review_id);assert.equal(typeof rows[0].review_id,'string');assert(BigInt(rows[0].review_id)>BigInt(Number.MAX_SAFE_INTEGER));
});

test('D13 SQL failure after INSERT rolls back review and retry succeeds without residue',async()=>{
  const {application:a}=await f.reviewScenario();
  const db={async connect(){const c=await f.db.connect();return {release:()=>c.release(),async query(sql,params){const r=await c.query(sql,params);if(sql.startsWith('INSERT INTO reviews'))await c.query('SELECT d13_missing_function()');return r;}};}};
  await assert.rejects(workflowService({db}).createReview(claims(f.a),a.application_id,{rating:5,comment:null}),{code:'42883'});
  assert.equal(await count(a.application_id),0);assert.equal((await post(a.application_id)).status,201);
});

test('D13 write rechecks actor lock/version/role after initial read, before any insert',async()=>{
  for(const [sql,code] of [["account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='D13 fixture'",'ACCOUNT_LOCKED'],['token_version=token_version+1','INVALID_TOKEN'],["role='EMPLOYER'",'INVALID_TOKEN']]) {
    const {application:a}=await f.reviewScenario();let changed=false;
    const db={async connect(){const c=await f.db.connect();return {release:()=>c.release(),async query(text,params){if(!changed && text.includes('ORDER BY user_id FOR NO KEY UPDATE')){changed=true;await f.db.query('UPDATE users SET '+sql+' WHERE user_id=$1',sql.includes('$2')?[f.a.user_id,f.admin.user_id]:[f.a.user_id]);}return c.query(text,params);}};}};
    try{await assert.rejects(workflowService({db}).createReview(claims(f.a),a.application_id,{rating:5,comment:null}),{code});assert.equal(await count(a.application_id),0);}
    finally{await f.db.query("UPDATE users SET role='STUDENT',account_status='ACTIVE',token_version=$2 WHERE user_id=$1",[f.a.user_id,f.a.token_version]);}
  }
});

test('D13 waiting job lock uses committed state; uncompleted/cancelled jobs never admit a stale review',async()=>{
  for(const jobStatus of ['FILLED','CANCELLED','COMPLETED']) {
    const {job,application:a}=await f.reviewScenario({jobStatus:'FILLED'}),blocker=await f.db.connect();
    let reached;const waiting=new Promise(r=>reached=r);
    const db={async connect(){const c=await f.db.connect();return {release:()=>c.release(),async query(sql,params){if(sql.startsWith('SELECT job_id FROM job_posts'))reached();return c.query(sql,params);}};}};
    let pending;
    try {
      await blocker.query('BEGIN');await blocker.query('SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',[job]);
      pending=workflowService({db}).createReview(claims(f.a),a.application_id,{rating:5,comment:null});
      // Attach a handler immediately so a rejection is never left unhandled.
      const outcome=pending.then(value=>({value}),error=>({error}));await waiting;
      await blocker.query(`UPDATE job_posts SET status=$2::varchar,
        completed_at=CASE WHEN $2='COMPLETED' THEN now() ELSE NULL END,
        cancelled_at=CASE WHEN $2='CANCELLED' THEN now() ELSE NULL END,
        cancel_reason=CASE WHEN $2='CANCELLED' THEN 'D13 fixture' ELSE NULL END WHERE job_id=$1`,[job,jobStatus]);await blocker.query('COMMIT');
      const result=await outcome;
      if(jobStatus==='COMPLETED')assert.ok(result.value);else assert.equal(result.error.code,'REVIEW_NOT_ALLOWED');
      assert.equal(await count(a.application_id),jobStatus==='COMPLETED'?1:0);
    }finally{await blocker.query('ROLLBACK');blocker.release();}
  }
});

test('D13 counterparty lock preserves review history and allows active actor, locked actor remains blocked',async()=>{
  const {application:a}=await f.reviewScenario();
  await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='D13 fixture' WHERE user_id=$1",[f.owner.user_id,f.admin.user_id]);
  try {
    assert.equal((await post(a.application_id)).status,201);assert.equal((await request(a.application_id)).body.data.length,1);
    assert.equal((await post(a.application_id,{rating:4},f.owner)).body.error.code,'ACCOUNT_LOCKED');
  }finally{await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.owner.user_id]);}
  assert.equal((await request(a.application_id,{actor:f.owner})).body.data.length,1);
});
