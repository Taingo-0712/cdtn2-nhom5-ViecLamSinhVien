'use strict';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),{once}=require('node:events');
const {openLifecycleFixture}=require('./helpers/lifecycleFixture');
const {workflowService}=require('../src/services/workflowService');
let f,server,base;
const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
async function request(path='/api/notifications',actor=f.a,options={}) {
  const response=await fetch(base+path,{...options,headers:{...(actor?{Authorization:'Bearer '+f.token(actor)}:{}),...options.headers}});
  return {status:response.status,headers:response.headers,body:await response.json()};
}
const get=(actor=f.a,query='')=>request('/api/notifications'+query,actor);
async function scenario(users=[f.a],slots=[{start_at:'2099-01-04T22:00+07:00',end_at:'2099-01-05T02:00+07:00'}]) {
  const job=await f.job('D14 công việc',{type:'ONE_TIME',slots}),apps=[];
  for(const user of users) {
    const form=new FormData();form.append('selected_slot_ids',JSON.stringify(await f.slots(job)));
    const r=await request(`/api/jobs/${job}/applications`,user,{method:'POST',body:form});assert.equal(r.status,201);apps.push(r.body.data);
  }
  return {job,apps};
}
const decide=(id,status,actor=f.owner)=>request(`/api/applications/${id}/status`,actor,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status})});
const cancel=(id,reason)=>request(`/api/jobs/${id}/status`,f.owner,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'CANCELLED',cancel_reason:reason})});
const count=async()=>Number((await f.db.query('SELECT count(*) FROM notifications')).rows[0].count);
const forApp=(r,id)=>r.body.data.filter(n=>n.application_id===id);
function boundaryDb(match,work) {return {async connect(){const c=await f.db.connect();return {release:()=>c.release(),async query(sql,params){if(match(sql,params))await work(c,params);return c.query(sql,params);}};}};}
before(async()=>{f=await openLifecycleFixture();server=f.app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;});
after(async()=>{try{if(server)await new Promise(r=>server.close(r));}finally{if(f)await f.close();}});

test('D14 API-22 empty/default pagination is private and GET never inserts',async()=>{
  const before=await count(),r=await get();assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(r.body,{data:[],meta:{page:1,size:20,total_elements:0,total_pages:0}});
  await Promise.all(Array.from({length:5},()=>get()));assert.equal(await count(),before);
  assert.equal((await get(f.a,'?page=2&size=100')).body.data.length,0);
});

test('D14 HTTP approve/reject commits exactly one correct-recipient event, GET isolates students',async()=>{
  const s=await scenario([f.a,f.b]);
  for(const [i,status] of ['APPROVED','REJECTED'].entries()) {
    assert.equal((await decide(s.apps[i].application_id,status)).status,200);
    const r=await get(f.students[i]);const [n]=forApp(r,s.apps[i].application_id);assert.ok(n);
    assert.deepEqual(Object.keys(n).sort(),['notification_id','application_id','recipient_id','message','created_at'].sort());
    for(const key of ['notification_id','application_id','recipient_id'])assert.equal(typeof n[key],'string');
    assert.equal(n.recipient_id,f.students[i].user_id);assert.match(n.created_at,/Z$/);assert.match(n.message,i?/từ chối/:/được duyệt/);
    assert.equal(forApp(await get(f.students[1-i]),s.apps[i].application_id).length,0);
    const before=await count();assert.equal((await decide(s.apps[i].application_id,status)).status,409);assert.equal(await count(),before);
  }
});

test('D14 API-22 rejects unknown/duplicate/malformed query and GET body without writes',async()=>{
  const before=await count();
  for(const query of ['?recipient_id='+f.b.user_id,'?student_id=1','?application_id=1','?status=APPROVED','?is_read=false','?page=1&page=2','?size=5&size=20','?page=0','?page=-1','?page=01','?page=1.2','?page=1e2','?page=','?size=0','?size=101','?size=abc','?page=9007199254740992','?page=9007199254740991&size=100','?size=%00','?page=1%0A',"?page=1%27%3BSELECT%201"])
    assert.equal((await get(f.a,query)).body.error.code,'INVALID_QUERY',query);
  const http=require('node:http');
  const r=await new Promise((resolve,reject)=>{const req=http.request(base+'/api/notifications',{method:'GET',headers:{Authorization:'Bearer '+f.token(f.a),'Content-Length':2}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve(JSON.parse(body)));});req.on('error',reject);req.end('{}');});
  assert.equal(r.error.code,'INVALID_QUERY');assert.equal(await count(),before);
});

