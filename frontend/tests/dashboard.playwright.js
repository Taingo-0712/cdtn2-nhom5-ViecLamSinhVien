async (page,{base,api,fixture:f,password},{inspect}={})=>{
  const checks=[],errors=[],check=(pass,name)=>{if(!pass)throw Error(name);checks.push(name);};
  page.on('pageerror',e=>errors.push(e.message));
  const url=base+'/admin/dashboard',pattern=api+'/api/admin/dashboard';
  const loaded=()=>page.locator('.dashboard-metric').first().waitFor();
  const refresh=async()=>{await page.getByRole('button',{name:'Tải lại số liệu',exact:true}).click();await loaded();};
  const metric=key=>page.locator(`[data-metric="${key}"] .dashboard-value`);
  async function login(user,to='/'+user.role.toLowerCase()) {
    await page.goto(base+'/login?'+new URLSearchParams({return_to:to}));
    await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+to);
  }
  const logout=async()=>{await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await page.locator('.header-auth a[href="/login"], #login-title').first().waitFor();};
  await page.setViewportSize({width:1440,height:1000});await page.goto(url);await page.waitForURL(/\/login\?return_to=/);
  check(new URL(page.url()).searchParams.get('return_to')==='/admin/dashboard','Guest returns to exact dashboard after login');
  let dashboardRequests=0;page.on('request',r=>{if(r.url()===pattern)dashboardRequests++;});
  for(const user of [f.a,f.owner]) {
    await login(user);const before=dashboardRequests;await page.goto(url);await page.waitForURL(base+'/'+user.role.toLowerCase());
    check(await page.locator('.dashboard-metric').count()===0 && dashboardRequests===before,user.role+' cannot see or request dashboard');await logout();
  }
  await login(f.admin,'/admin/dashboard');await loaded();
  const headers={Authorization:'Bearer '+f.token(f.admin)};
  const expected=async()=>(await (await page.request.get(pattern,{headers})).json()).data;
  const fmt=new Intl.NumberFormat('vi-VN'),initial=await expected();
  check(await page.locator('.dashboard-metric').count()===5,'Exactly five cards');
  for(const [key,value] of Object.entries(initial))check(await metric(key).innerText()===fmt.format(value),'Real PostgreSQL count '+key);
  const navigation=page.getByRole('navigation',{name:'Điều hướng chính',exact:true});
  await navigation.getByRole('link',{name:'Quản lý tài khoản',exact:true}).click();await page.waitForURL(base+'/admin/users');
  await navigation.getByRole('link',{name:'Thống kê',exact:true}).click();await loaded();
  check(new URL(page.url()).pathname==='/admin/dashboard','Top navigation opens dashboard');
  check(await page.getByRole('main').getByRole('link').count()===0,'Dashboard has no duplicate navigation links');
  if(inspect)await inspect({label:'D15D desktop',bytes:await page.screenshot({fullPage:true})});
  for(const [name,path] of [['Quản lý tài khoản','/admin/users'],['Kiểm duyệt tin','/admin/jobs'],['Quản lý danh mục','/admin/job-categories']]) {
    await navigation.getByRole('link',{name,exact:true}).click();await page.waitForURL(base+path);check(true,'Top navigation link '+path);await page.goto(url);await loaded();
  }
  // Pause a real HTTP response to inspect loading and cancel it by navigating.
  let release,arrive;const held=new Promise(r=>release=r),ready=new Promise(r=>arrive=r);let first=true;
  await page.route(pattern,async route=>{if(!first)return route.continue();first=false;const response=await route.fetch();arrive();await held;await route.fulfill({response}).catch(()=>{});});
  await page.getByRole('button',{name:'Tải lại số liệu',exact:true}).click();await ready;
  check(await page.getByRole('status').filter({hasText:'Đang tải số liệu'}).isVisible(),'Loading shown for pending real response');
  check(await page.getByRole('button',{name:'Tải lại số liệu',exact:true}).isDisabled(),'Refresh disabled during load');
  check(await page.locator('.dashboard-metric').count()===0,'Loading does not display stale or fabricated zero counts');
  await navigation.getByRole('link',{name:'Quản lý tài khoản',exact:true}).click();await page.waitForURL(base+'/admin/users');
  await navigation.getByRole('link',{name:'Thống kê',exact:true}).click();await loaded();release();await page.unroute(pattern);
  check(await page.locator('.dashboard-metric').count()===5,'Navigation abort leaves new dashboard response intact');
  await page.route(pattern,route=>route.abort('failed'));await page.getByRole('button',{name:'Tải lại số liệu',exact:true}).click();await page.getByRole('alert').waitFor();
  check(await page.locator('.dashboard-metric').count()===0,'Network failure does not show false zero or stale counts');
  await page.unroute(pattern);await page.getByRole('button',{name:'Thử lại',exact:true}).click();await loaded();check(true,'Network retry recovers');
  const moderate=await page.request.patch(api+'/api/admin/jobs/'+f.ids.pending+'/moderation',{headers,data:{moderation_status:'APPROVED'}});
  check(moderate.status()===200,'Moderation real API succeeds');await refresh();
  check(await metric('pending_jobs').innerText()===fmt.format(initial.pending_jobs-1),'Refresh updates pending count after approval');
  check(await metric('recruiting_jobs').innerText()===fmt.format(initial.recruiting_jobs+1),'Refresh updates recruiting count after approval');
  const lock=await page.request.patch(api+'/api/admin/users/'+f.owner.user_id+'/status',{headers,data:{account_status:'LOCKED',lock_reason:'Dashboard browser fixture'}});
  check(lock.status()===200,'Lock employer real API succeeds');await refresh();
  check(await metric('total_employers').innerText()===fmt.format(initial.total_employers),'Locked employer remains in total');
  check(await metric('recruiting_jobs').innerText()==='0','Locked owner jobs removed from recruiting count');
  const unlock=await page.request.patch(api+'/api/admin/users/'+f.owner.user_id+'/status',{headers,data:{account_status:'ACTIVE'}});
  check(unlock.status()===200,'Unlock employer real API succeeds');await refresh();
  check(await metric('recruiting_jobs').innerText()===fmt.format(initial.recruiting_jobs+1),'Unlock restores eligible jobs');
  await page.setViewportSize({width:360,height:900});
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow at 360px');
  const cards=await page.locator('.dashboard-metric').first().boundingBox();check(cards.width<=360,'Cards fit mobile');
  if(inspect)await inspect({label:'D15D mobile',bytes:await page.screenshot({fullPage:true})});
  // Empty business data is committed only in the disposable fixture DB.
  await f.db.query('DELETE FROM notifications');await f.db.query('DELETE FROM application_selected_slots');await f.db.query('DELETE FROM applications');
  await f.db.query('DELETE FROM job_time_slots');await f.db.query('DELETE FROM job_posts');
  await f.db.query('DELETE FROM student_availability_slots');await f.db.query('DELETE FROM student_profiles');await f.db.query('DELETE FROM employer_profiles');await f.db.query("DELETE FROM users WHERE role<>'ADMIN'");
  await refresh();check((await page.locator('.dashboard-value').allTextContents()).every(t=>t==='0'),'Empty DB displays five real zeroes');
  await f.db.query('UPDATE users SET token_version=token_version+1 WHERE user_id=$1',[f.admin.user_id]);
  await page.getByRole('button',{name:'Tải lại số liệu',exact:true}).click();await page.waitForURL(/\/login/);
  check(await page.locator('.dashboard-metric').count()===0,'Invalidated admin session cannot retain counts');
  check(errors.length===0,'No browser pageerror');return {passed:checks.length,checks};
}
