'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict');
const {once}=require('node:events'),fs=require('node:fs/promises'),path=require('node:path');
const {openApplicationFixture,pdfBytes}=require('./helpers/applicationFixture');
const {applicationService}=require('../src/services/applicationService');
const {createApp}=require('../src/app'),{SECRET}=require('./helpers/registrationFixture');
const {cvStorageService}=require('../src/services/cvStorageService');
const {readMigrations}=require('../scripts/migrate');
let f,server,base,other,noCv,withCv,legacy,onceJob,onceApp;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function get(url,actor=f.owner,extra={}) {
  const response=await fetch(base+url,{headers:actor?{Authorization:'Bearer '+f.token(actor)}:{},...extra});
  const buffer=Buffer.from(await response.arrayBuffer());
  return {status:response.status,headers:response.headers,buffer,body:response.headers.get('content-type')?.includes('json')?JSON.parse(buffer):null};
}
async function add(id,{actor=f.a,cv=false,ids}={}) {
  return (await applicationService({db:f.db,cvStorage:f.storage}).apply(claims(actor),id,ids??await f.slots(id),cv?{buffer:pdfBytes('D09 immutable CV'),mimetype:'application/pdf',originalname:'hồ sơ.pdf'}:undefined)).data;
}
before(async()=>{
  f=await openApplicationFixture();
  other=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE','EMPLOYER') RETURNING *",['d09-'+Date.now()+'-'+process.pid+'@example.invalid'])).rows[0];
  await f.db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D09 Other employer')",[other.user_id]);
  noCv=await add(f.ids.all);withCv=await add(f.ids.all,{actor:f.b,cv:true});
  legacy=await add(f.ids.legacy,{cv:true});
  const legacyRow=(await f.db.query('SELECT cv_storage_key FROM applications WHERE application_id=$1',[legacy.application_id])).rows[0];
  const oldName='legacy-d09-'+process.pid+'.pdf';await fs.rename(path.join(f.root,legacyRow.cv_storage_key),path.join(f.root,'cv',oldName));
  await f.db.query('UPDATE applications SET cv_storage_key=$2 WHERE application_id=$1',[legacy.application_id,oldName]);
  const now=Date.now();onceJob=await f.job('D09 mixed historical',{type:'ONE_TIME',slots:[{start_at:new Date(now-86400000),end_at:new Date(now-82800000)},{start_at:new Date(now+86400000),end_at:new Date(now+90000000)}]});
  const ids=await f.slots(onceJob);
  // History fixtures include a slot that was future at submission and is now past.
  onceApp=(await f.db.query("INSERT INTO applications(job_id,student_id,applied_at) VALUES($1,$2,$3) RETURNING application_id",[onceJob,f.a.user_id,new Date(now-172800000)])).rows[0].application_id;
  for(const id of ids)await f.db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[onceApp,id]);
  server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{try{if(server)await new Promise(r=>server.close(r));}finally{if(f){if(other){await f.db.query('DELETE FROM employer_profiles WHERE user_id=$1',[other.user_id]);await f.db.query('DELETE FROM users WHERE user_id=$1',[other.user_id]);}await f.close();}}});