test('D14 authentication, roles, locked account and invalidated tokens cannot read notifications',async()=>{
  for(const [actor,code] of [[null,'AUTH_REQUIRED'],[f.owner,'ROLE_FORBIDDEN'],[f.admin,'ROLE_FORBIDDEN'],[{...f.a,token_version:99},'INVALID_TOKEN']]) {
    const r=await get(actor);assert.equal(r.body.error.code,code);assert.match(r.headers.get('cache-control'),/no-store/);
  }
  await f.db.query("UPDATE users SET account_status='LOCKED',token_version=token_version+1,locked_at=now(),locked_by=$2,lock_reason='D14 fixture' WHERE user_id=$1",[f.a.user_id,f.admin.user_id]);
  try{assert.equal((await get()).body.error.code,'ACCOUNT_LOCKED');}
  finally{await f.db.query("UPDATE users SET account_status='ACTIVE',locked_at=NULL,locked_by=NULL,lock_reason=NULL WHERE user_id=$1",[f.a.user_id]);}
  assert.equal((await get()).body.error.code,'INVALID_TOKEN');f.a.token_version++;
  assert.equal((await get()).status,200);
  await assert.rejects(workflowService({db:f.db}).notifications(claims(f.owner),{page:1,size:20}),e=>e.code==='ROLE_FORBIDDEN');
  await assert.rejects(workflowService({db:f.db}).notifications({...claims(f.a),token_version:99},{page:1,size:20}),e=>e.code==='INVALID_TOKEN');
});

test('D14 pagination newest-first is stable for equal timestamps and preserves BIGINT, Unicode/HTML literally',async()=>{
  const s=await scenario(),id=s.apps[0].application_id;
  const text="D14 <img src=x onerror=alert(1)> 😀 '); DELETE FROM users; --";
  for(let i=0;i<7;i++)await f.db.query('INSERT INTO notifications(notification_id,application_id,recipient_id,message,created_at) VALUES($1,$2,$3,$4,$5)',[String(9007199254741000n+BigInt(i)),id,f.a.user_id,text,'2100-01-01T00:00Z']);
  const a=await get(f.a,'?size=5'),b=await get(f.a,'?size=5&page=2');
  assert.equal(a.body.meta.size,5);assert.equal(a.body.data.length,5);assert.equal(a.body.meta.total_pages,Math.ceil(a.body.meta.total_elements/5));
  assert.equal(a.body.data[0].notification_id,'9007199254741006');assert.equal(b.body.data[0].notification_id,'9007199254741001');
  assert.equal(new Set([...a.body.data,...b.body.data].map(n=>n.notification_id)).size,a.body.data.length+b.body.data.length);
  assert.equal(a.body.data[0].message,text);assert.equal((await get(f.b)).body.data.some(n=>n.message===text),false);
  const before=await count();await get(f.a,'?size=1');await get(f.a,'?page=99999');assert.equal(await count(),before);
});

test('D14 count and page share a read-only snapshot while a new event commits concurrently',async()=>{
  const s=await scenario(),before=await get();let inserted=false;
  const db=boundaryDb(sql=>sql.startsWith('SELECT notification_id,'),async()=>{if(!inserted){inserted=true;await f.db.query('INSERT INTO notifications(application_id,recipient_id,message) VALUES($1,$2,$3)',[s.apps[0].application_id,f.a.user_id,'D14 concurrent event']);}});
  const r=await workflowService({db}).notifications(claims(f.a),{page:1,size:100});
  assert.equal(r.meta.total_elements,before.body.meta.total_elements);assert.equal(r.data.length,r.meta.total_elements);assert.equal(r.data.some(n=>n.message==='D14 concurrent event'),false);
  assert.equal((await get(f.a,'?size=100')).body.meta.total_elements,r.meta.total_elements+1);
});

