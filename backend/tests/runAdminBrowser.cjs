'use strict';
// NODE_ENV=test; NODE_PATH points to bundled Playwright, no new dependency.
if (process.env.NODE_ENV !== 'test') throw Error('D15 browser runner requires NODE_ENV=test.');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {openRegistrationFixture,SECRET}=require('./helpers/registrationFixture');
const {hashPassword}=require('../src/services/authService');
const {signToken}=require('../src/config/jwt');
const {chromium}=require('playwright');
(async()=>{
  let browser,db,page;
  try {
    db=await openRegistrationFixture();
    const password=' D15BrowserPassword! ',hash=await hashPassword(password),fixture={password},prefix='d15-browser-'+Date.now();
    for(const [key,role] of [['admin','ADMIN'],['student','STUDENT'],['employer','EMPLOYER']]) {
      const user=(await db.query("INSERT INTO users(email,password_hash,role,created_at) VALUES($1,$2,$3,'2299-01-01T00:00:00Z') RETURNING *",[prefix+'-'+key+'@example.invalid',hash,role])).rows[0];
      if(role==='STUDENT'){user.full_name='Sinh viên D15 browser';await db.query('INSERT INTO student_profiles(user_id,full_name) VALUES($1,$2)',[user.user_id,user.full_name]);}
      if(role==='EMPLOYER'){user.display_name='Đơn vị D15 browser';await db.query('INSERT INTO employer_profiles(user_id,display_name) VALUES($1,$2)',[user.user_id,user.display_name]);}
      fixture[key]={user_id:user.user_id,email:user.email,role,full_name:user.full_name,display_name:user.display_name,oldToken:signToken(user,SECRET)};
    }
    fixture.desktopScreenshot=path.join(os.tmpdir(),'d15-admin-desktop.png');fixture.mobileScreenshot=path.join(os.tmpdir(),'d15-admin-mobile.png');
    browser=await chromium.launch({channel:'msedge',headless:true});page=await browser.newPage();page.setDefaultTimeout(12000);
    const run=eval('('+fs.readFileSync(path.join(__dirname,'../../frontend/tests/admin.playwright.js'),'utf8')+')');
    console.log(JSON.stringify(await run(page,fixture)));
    console.log('QA images: '+fixture.desktopScreenshot+' | '+fixture.mobileScreenshot);
  } catch(error) {
    console.error(error.stack);
    if(page){console.error('URL: '+page.url());console.error((await page.locator('main').innerText().catch(()=>'' )).slice(0,1600));await page.screenshot({path:path.join(os.tmpdir(),'d15-admin-failure.png')});}
    process.exitCode=1;
  } finally {if(browser)await browser.close();if(db)await db.end();}
})();
