'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {openLifecycleFixture}=require('./helpers/lifecycleFixture');
const {pdfBytes}=require('./helpers/applicationFixture');
const {hashPassword}=require('../src/services/authService');

test('D17 HTTP: register -> moderate -> matching -> optional CV -> decisions -> notifications -> completion -> reviews -> lock/unlock',async()=>{
  const f=await openLifecycleFixture(),users=[],jobs=[];
  let server;
  try {
    server=f.app.listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port,password='D17FlowPassword!';
    async function call(path,{token,body,method=body===undefined?'GET':'POST',status=200}={}) {
      const response=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined||body instanceof FormData?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)})});
      const payload=await response.json();
      assert.equal(response.status,status,path+': '+JSON.stringify(payload));
      assert.doesNotMatch(JSON.stringify(payload),/password_hash|token_version|storage_key/);
      return payload;
    }
    const login=async email=>(await call('/api/auth/login',{body:{email,password}})).data.access_token;
    const prefix='d17-'+Date.now();
    async function register(role,index) {
      const email=prefix+'-'+index+'@example.invalid';
      const profile=role==='STUDENT'?{full_name:'Sinh viên kiểm thử D17'}:{display_name:'Nhà tuyển dụng kiểm thử D17',contact_name:'Liên hệ fixture',phone:'0901234567',business_type:'COMPANY',industry_id:f.category.category_id,...f.location,address_detail:'Địa chỉ fixture'};
      const {data}=await call('/api/auth/register',{body:{email,password,role,...profile},status:201});
      users.push(data.user.user_id);
      return {id:data.user.user_id,email,token:await login(email)};
    }
    const owner=await register('EMPLOYER',0),a=await register('STUDENT',1),b=await register('STUDENT',2);
    await f.db.query('UPDATE users SET password_hash=$1 WHERE user_id=$2',[await hashPassword(password),f.admin.user_id]);
    const admin=await login(f.admin.email);
    const created=await call('/api/jobs',{token:owner.token,status:201,body:{title:prefix+' công việc ca đêm',description:'Kiểm thử xuyên suốt API thật, không PII.',work_time:'Lịch có cấu trúc',category_id:f.category.category_id,salary_min:'25000',salary_max:'30000',salary_unit:'HOUR',...f.location,location_detail:'Địa điểm fixture',schedule_type:'WEEKLY',schedule_start_date:'2099-01-01',time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}]}});
    const job=created.data; jobs.push(job.job_id);
    assert.equal(job.status,'RECRUITING');assert.equal(job.moderation_status,'PENDING');
    await call('/api/jobs/'+job.job_id,{status:404});
    await call('/api/admin/jobs/'+job.job_id+'/moderation',{token:admin,method:'PATCH',body:{moderation_status:'APPROVED'}});
    assert.equal((await call('/api/jobs/'+job.job_id)).data.moderation_status,'APPROVED');
    assert((await call('/api/jobs?keyword='+encodeURIComponent(prefix))).data.some(j=>j.job_id===job.job_id));
    await call('/api/student/availability',{token:a.token,method:'PUT',body:{slots:[{day_of_week:7,start_time:'21:00',end_time:'03:00'}]}});
    const recommendations=await call('/api/student/job-recommendations?category_id='+f.category.category_id,{token:a.token});
    const match=recommendations.data.find(item=>item.job.job_id===job.job_id);
    assert(match);assert.equal(match.match_percent,100);
    // B has no availability: matching is advisory and must never block applying.
    assert.deepEqual((await call('/api/student/job-recommendations',{token:b.token})).data,[]);
    const bytes=pdfBytes('D17 original CV');
    async function apply(user,withCv) {
      const body=new FormData();body.set('selected_slot_ids',JSON.stringify(job.time_slots.map(s=>s.job_slot_id)));
      if(withCv)body.set('cv',new Blob([bytes],{type:'application/pdf'}),'d17-cv.pdf');
      return (await call('/api/jobs/'+job.job_id+'/applications',{token:user.token,body,status:201})).data;
    }
    const aa=await apply(a,true),bb=await apply(b,false);
    assert.equal(aa.status,'PENDING');assert(aa.cv);assert.equal(bb.cv,null);
    assert.equal((await call('/api/jobs/'+job.job_id+'/applications',{token:owner.token})).data.length,2);
    const cv=await fetch(base+'/api/applications/'+aa.application_id+'/cv',{headers:{Authorization:'Bearer '+owner.token}});
    assert.equal(cv.status,200);assert.deepEqual(Buffer.from(await cv.arrayBuffer()),bytes);
    assert.equal((await call('/api/applications/'+bb.application_id+'/cv',{token:owner.token,status:404})).error.code,'CV_NOT_FOUND');
    assert.equal((await call('/api/applications/'+aa.application_id+'/cv',{token:b.token,status:403})).error.code,'RESOURCE_FORBIDDEN');
    assert.equal((await call('/api/jobs/'+job.job_id,{token:owner.token,method:'PATCH',body:{title:'Không được sửa'},status:409})).error.code,'MODERATION_EDIT_NOT_ALLOWED');
    assert.equal((await call('/api/jobs/'+job.job_id+'/status',{token:owner.token,method:'PATCH',body:{status:'FILLED'},status:409})).error.code,'PENDING_APPLICATIONS_EXIST');
    for(const [app,status] of [[aa,'APPROVED'],[bb,'REJECTED']])await call('/api/applications/'+app.application_id+'/status',{token:owner.token,method:'PATCH',body:{status}});
    for(const [user,app,status] of [[a,aa,'APPROVED'],[b,bb,'REJECTED']]) {
      const rows=(await call('/api/student/applications',{token:user.token})).data;
      assert.equal(rows.find(row=>row.application_id===app.application_id).status,status);
      const notices=(await call('/api/notifications',{token:user.token})).data;
      assert.equal(notices.filter(n=>n.application_id===app.application_id).length,1);
    }
    for(const status of ['FILLED','COMPLETED'])assert.equal((await call('/api/jobs/'+job.job_id+'/status',{token:owner.token,method:'PATCH',body:{status}})).data.status,status);
    for(const user of [a,owner])await call('/api/applications/'+aa.application_id+'/reviews',{token:user.token,status:201,body:{rating:5,comment:'Đánh giá fixture D17'}});
    assert.equal((await call('/api/applications/'+aa.application_id+'/reviews',{token:a.token})).data.length,2);
    assert.equal((await call('/api/applications/'+bb.application_id+'/reviews',{token:b.token,status:409,body:{rating:5}})).error.code,'REVIEW_NOT_ALLOWED');
    await call('/api/admin/users/'+a.id+'/status',{token:admin,method:'PATCH',body:{account_status:'LOCKED',lock_reason:'Kiểm thử D17'}});
    assert.equal((await call('/api/student/applications',{token:a.token,status:403})).error.code,'ACCOUNT_LOCKED');
    await call('/api/admin/users/'+a.id+'/status',{token:admin,method:'PATCH',body:{account_status:'ACTIVE'}});
    assert.equal((await call('/api/student/applications',{token:a.token,status:401})).error.code,'INVALID_TOKEN');
    a.token=await login(a.email);
    assert.equal((await call('/api/applications/'+aa.application_id,{token:a.token})).data.status,'APPROVED');
    assert.equal((await call('/api/applications/'+aa.application_id+'/reviews',{token:a.token})).data.length,2);
  } finally {
    if(server)await new Promise(resolve=>server.close(resolve));
    try {
      await f.db.query('DELETE FROM reviews WHERE application_id IN (SELECT application_id FROM applications WHERE job_id=ANY($1::bigint[]))',[jobs]);
      await f.db.query('DELETE FROM notifications WHERE application_id IN (SELECT application_id FROM applications WHERE job_id=ANY($1::bigint[]))',[jobs]);
      await f.db.query('DELETE FROM application_selected_slots WHERE application_id IN (SELECT application_id FROM applications WHERE job_id=ANY($1::bigint[]))',[jobs]);
      await f.db.query('DELETE FROM applications WHERE job_id=ANY($1::bigint[])',[jobs]);
      await f.db.query('DELETE FROM job_time_slots WHERE job_id=ANY($1::bigint[])',[jobs]);
      await f.db.query('DELETE FROM job_posts WHERE job_id=ANY($1::bigint[])',[jobs]);
      await f.db.query('DELETE FROM student_availability_slots WHERE student_id=ANY($1::bigint[])',[users]);
      await f.db.query('DELETE FROM student_profiles WHERE user_id=ANY($1::bigint[])',[users]);
      await f.db.query('DELETE FROM employer_profiles WHERE user_id=ANY($1::bigint[])',[users]);
      await f.db.query('DELETE FROM users WHERE user_id=ANY($1::bigint[])',[users]);
    } finally {await f.close();}
  }
});