test('D09 list exact owner, CV/null, selected slots, safe DTO and stable pagination',async()=>{
  const url=`/api/jobs/${f.ids.all}/applications`,r=await get(url);
  assert.equal(r.status,200);assert.deepEqual(r.body.meta,{page:1,size:20,total_elements:2,total_pages:1});
  const a=r.body.data.find(a=>a.application_id===noCv.application_id),b=r.body.data.find(a=>a.application_id===withCv.application_id);
  assert.equal(a.cv,null);assert.equal(a.student.user_id,f.a.user_id);assert.deepEqual(a.selected_slots.map(s=>s.job_slot_id).sort(),(await f.slots(f.ids.all)).sort());
  assert.equal(b.cv.download_url,`/api/applications/${b.application_id}/cv`);assert.equal(b.cv.original_name,'hồ sơ.pdf');
  assert.doesNotMatch(JSON.stringify(r.body),/storage_key|password_hash|token_version|email|phone|availability/);
  assert.match(r.headers.get('cache-control'),/private.*no-store/);
  const p1=await get(url+'?size=1'),p2=await get(url+'?size=1&page=2');
  assert.equal(p1.body.meta.total_pages,2);assert.notEqual(p1.body.data[0].application_id,p2.body.data[0].application_id);
  assert.deepEqual((await get(url+'?page=3&size=1')).body.data,[]);
  assert.deepEqual((await get(`/api/jobs/${f.ids.empty}/applications`)).body.meta,{page:1,size:20,total_elements:0,total_pages:0});
});
test('D09 list rejects guest, other employer, students, admin and nonexistent job',async()=>{
  const url=`/api/jobs/${f.ids.all}/applications`;
  assert.equal((await get(url,null)).body.error.code,'AUTH_REQUIRED');
  assert.equal((await get(url,other)).body.error.code,'RESOURCE_FORBIDDEN');
  for(const actor of [f.a,f.b,f.admin])assert.equal((await get(url,actor)).body.error.code,'ROLE_FORBIDDEN');
  assert.equal((await get('/api/jobs/9223372036854775807/applications')).body.error.code,'JOB_NOT_FOUND');
});
test('D09 query/ID validation, duplicate and unknown query, GET body and API-17 no query',async()=>{
  for(const suffix of ['?status=FILLED','?status=','?size=0','?size=101','?page=0','?page=1.1','?page=9007199254740992','?page=9007199254740991&size=100','?status=PENDING&status=APPROVED','?page=1&page=2','?student_id=1','?status=PENDING%00'])
    assert.equal((await get(`/api/jobs/${f.ids.all}/applications`+suffix)).body.error.code,'INVALID_QUERY',suffix);
  for(const id of ['0','01','-1','9223372036854775808','abc'])for(const url of [`/api/jobs/${id}/applications`,`/api/applications/${id}`,`/api/applications/${id}/cv`])assert.equal((await get(url)).body.error.code,'INVALID_ID',url);
  for(const url of [`/api/applications/${noCv.application_id}`,`/api/applications/${withCv.application_id}/cv`])assert.equal((await get(url+'?download=true')).body.error.code,'INVALID_QUERY');
  const {request}=require('node:http');
  for(const url of [`/api/jobs/${f.ids.all}/applications`,`/api/applications/${noCv.application_id}`,`/api/applications/${noCv.application_id}/cv`]){
    const status=await new Promise((resolve,reject)=>{const r=request(base+url,{method:'GET',headers:{Authorization:'Bearer '+f.token(f.owner),'Content-Length':'2'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});r.on('error',reject);r.end('{}');});assert.equal(status,400);
  }
});
test('D09 detail/CV only owner student or employer; authorization precedes missing CV and storage',async()=>{
  for(const a of [noCv,withCv,legacy]) {
    const url=`/api/applications/${a.application_id}`;
    assert.equal((await get(url)).status,200);assert.equal((await get(url,a.student_id===f.a.user_id?f.a:f.b)).status,200);
    for(const actor of [other,f.admin,a.student_id===f.a.user_id?f.b:f.a])for(const suffix of ['', '/cv'])assert.equal((await get(url+suffix,actor)).body.error.code,'RESOURCE_FORBIDDEN');
    for(const suffix of ['', '/cv'])assert.equal((await get(url+suffix,null)).status,401);
  }
  for(const suffix of ['', '/cv'])assert.equal((await get('/api/applications/9223372036854775807'+suffix)).body.error.code,'APPLICATION_NOT_FOUND');
  let reads=0;const service=applicationService({db:f.db,cvStorage:{read(){reads++;throw Error('must not open');}}});
  await assert.rejects(service.cv(claims(f.owner),noCv.application_id),e=>e.code==='CV_NOT_FOUND');
  for(const actor of [other,f.admin,f.b])await assert.rejects(service.cv(claims(actor),noCv.application_id),e=>e.code==='RESOURCE_FORBIDDEN');
  assert.equal(reads,0);
});
test('D09 real PDF bytes, headers, no CV 404; legacy flat key maps only to private cv directory',async()=>{
  for(const a of [withCv,legacy])for(const actor of [f.owner,a.student_id===f.a.user_id?f.a:f.b]){
    const r=await get(`/api/applications/${a.application_id}/cv`,actor);
    assert.equal(r.status,200);assert.deepEqual(r.buffer,pdfBytes('D09 immutable CV'));
    assert.match(r.headers.get('content-type'),/^application\/pdf/);assert.equal(r.headers.get('content-disposition'),'inline; filename="cv.pdf"');assert.equal(r.headers.get('cache-control'),'private, no-store');
  }
  assert.equal((await get(`/api/applications/${noCv.application_id}/cv`)).body.error.code,'CV_NOT_FOUND');
});
test('D09 missing/corrupt/unreadable metadata path gives CV_UNAVAILABLE without paths; wrong actor remains forbidden',async()=>{
  const row=(await f.db.query('SELECT * FROM applications WHERE application_id=$1',[withCv.application_id])).rows[0],target=path.join(f.root,row.cv_storage_key),moved=target+'.held';
  await fs.rename(target,moved);
  try {
    const r=await get(`/api/applications/${withCv.application_id}/cv`);assert.equal(r.status,500);assert.equal(r.body.error.code,'CV_UNAVAILABLE');assert.doesNotMatch(JSON.stringify(r.body),/storage_key|\.pdf|[A-Z]:\\/);
    assert.equal((await get(`/api/applications/${withCv.application_id}/cv`,other)).body.error.code,'RESOURCE_FORBIDDEN');
    assert.notEqual((await get(`/api/applications/${withCv.application_id}`)).body.data.cv,null);
  }finally{await fs.rename(moved,target);}
  await fs.writeFile(target,Buffer.alloc(row.cv_size_bytes));
  try{assert.equal((await get(`/api/applications/${withCv.application_id}/cv`)).body.error.code,'CV_UNAVAILABLE');}finally{await fs.writeFile(target,pdfBytes('D09 immutable CV'));}
  for(const key of ['../secret.pdf','cv/../../secret.pdf','C:/private.pdf','cv\\secret.pdf','cv/sub/file.pdf']) {
    await f.db.query('UPDATE applications SET cv_storage_key=$2 WHERE application_id=$1',[withCv.application_id,key]);
    try{assert.equal((await get(`/api/applications/${withCv.application_id}/cv`)).body.error.code,'CV_UNAVAILABLE');}finally{await f.db.query('UPDATE applications SET cv_storage_key=$2 WHERE application_id=$1',[withCv.application_id,row.cv_storage_key]);}
  }
  await fs.rename(target,moved);await fs.mkdir(target);
  try{assert.equal((await get(`/api/applications/${withCv.application_id}/cv`)).body.error.code,'CV_UNAVAILABLE');}finally{await fs.rmdir(target);await fs.rename(moved,target);}
});
test('D09 storage rejects directory junctions before opening any CV',async()=>{
  const dir=path.join(f.root,'cv'),moved=path.join(f.root,'cv-held');await fs.rename(dir,moved);
  try {
    await fs.symlink(moved,dir,'junction');
    try{assert.equal((await get(`/api/applications/${withCv.application_id}/cv`)).body.error.code,'CV_UNAVAILABLE');}finally{await fs.unlink(dir);}
  }finally{await fs.rename(moved,dir);}
});
test('D09 ONE_TIME historical choices and approval effects; reading never decides or removes slots',async()=>{
  const url=`/api/applications/${onceApp}`,ids=await f.slots(onceJob);
  const pending=await get(url);assert.equal(pending.body.data.selected_slots.length,2);assert(pending.body.data.selected_slots.every(s=>s.approval_effect==='NOT_APPROVED'));
  const decided=new Date();await f.db.query("UPDATE applications SET status='APPROVED',decided_at=$2 WHERE application_id=$1",[onceApp,decided]);
  const approved=(await get(url)).body.data;assert.equal(approved.decided_at,decided.toISOString());assert.deepEqual(approved.selected_slots.map(s=>s.approval_effect),['PASSED_BEFORE_APPROVAL','EFFECTIVE']);
  assert.deepEqual(approved.selected_slots.map(s=>s.job_slot_id),ids);
  await f.db.query("UPDATE applications SET status='JOB_CANCELLED',status_before_cancel='APPROVED' WHERE application_id=$1",[onceApp]);
  const cancelled=(await get(url)).body.data;assert.equal(cancelled.status,'JOB_CANCELLED');assert.equal(cancelled.status_before_cancel,'APPROVED');assert.equal(cancelled.decided_at,approved.decided_at);assert.equal(cancelled.selected_slots.length,2);
});
test('D09 all five application filters; history stays readable despite hidden/closed/locked job owner or locked candidate',async()=>{
  const id=await f.job('D09 history statuses'),a=await add(id);
  for(const status of ['PENDING','APPROVED','REJECTED','JOB_EXPIRED','JOB_CANCELLED']){
    const decided=['APPROVED','REJECTED'].includes(status)?new Date():null;
    await f.db.query('UPDATE applications SET status=$2,decided_at=$3,status_before_cancel=$4 WHERE application_id=$1',[a.application_id,status,decided,status==='JOB_CANCELLED'?'PENDING':null]);
    const r=await get(`/api/jobs/${id}/applications?status=${status}`);assert.equal(r.body.data.length,1);assert.equal(r.body.data[0].status,status);
  }
  await f.db.query("UPDATE job_posts SET status='CANCELLED',moderation_status='PENDING',moderated_at=NULL,moderated_by=NULL,cancelled_at=now(),cancel_reason='D09 fixture' WHERE job_id=$1",[id]);
  await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=now(),locked_by=$2,lock_reason='D09 fixture' WHERE user_id=$1",[f.owner.user_id,f.admin.user_id]);
  try{assert.equal((await get(`/api/applications/${a.application_id}`,f.a)).status,200);assert.equal((await get(`/api/applications/${a.application_id}`)).body.error.code,'ACCOUNT_LOCKED');}finally{await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.owner.user_id]);}
  await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=now(),locked_by=$2,lock_reason='D09 fixture' WHERE user_id=$1",[f.a.user_id,f.admin.user_id]);
  try{assert.equal((await get(`/api/jobs/${id}/applications`)).status,200);}finally{await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[f.a.user_id]);}
});
test('D09 locked/stale JWT blocks list/detail/CV on every request, unlock never revives old JWT',async()=>{
  const token=f.token(other);
  await f.db.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_at=now(),locked_by=$2,lock_reason='D09 fixture' WHERE user_id=$1",[other.user_id,f.admin.user_id]);
  const urls=[`/api/jobs/${f.ids.all}/applications`,`/api/applications/${withCv.application_id}`,`/api/applications/${withCv.application_id}/cv`];
  try{for(const url of urls)assert.equal((await get(url,other,{headers:{Authorization:'Bearer '+token}})).body.error.code,'ACCOUNT_LOCKED');}
  finally{await f.db.query("UPDATE users SET account_status='ACTIVE' WHERE user_id=$1",[other.user_id]);}
  for(const url of urls)assert.equal((await get(url,other,{headers:{Authorization:'Bearer '+token}})).body.error.code,'INVALID_TOKEN');other.token_version++;
});
test('D09 count and page use one real PG snapshot under concurrent status change',async()=>{
  const id=await f.job('D09 snapshot'),a=await add(id);let changed=false;
  const db={async connect(){const c=await f.db.connect();return {async query(sql,v){const result=await c.query(sql,v);if(sql.startsWith('SELECT count(*) FROM applications') && !changed){changed=true;await f.db.query("UPDATE applications SET status='JOB_EXPIRED' WHERE application_id=$1",[a.application_id]);}return result;},release(){c.release();}};}};
  const result=await applicationService({db}).list(claims(f.owner),id,{status:'PENDING',page:1,size:20});
  assert.equal(result.meta.total_elements,1);assert.equal(result.data.length,1);assert.equal(result.data[0].status,'PENDING');
  assert.equal((await get(`/api/jobs/${id}/applications?status=PENDING`)).body.meta.total_elements,0);
});
test('D09 read endpoints preserve applications, selected slots and original CV after profile/new application changes',async()=>{
  const before=(await f.db.query('SELECT * FROM applications WHERE application_id=$1',[legacy.application_id])).rows[0];
  const links=(await f.db.query('SELECT * FROM application_selected_slots WHERE application_id=$1',[legacy.application_id])).rows;
  await f.db.query("UPDATE student_profiles SET full_name='D09 new profile name' WHERE user_id=$1",[f.a.user_id]);
  await add(await f.job('D09 another CV'),{cv:true});
  for(let i=0;i<3;i++){await get(`/api/applications/${legacy.application_id}`);await get(`/api/applications/${legacy.application_id}/cv`);await get(`/api/jobs/${legacy.job_id}/applications`);}
  assert.deepEqual((await f.db.query('SELECT * FROM applications WHERE application_id=$1',[legacy.application_id])).rows[0],before);
  assert.deepEqual((await f.db.query('SELECT * FROM application_selected_slots WHERE application_id=$1',[legacy.application_id])).rows,links);
  assert.deepEqual((await get(`/api/applications/${legacy.application_id}/cv`)).buffer,pdfBytes('D09 immutable CV'));
});
test('D09 runtime target READ ONLY: legacy CV HTTP authorization and bytes, 13 checksums and all table digests unchanged',async()=>{
  const {getPool,closePool}=require('../src/config/db');const db=getPool(),client=await db.connect();let runtime;
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    assert.equal((await client.query('SELECT current_database() name')).rows[0].name,'student_jobs_nhom5_v4');
    const migrations=await readMigrations(path.join(__dirname,'../migrations')),actual=(await client.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
    assert.equal(actual.length,13);for(const m of migrations)assert.equal(actual.find(a=>a.version===m.version)?.checksum,m.checksum);
    const tables=(await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'schema_migrations' ORDER BY tablename")).rows.map(r=>r.tablename);assert.equal(tables.length,13);
    const digest=async()=>{const result={};for(const t of tables){assert.match(t,/^[a-z_]+$/);result[t]=(await client.query(`SELECT count(*)::int n,md5(COALESCE(string_agg(row_to_json(t)::text,'' ORDER BY row_to_json(t)::text),'')) hash FROM public.${t} t`)).rows[0];}return result;};
    const before=await digest();
    // Read-only adapter keeps every HTTP service query within the verified transaction.
    const adapter={query:(...args)=>client.query(...args),async connect(){return {query:async(sql,v)=>/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)?{rows:[]}:client.query(sql,v),release(){}};}};
    runtime=createApp({authDb:adapter,locationDb:adapter,jwtSecret:SECRET}).listen(0,'127.0.0.1');await once(runtime,'listening');const origin='http://127.0.0.1:'+runtime.address().port;
    const rows=(await client.query('SELECT a.application_id,a.cv_storage_key,a.cv_size_bytes,u.* FROM applications a JOIN users u ON u.user_id=a.student_id WHERE a.cv_storage_key IS NOT NULL')).rows;
    assert(rows.length>0,'Existing runtime legacy CV required');
    for(const row of rows){const response=await fetch(origin+`/api/applications/${row.application_id}/cv`,{headers:{Authorization:'Bearer '+f.token(row)}});assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),await cvStorageService().read(row.cv_storage_key,row.cv_size_bytes));}
    assert.deepEqual(await digest(),before);await client.query('ROLLBACK');
  }finally{if(runtime)await new Promise(r=>runtime.close(r));await client.query('ROLLBACK').catch(()=>{});client.release();await closePool();}
});