test('D14 cancellation of pending/approved/rejected sends three reasons and keeps previous history',async()=>{
  const s=await scenario(f.students.slice(0,3));await decide(s.apps[1].application_id,'APPROVED');await decide(s.apps[2].application_id,'REJECTED');
  const reason='Sự kiện ngừng tổ chức.\nGiữ nguyên lý do <b>😀</b>';const before=await count();
  assert.equal((await cancel(s.job,'  '+reason+'  ')).status,200);assert.equal(await count(),before+3);
  for(let i=0;i<3;i++) {
    const ns=forApp(await get(f.students[i]),s.apps[i].application_id);assert.equal(ns.length,i?2:1);assert.equal(ns.filter(n=>n.message.endsWith(reason)).length,1);
    assert.ok(ns.every(n=>n.recipient_id===f.students[i].user_id));
    const row=(await f.db.query('SELECT status,status_before_cancel FROM applications WHERE application_id=$1',[s.apps[i].application_id])).rows[0];
    assert.deepEqual(row,{status:'JOB_CANCELLED',status_before_cancel:['PENDING','APPROVED','REJECTED'][i]});
  }
  assert.equal((await cancel(s.job,reason)).status,409);assert.equal(await count(),before+3);
});

test('D14 worker expiry/automatic FILLED remain readable and idempotent for the affected students',async()=>{
  const s=await scenario([f.a,f.b]);await decide(s.apps[1].application_id,'APPROVED');
  const worker=workflowService({db:f.db,clock:async()=>new Date('2099-01-05T00:00Z')}),before=await count();
  await Promise.all([worker.reconcile(s.job),worker.reconcile(s.job)]);await worker.reconcile(s.job);
  assert.equal(await count(),before+2);assert.equal((await f.db.query('SELECT status FROM job_posts WHERE job_id=$1',[s.job])).rows[0].status,'FILLED');
  assert.match(forApp(await get(f.a,'?size=100'),s.apps[0].application_id)[0].message,/hết hạn/);
  const ns=forApp(await get(f.b),s.apps[1].application_id);assert.equal(ns.length,2);assert.ok(ns.some(n=>n.message.includes('FILLED')));
  const expired=await scenario([f.a]);await worker.reconcile(expired.job);assert.equal((await f.db.query('SELECT status FROM job_posts WHERE job_id=$1',[expired.job])).rows[0].status,'EXPIRED');
  assert.equal(forApp(await get(f.a,'?size=100'),expired.apps[0].application_id).length,1);
});

test('D14 failed multi-student notification INSERT rolls back status and leaves no false API-22 events',async()=>{
  const s=await scenario(f.students.slice(0,3)),before=await count();
  const db=boundaryDb((sql,p)=>sql.startsWith('INSERT INTO notifications') && p[0]===s.apps[1].application_id,async c=>{await c.query("INSERT INTO notifications(application_id,recipient_id,message) VALUES(0,0,'')");});
  await assert.rejects(workflowService({db}).changeStatus(claims(f.owner),s.job,{status:'CANCELLED',cancel_reason:'D14 rollback'}));
  assert.equal(await count(),before);assert.equal((await f.db.query('SELECT status FROM job_posts WHERE job_id=$1',[s.job])).rows[0].status,'RECRUITING');
  for(let i=0;i<3;i++){assert.equal(forApp(await get(f.students[i],'?size=100'),s.apps[i].application_id).length,0);assert.equal((await f.db.query('SELECT status FROM applications WHERE application_id=$1',[s.apps[i].application_id])).rows[0].status,'PENDING');}
});

test('D14 failed list query rolls back and releases its connection for a successful retry',async()=>{
  let released=false,rollback=false;
  const db={async connect(){const c=await f.db.connect();return {release(){released=true;c.release();},async query(sql,p){if(sql==='ROLLBACK')rollback=true;if(sql.startsWith('SELECT notification_id,'))await c.query('SELECT invalid_d14_column');return c.query(sql,p);}};}};
  await assert.rejects(workflowService({db}).notifications(claims(f.a),{page:1,size:20}));assert.ok(released&&rollback);assert.equal((await get()).status,200);
});
