'use strict';
const {once}=require('node:events'),{spawn}=require('node:child_process');
const fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
const {openLifecycleFixture}=require('./helpers/lifecycleFixture');
const {SECRET}=require('./helpers/registrationFixture');
const {hashPassword}=require('../src/services/authService');
const {createApp}=require('../src/app');
const {logoStorageService}=require('../src/services/logoStorageService');

async function runBusinessFlowBrowser({scenario='admin'}={}) {
  if(process.env.NODE_ENV!=='test')throw Error('D17 browser runner requires NODE_ENV=test.');
  if(!['admin','categories','profile'].includes(scenario))throw Error('Unknown D17 scenario.');
  let f,server,vite,browser,page;
  try {
    f=await openLifecycleFixture();
    const fixture={base:'http://localhost:5183',api:'http://localhost:8093',password:'D17BrowserPassword!',prefix:'000 D17 '+Date.now()};
    const hash=await hashPassword(fixture.password);
    for(const [key,user] of [['admin',f.admin],['student',f.a],['employer',f.owner]]) {
      await f.db.query("UPDATE users SET password_hash=$1,created_at='2299-01-01T00:00:00Z' WHERE user_id=$2",[hash,user.user_id]);
      fixture[key]={...user,full_name:'D07B fixture',display_name:'D07B fixture',oldToken:f.token(user)};
    }
    if(scenario==='categories')for(let i=0;i<25;i++)await f.db.query('INSERT INTO job_categories(name) VALUES($1)',['ZZ D17 pagination '+i]);
    if(scenario==='admin')await f.db.query(`WITH inserted AS (
      INSERT INTO users(email,password_hash,role,created_at)
      SELECT 'd17-page-'||i||'@example.invalid',$1,'STUDENT','2000-01-01T00:00:00Z' FROM generate_series(1,25) i RETURNING user_id
    ) INSERT INTO student_profiles(user_id,full_name) SELECT user_id,'Sinh viên phân trang fixture' FROM inserted`,[hash]);
    server=createApp({authDb:f.db,locationDb:f.db,jwtSecret:SECRET,cvStorage:f.storage,logoStorage:logoStorageService(f.root),corsOrigin:fixture.base,probe:async()=>{}}).listen(8093,'127.0.0.1');
    await once(server,'listening');
    const frontend=path.resolve(__dirname,'../../frontend');
    vite=spawn(process.execPath,[path.join(frontend,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5183','--strictPort'],{cwd:frontend,env:{...process.env,VITE_API_BASE_URL:fixture.api},windowsHide:true,stdio:'pipe'});
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Vite startup timeout.')),15000);
      vite.stdout.on('data',data=>{if(String(data).includes('http://127.0.0.1:5183')){clearTimeout(timer);resolve();}});
      vite.once('exit',code=>{clearTimeout(timer);reject(Error('Vite exited: '+code));});
    });
    browser=await chromium.launch({channel:'msedge',headless:true});page=await browser.newPage();page.setDefaultTimeout(12000);
    const run=eval('('+await fs.readFile(path.join(frontend,'tests',scenario+'.playwright.js'),'utf8')+')');
    return await run(page,fixture);
  } catch(error) {
    if(page)console.error('D17 '+scenario+' '+page.url()+'\n'+(await page.locator('main').innerText().catch(()=>'')).slice(0,1000));
    throw error;
  } finally {
    if(browser)await browser.close();
    if(vite&&vite.exitCode===null){const stopped=once(vite,'exit');vite.kill();await stopped;}
    if(server)await new Promise(resolve=>server.close(resolve));
    if(f)try {
      // Other accounts created by the profile UI belong only to this disposable DB.
      await f.db.query('DELETE FROM employer_profiles WHERE user_id<>$1',[f.owner.user_id]);
    } finally {await f.close();}
  }
}
module.exports={runBusinessFlowBrowser};
if(require.main===module)runBusinessFlowBrowser({scenario:process.argv[2]||'admin'}).then(result=>console.log(JSON.stringify({...result,passed:result.checks?.length??result.passed,checks:undefined}))).catch(error=>{console.error(error.stack);process.exitCode=1;});
