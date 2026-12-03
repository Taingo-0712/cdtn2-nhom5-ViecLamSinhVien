'use strict';
const {once}=require('node:events'),{spawn}=require('node:child_process'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright');
const {openJobSearchFixture}=require('./helpers/jobSearchFixture');
async function runJobSearchBrowser({inspect}={}) {
  if(process.env.NODE_ENV!=='test')throw Error('D07 browser runner requires NODE_ENV=test.');
  let fixture,server,vite,browser,page;
  try {
    fixture=await openJobSearchFixture();
    server=fixture.app.listen(8097,'127.0.0.1');await once(server,'listening');
    const frontend=path.resolve(__dirname,'../../frontend');
    vite=spawn(process.execPath,[path.join(frontend,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5185','--strictPort'],{cwd:frontend,env:{...process.env,VITE_API_BASE_URL:'http://localhost:8097'},stdio:'pipe',windowsHide:true});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Vite did not start.')),15000);vite.stdout.on('data',chunk=>{if(String(chunk).includes('http://127.0.0.1:5185')){clearTimeout(timer);resolve();}});vite.once('exit',code=>{clearTimeout(timer);reject(Error('Vite exited: '+code));});});
    browser=await chromium.launch({channel:'msedge',headless:true});page=await browser.newPage();page.setDefaultTimeout(10000);
    const run=eval('('+await fs.readFile(path.join(frontend,'tests/job-search.playwright.js'),'utf8')+')');
    return await run(page,{base:'http://localhost:5185',api:'http://localhost:8097'},{inspect,db:fixture.db});
  } catch(error) {if(page)console.error((await page.locator('main').innerText().catch(()=>'' )).slice(-1600));throw error;}
  finally {if(browser)await browser.close();if(vite&&vite.exitCode===null){const stopped=once(vite,'exit');vite.kill();await stopped;}if(server)await new Promise(resolve=>server.close(resolve));if(fixture)await fixture.close();}
}
module.exports={runJobSearchBrowser};
if(require.main===module)runJobSearchBrowser().then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.stack);process.exitCode=1;});
