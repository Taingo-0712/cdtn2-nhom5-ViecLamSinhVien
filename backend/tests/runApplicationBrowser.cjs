'use strict';
const {once}=require('node:events'),{spawn}=require('node:child_process'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
const {openApplicationFixture,pdfBytes}=require('./helpers/applicationFixture');
const {createApp}=require('../src/app'),{SECRET}=require('./helpers/registrationFixture');
const {hashPassword}=require('../src/services/authService');
async function runApplicationBrowser({inspect}={}) {
  if(process.env.NODE_ENV!=='test')throw Error('D08 browser runner requires NODE_ENV=test.');
  let fixture,server,vite,browser,page;
  try {
    fixture=await openApplicationFixture();
    const password='FixtureD08!2026';
    await fixture.db.query('UPDATE users SET password_hash=$1 WHERE user_id=ANY($2::bigint[])',[await hashPassword(password),[fixture.a.user_id,fixture.b.user_id,fixture.owner.user_id,fixture.admin.user_id]]);
    const app=createApp({authDb:fixture.db,locationDb:fixture.db,jwtSecret:SECRET,probe:async()=>{},cvStorage:fixture.storage,corsOrigin:'http://localhost:5187'});
    server=app.listen(8099,'127.0.0.1');await once(server,'listening');
    const frontend=path.resolve(__dirname,'../../frontend');
    vite=spawn(process.execPath,[path.join(frontend,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5187','--strictPort'],{cwd:frontend,env:{...process.env,VITE_API_BASE_URL:'http://localhost:8099'},stdio:'pipe',windowsHide:true});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Vite did not start.')),15000);vite.stdout.on('data',chunk=>{if(String(chunk).includes('http://127.0.0.1:5187')){clearTimeout(timer);resolve();}});vite.once('exit',code=>{clearTimeout(timer);reject(Error('Vite exited: '+code));});});
    browser=await chromium.launch({channel:'msedge',headless:true});page=await browser.newPage();page.setDefaultTimeout(10000);
    const run=eval('('+await fs.readFile(path.join(frontend,'tests/application.playwright.js'),'utf8')+')');
    return await run(page,{base:'http://localhost:5187',api:'http://localhost:8099',fixture,password,pdf:pdfBytes()},{inspect});
  } catch(error) {if(page)console.error((await page.locator('main').innerText().catch(()=>'' )).slice(-1600));throw error;}
  finally {if(browser)await browser.close();if(vite&&vite.exitCode===null){const stopped=once(vite,'exit');vite.kill();await stopped;}if(server)await new Promise(resolve=>server.close(resolve));if(fixture)await fixture.close();}
}
module.exports={runApplicationBrowser};
if(require.main===module)runApplicationBrowser().then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.stack);process.exitCode=1;});
