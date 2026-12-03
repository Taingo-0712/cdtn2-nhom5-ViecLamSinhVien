'use strict';
const {once}=require('node:events'),{spawn}=require('node:child_process'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
const {openApplicationFixture,pdfBytes}=require('./helpers/applicationFixture');
const {applicationService}=require('../src/services/applicationService');
const {createApp}=require('../src/app'),{SECRET}=require('./helpers/registrationFixture');
const {hashPassword}=require('../src/services/authService');
async function runApplicationReadBrowser({inspect,scenario='read'}={}) {
  if(process.env.NODE_ENV!=='test')throw Error('D09 browser runner requires NODE_ENV=test.');
  let fixture,server,vite,browser,page;const extra=[];
  try {
    fixture=await openApplicationFixture();const f=fixture,password='FixtureD09!2026',hash=await hashPassword(password);
    f.other=(await f.db.query("INSERT INTO users(email,password_hash,role) VALUES($1,$2,'EMPLOYER') RETURNING *",['d09-browser-'+Date.now()+'@example.invalid',hash])).rows[0];extra.push(f.other.user_id);
    await f.db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D09 Other employer')",[f.other.user_id]);
    await f.db.query('UPDATE users SET password_hash=$1 WHERE user_id=ANY($2::bigint[])',[hash,[f.a.user_id,f.b.user_id,f.owner.user_id,f.admin.user_id]]);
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
      await f.db.query("UPDATE applications SET status='JOB_EXPIRED' WHERE application_id=$1",[f.studentExpired.application_id]);
      await f.db.query("UPDATE job_posts SET status='EXPIRED' WHERE job_id=$1",[f.ids.monday]);
      f.studentCancelled=(await service.apply(claims(f.a),f.ids.any,await f.slots(f.ids.any))).data;
      await service.decide(claims(f.owner),f.studentCancelled.application_id,{status:'APPROVED'});
      await f.db.query("UPDATE applications SET status='JOB_CANCELLED',status_before_cancel='APPROVED' WHERE application_id=$1",[f.studentCancelled.application_id]);
      await f.db.query("UPDATE job_posts SET status='CANCELLED',cancelled_at=now(),cancel_reason='D11 NTD hủy lịch tuyển dụng' WHERE job_id=$1",[f.ids.any]);
      await service.decide(claims(f.owner),f.mixedApp,{status:'APPROVED',confirm_late_approval:true});
      await f.db.query("UPDATE job_posts SET status='FILLED' WHERE job_id=$1",[f.mixedJob]);
    }
    const app=createApp({authDb:f.db,locationDb:f.db,jwtSecret:SECRET,probe:async()=>{},cvStorage:f.storage,corsOrigin:'http://localhost:5188'});
    server=app.listen(8100,'127.0.0.1');await once(server,'listening');
    const frontend=path.resolve(__dirname,'../../frontend');
    vite=spawn(process.execPath,[path.join(frontend,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5188','--strictPort'],{cwd:frontend,env:{...process.env,VITE_API_BASE_URL:'http://localhost:8100'},stdio:'pipe',windowsHide:true});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Vite did not start.')),15000);vite.stdout.on('data',chunk=>{if(String(chunk).includes('http://127.0.0.1:5188')){clearTimeout(timer);resolve();}});vite.once('exit',code=>{clearTimeout(timer);reject(Error('Vite exited: '+code));});});
    browser=await chromium.launch({channel:'msedge',headless:true});page=await browser.newPage();page.setDefaultTimeout(10000);
    const run=eval('('+await fs.readFile(path.join(frontend,scenario==='student'?'tests/studentApplications.playwright.js':scenario==='decision'?'tests/applicationDecision.playwright.js':'tests/applicationRead.playwright.js'),'utf8')+')');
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
if(require.main===module)runApplicationReadBrowser({scenario:process.argv.includes('--student')?'student':process.argv.includes('--decision')?'decision':'read'}).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.stack);process.exitCode=1;});
