'use strict';
// All browser credentials, jobs and writes belong to d03_fixture:55437.
const {once} = require('node:events');
const {spawn} = require('node:child_process');
const fs = require('node:fs/promises'),path = require('node:path');
const {chromium} = require('playwright');
const {openRegistrationFixture,SECRET} = require('./helpers/registrationFixture');
const {hashPassword} = require('../src/services/authService');
const {createApp} = require('../src/app');
async function runEmployerJobsBrowser({inspect,scenario='employer-jobs',demoAutoApprove=false}={}) {
  if(process.env.NODE_ENV!=='test')throw Error('D05 browser runner requires NODE_ENV=test.');
  let db,server,vite,browser,page;
  try {
    db=await openRegistrationFixture();
    const fixture={base:'http://localhost:5185',api:'http://localhost:8095',password:'D05BrowserPassword!',prefix:'D05 browser '+Date.now()},hash=await hashPassword(fixture.password);
    for(const role of ['EMPLOYER','STUDENT','ADMIN']) {
      const email=`d05-browser-${Date.now()}-${role.toLowerCase()}@example.invalid`;
      const u=(await db.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) RETURNING user_id',[email,hash,role])).rows[0];
      if(role==='EMPLOYER')await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'NTD Browser D05')",[u.user_id]);
      fixture[role.toLowerCase()]={email,role,user_id:u.user_id};
    }
    const active=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING *',[fixture.prefix+' active'])).rows[0];
    const inactive=(await db.query('INSERT INTO job_categories(name,is_active) VALUES($1,false) RETURNING *',[fixture.prefix+' inactive'])).rows[0];
    fixture.activeCategory=active;fixture.inactiveCategory=inactive;
    for(let i=1;i<=23;i++) {
      const status=['RECRUITING','FILLED','EXPIRED','CANCELLED','COMPLETED'][(i-1)%5],moderation=['PENDING','APPROVED','REJECTED'][(i-1)%3];
      await db.query(`INSERT INTO job_posts(employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail,status,completed_at,cancelled_at,moderation_status,moderation_reason,moderated_at,moderated_by)
        VALUES($1,$2,$3,'Fixture description','Ca mô tả legacy',25000.10,30000.20,'HOUR','Legacy city','Fixture address',$4,$5,$6,$7,$8,$9,$10)`,
        [fixture.employer.user_id,inactive.category_id,fixture.prefix+' tin '+i,status,status==='COMPLETED'?new Date(Date.now()+1000):null,status==='CANCELLED'?new Date(Date.now()+1000):null,moderation,moderation==='REJECTED'?'Lý do từ chối fixture D05':null,moderation==='PENDING'?null:new Date(),moderation==='PENDING'?null:fixture.admin.user_id]);
    }
    fixture.location=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active ORDER BY ward_code LIMIT 1')).rows[0];
    fixture.demoAutoApprove=demoAutoApprove;
    server=createApp({authDb:db,locationDb:db,jwtSecret:SECRET,corsOrigin:fixture.base,probe:async()=>{},demoAutoApproveAdminId:demoAutoApprove?fixture.admin.user_id:null}).listen(8095,'localhost');await once(server,'listening');
    const frontend=path.resolve(__dirname,'../../frontend');
    vite=spawn(process.execPath,[path.join(frontend,'node_modules/vite/bin/vite.js'),'--host','localhost','--port','5185','--strictPort','--mode','test'],{cwd:frontend,env:{...process.env,VITE_API_BASE_URL:fixture.api},windowsHide:true,stdio:['ignore','pipe','pipe']});
    let viteError='';vite.stderr.on('data',data=>{viteError+=data;});
    for(let i=0;i<100;i++) {if(vite.exitCode!==null)throw Error('Vite failed: '+viteError);try{if((await fetch(fixture.base)).ok)break;}catch{}if(i===99)throw Error('Vite startup timeout');await new Promise(resolve=>setTimeout(resolve,100));}
    browser=await chromium.launch({channel:'msedge',headless:true});page=await browser.newPage();page.setDefaultTimeout(12000);
    const script=scenario==='edit'?'job-edit.playwright.js':scenario==='moderation'?'job-moderation.playwright.js':scenario==='schedule'?'schedule.playwright.js':'employer-jobs.playwright.js';
    const run=eval('('+await fs.readFile(path.join(frontend,'tests',script),'utf8')+')');
    return await run(page,fixture,{inspect,db});
  } catch(error) {if(page)console.error((await page.locator('main').innerText().catch(()=>'' )).slice(0,1000));throw error;}
  finally {if(browser)await browser.close();if(vite && vite.exitCode===null){const stopped=once(vite,'exit');vite.kill();await stopped;}if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.end();}
}
module.exports = {runEmployerJobsBrowser};
if(require.main===module)runEmployerJobsBrowser().then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.stack);process.exitCode=1;});
