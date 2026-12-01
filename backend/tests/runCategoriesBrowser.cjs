'use strict';
// Disposable credentials and all writes stay in d03_fixture:55437.
if(process.env.NODE_ENV!=='test')throw Error('D15C browser runner requires NODE_ENV=test.');
const {once} = require('node:events');
const {spawn} = require('node:child_process');
const fs = require('node:fs/promises'),path = require('node:path'),os = require('node:os');
const {chromium} = require('playwright');
const {openRegistrationFixture,SECRET} = require('./helpers/registrationFixture');
const {hashPassword} = require('../src/services/authService');
const {createApp} = require('../src/app');
(async()=>{
  let db,server,vite,browser,page;
  try {
    db=await openRegistrationFixture();
    const fixture={base:'http://localhost:5184',api:'http://localhost:8094',password:'D15cBrowserPassword!',prefix:'000 D15C '+Date.now()},hash=await hashPassword(fixture.password);
    for(const role of ['ADMIN','STUDENT','EMPLOYER']) {
      const email=`d15c-browser-${Date.now()}-${role.toLowerCase()}@example.invalid`;
      await db.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3)',[email,hash,role]);
      fixture[role.toLowerCase()]={email,role};
    }
    server=createApp({authDb:db,locationDb:db,jwtSecret:SECRET,corsOrigin:fixture.base,probe:async()=>{}}).listen(8094,'localhost');await once(server,'listening');
    const frontend=path.resolve(__dirname,'../../frontend');
    vite=spawn(process.execPath,[path.join(frontend,'node_modules/vite/bin/vite.js'),'--host','localhost','--port','5184','--strictPort','--mode','test'],{cwd:frontend,env:{...process.env,VITE_API_BASE_URL:fixture.api},windowsHide:true,stdio:['ignore','pipe','pipe']});
    let viteError='';vite.stderr.on('data',data=>{viteError+=data;});
    for(let i=0;i<100;i++) {if(vite.exitCode!==null)throw Error('Vite failed: '+viteError);try{if((await fetch(fixture.base)).ok)break;}catch{}if(i===99)throw Error('Vite startup timeout');await new Promise(resolve=>setTimeout(resolve,100));}
    browser=await chromium.launch({channel:'msedge',headless:true});page=await browser.newPage();page.setDefaultTimeout(12000);
    fixture.desktopScreenshot=path.join(os.tmpdir(),'d15c-categories-desktop.png');fixture.mobileScreenshot=path.join(os.tmpdir(),'d15c-categories-mobile.png');
    const run=eval('('+await fs.readFile(path.join(frontend,'tests/categories.playwright.js'),'utf8')+')');
    console.log(JSON.stringify(await run(page,fixture)));
    console.log('QA images: '+fixture.desktopScreenshot+' | '+fixture.mobileScreenshot);
  } catch(error) {console.error(error.stack);if(page)console.error((await page.locator('main').innerText().catch(()=>'' )).slice(0,1400));process.exitCode=1;}
  finally {if(browser)await browser.close();if(vite && vite.exitCode===null){const stopped=once(vite,'exit');vite.kill();await stopped;}if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.end();}
})();
