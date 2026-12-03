'use strict';
const {once}=require('node:events'),{spawn}=require('node:child_process'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
const {openApplicationFixture,pdfBytes}=require('./helpers/applicationFixture');
const {openLifecycleFixture}=require('./helpers/lifecycleFixture');
const {openReviewFixture}=require('./helpers/reviewFixture');
const {applicationService}=require('../src/services/applicationService');
const {workflowService}=require('../src/services/workflowService');
const {createApp}=require('../src/app'),{SECRET}=require('./helpers/registrationFixture');
const {hashPassword}=require('../src/services/authService');
async function runApplicationReadBrowser({inspect,scenario='read',channel='msedge'}={}) {
  if(process.env.NODE_ENV!=='test')throw Error('D09 browser runner requires NODE_ENV=test.');
  let fixture,server,vite,browser,page;const extra=[];
  try {
    fixture=await (scenario==='review'?openReviewFixture():['student','lifecycle','notifications','dashboard','ux'].includes(scenario)?openLifecycleFixture():openApplicationFixture());const f=fixture,password='FixtureD09!2026',hash=await hashPassword(password);
    if(scenario==='ux')f.browserUsers=extra;
    f.other=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES($1,$2,'EMPLOYER') RETURNING *",['d09-browser-'+Date.now()+'@example.invalid',hash])).rows[0];extra.push(f.other.user_id);
    await f.db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D09 Other employer')",[f.other.user_id]);
    await f.db.query('UPDATE users SET password_hash=$1 WHERE user_id=ANY($2::bigint[])',[hash,[f.a.user_id,f.b.user_id,f.owner.user_id,f.admin.user_id,...(f.students||[]).map(u=>u.user_id)]]);
    await f.db.query("UPDATE student_profiles SET full_name=CASE WHEN user_id=$1 THEN 'Ứng viên không CV' ELSE 'Ứng viên có CV' END WHERE user_id=ANY($2::bigint[])",[f.a.user_id,[f.a.user_id,f.b.user_id]]);
    const service=applicationService({db:f.db,cvStorage:f.storage}),claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
    f.noCv=(await service.apply(claims(f.a),f.ids.all,await f.slots(f.ids.all))).data;
    f.withCv=(await service.apply(claims(f.b),f.ids.all,await f.slots(f.ids.all),{buffer:pdfBytes('D09 browser'),mimetype:'application/pdf',originalname:'CV ứng viên.pdf'})).data;
    for(let i=0;i<5;i++){
      const user=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES($1,$2,'STUDENT') RETURNING *",['d09-page-'+Date.now()+'-'+i+'@example.invalid',hash])).rows[0];extra.push(user.user_id);
      await f.db.query('INSERT INTO student_profiles(user_id,full_name) VALUES($1,$2)',[user.user_id,'Ứng viên phân trang '+i]);
      await service.apply(claims(user),f.ids.all,await f.slots(f.ids.all));
    }
    const now=Date.now();f.mixedJob=await f.job('D09 Lịch có ca đã qua và tương lai',{type:'ONE_TIME',slots:[{start_at:new Date(now-86400000),end_at:new Date(now-82800000)},{start_at:new Date(now+86400000),end_at:new Date(now+90000000)}]});
    f.mixedApp=(await f.db.query('INSERT INTO applications(job_id,student_id,applied_at) VALUES($1,$2,$3) RETURNING application_id',[f.mixedJob,f.a.user_id,new Date(now-172800000)])).rows[0].application_id;
    for(const id of await f.slots(f.mixedJob))await f.db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[f.mixedApp,id]);
    if(scenario==='decision') {
      for(const [key,job] of [['lockedApp',f.ids.day],['staleApp',f.ids.night]])f[key]=(await service.apply(claims(f.a),job,await f.slots(job))).data.application_id;
      async function historical(key,options) {
        const job=await f.job('D10 '+key,options);
        f[key]=(await f.db.query('INSERT INTO applications(job_id,student_id,applied_at) VALUES($1,$2,$3) RETURNING application_id',[job,f.a.user_id,new Date(now-172800000)])).rows[0].application_id;
        for(const id of await f.slots(job))await f.db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[f[key],id]);
      }
      await historical('expiredApp',{type:'ONE_TIME',slots:[{start_at:new Date(now-86400000),end_at:new Date(now-82800000)}]});
      await historical('weeklyLateApp',{start:'2000-01-01'});
      f.legacyApp=(await service.apply(claims(f.a),f.ids.legacy,[])).data.application_id;
    }
    if(scenario==='student') {
      f.studentCv=(await service.apply(claims(f.a),f.ids.night,await f.slots(f.ids.night),{buffer:pdfBytes('D11 browser'),mimetype:'application/pdf',originalname:'CV sinh viên.pdf'})).data;
      await service.decide(claims(f.owner),f.studentCv.application_id,{status:'APPROVED'});
      f.studentRejected=(await service.apply(claims(f.a),f.ids.day,await f.slots(f.ids.day))).data;
      await service.decide(claims(f.owner),f.studentRejected.application_id,{status:'REJECTED'});
      f.studentExpired=(await service.apply(claims(f.a),f.ids.monday,await f.slots(f.ids.monday))).data;
      await f.db.query("UPDATE job_posts SET schedule_end_date='2099-01-31' WHERE job_id=$1",[f.ids.monday]);
      await workflowService({db:f.db,clock:async()=>new Date('2100-01-01T00:00Z')}).reconcile(f.ids.monday);
      f.studentCancelled=(await service.apply(claims(f.a),f.ids.any,await f.slots(f.ids.any))).data;
      await service.decide(claims(f.owner),f.studentCancelled.application_id,{status:'APPROVED'});
      await workflowService({db:f.db}).changeStatus(claims(f.owner),f.ids.any,{status:'CANCELLED',cancel_reason:'D11 NTD hủy lịch tuyển dụng'});
      await service.decide(claims(f.owner),f.mixedApp,{status:'APPROVED',confirm_late_approval:true});
      await workflowService({db:f.db}).changeStatus(claims(f.owner),f.mixedJob,{status:'FILLED'});
    }
    if(scenario==='lifecycle') {
      f.lifecycle={};
      for(const name of ['close','cancel','none','today','auto']) {
        const date=name==='today'?new Date(Date.now()+7*3600000).toISOString().slice(0,10):'2099-01-04';
        const job=await f.job('D12 '+name,{type:'ONE_TIME',slots:[{start_at:date+'T22:00+07',end_at:(name==='today'?date:'2099-01-04')+'T23:00+07'}]});
        f.lifecycle[name]={id:job,title:'D12 '+name};
        if(['close','cancel','auto'].includes(name)) {
          const row=(await service.apply(claims(f.a),job,await f.slots(job))).data;
          f.lifecycle[name].application=row.application_id;
          if(name!=='close')await service.decide(claims(f.owner),row.application_id,{status:'APPROVED'});
        }
      }
    }
    if(scenario==='notifications') {
      await service.decide(claims(f.owner),f.noCv.application_id,{status:'APPROVED'});
      f.notificationReason='Sự kiện tạm ngừng.\n<img src=x onerror=window.d14Injected=true> '+ 'D14'.repeat(100);
      await workflowService({db:f.db}).changeStatus(claims(f.owner),f.ids.all,{status:'CANCELLED',cancel_reason:f.notificationReason});
      for(let i=0;i<5;i++) {
        const job=await f.job('D14 kết quả '+i),a=(await service.apply(claims(f.a),job,await f.slots(job))).data;
        await service.decide(claims(f.owner),a.application_id,{status:i%2?'REJECTED':'APPROVED'});
      }
      const expired=await f.job('D14 hết ca',{type:'ONE_TIME',slots:[{start_at:'2099-01-04T22:00+07',end_at:'2099-01-04T23:00+07'}]});
      f.notificationExpired=(await service.apply(claims(f.a),expired,await f.slots(expired))).data.application_id;
      await workflowService({db:f.db,clock:async()=>new Date('2100-01-01T00:00Z')}).reconcile(expired);
      const job=await f.job('D14 kết quả mới');f.notificationPending=(await service.apply(claims(f.a),job,await f.slots(job))).data.application_id;
    }
    if(scenario==='review') {
      const job=await f.job('D13 công việc hoàn thành');f.reviewJob=job;f.reviewApps=[];
      for(const user of [f.a,f.b]) {
        const row=(await service.apply(claims(user),job,await f.slots(job))).data;
        await service.decide(claims(f.owner),row.application_id,{status:'APPROVED'});f.reviewApps.push(row.application_id);
      }
      await workflowService({db:f.db}).changeStatus(claims(f.owner),job,{status:'FILLED'});
      await workflowService({db:f.db}).changeStatus(claims(f.owner),job,{status:'COMPLETED'});
      f.reviewCancelled=(await f.reviewScenario({jobStatus:'CANCELLED',applicationStatus:'JOB_CANCELLED'})).application.application_id;
      f.reviewRejected=(await f.reviewScenario({applicationStatus:'REJECTED'})).application.application_id;
    }
    const app=createApp({authDb:f.db,locationDb:f.db,jwtSecret:SECRET,probe:async()=>{},cvStorage:f.storage,corsOrigin:'http://localhost:5188'});
    server=app.listen(8100,'127.0.0.1');await once(server,'listening');
    const frontend=path.resolve(__dirname,'../../frontend');
    vite=spawn(process.execPath,[path.join(frontend,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5188','--strictPort'],{cwd:frontend,env:{...process.env,VITE_API_BASE_URL:'http://localhost:8100'},stdio:'pipe',windowsHide:true});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Vite did not start.')),15000);vite.stdout.on('data',chunk=>{if(String(chunk).includes('http://127.0.0.1:5188')){clearTimeout(timer);resolve();}});vite.once('exit',code=>{clearTimeout(timer);reject(Error('Vite exited: '+code));});});
    browser=await chromium.launch({channel,headless:true});page=await browser.newPage();page.setDefaultTimeout(10000);
    const script={account:'account-dropdown',ux:'ux-navigation',dashboard:'dashboard',notifications:'notification',review:'review',student:'studentApplications',decision:'applicationDecision',lifecycle:'jobLifecycle',read:'applicationRead'}[scenario];
    const run=eval('('+await fs.readFile(path.join(frontend,`tests/${script}.playwright.js`),'utf8')+')');
    return await run(page,{base:'http://localhost:5188',api:'http://localhost:8100',fixture:f,password,pdf:pdfBytes('D09 browser')},{inspect});
  }catch(error){if(page)console.error((await page.locator('main').innerText().catch(()=>'' )).slice(-1600));throw error;}
  finally {
    if(browser)await browser.close();if(vite&&vite.exitCode===null){const stopped=once(vite,'exit');vite.kill();await stopped;}if(server)await new Promise(resolve=>server.close(resolve));
    if(fixture){try{
      await fixture.db.query('DELETE FROM notifications WHERE application_id IN (SELECT application_id FROM applications WHERE student_id=ANY($1::bigint[]))',[extra]);
      await fixture.db.query('DELETE FROM application_selected_slots WHERE application_id IN (SELECT application_id FROM applications WHERE student_id=ANY($1::bigint[]))',[extra]);
      await fixture.db.query('DELETE FROM applications WHERE student_id=ANY($1::bigint[])',[extra]);
      await fixture.db.query('DELETE FROM student_profiles WHERE user_id=ANY($1::bigint[])',[extra]);
      await fixture.db.query('DELETE FROM employer_profiles WHERE user_id=ANY($1::bigint[])',[extra]);
      await fixture.db.query('DELETE FROM users WHERE user_id=ANY($1::bigint[])',[extra]);
    }finally{await fixture.close();}}
  }
}
module.exports={runApplicationReadBrowser};
if(require.main===module)runApplicationReadBrowser({channel:process.argv.includes('--chrome')?'chrome':'msedge',scenario:process.argv.includes('--account')?'account':process.argv.includes('--ux')?'ux':process.argv.includes('--dashboard')?'dashboard':process.argv.includes('--notifications')?'notifications':process.argv.includes('--review')?'review':process.argv.includes('--lifecycle')?'lifecycle':process.argv.includes('--student')?'student':process.argv.includes('--decision')?'decision':'read'}).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.stack);process.exitCode=1;});
