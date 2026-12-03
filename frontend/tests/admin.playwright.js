// Run with serveRegistrationPreview.cjs + Vite test port 5183.
// fixture contains disposable Admin/SV/NTD credentials created by the test runner.
async (page,fixture) => {
  const base='http://localhost:5183',api='http://localhost:8093',checks=[],errors=[];
  const check=(name,pass)=>{if(!pass)throw Error(name+' at '+page.url());checks.push(name);};
  page.on('pageerror',error=>errors.push(error.message));
  async function login(user,returnTo) {
    returnTo=returnTo || '/'+user.role.toLowerCase();
    await page.goto(base+'/login?'+new URLSearchParams({return_to:returnTo}));
    await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(fixture.password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();
    await page.waitForURL(base+(returnTo || '/'+user.role.toLowerCase()));
  }
  const logout=async()=>{await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();};
  const session=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('student-jobs-v4-session')));
  const headers=token=>({Authorization:'Bearer '+token});
  const card=user=>page.locator('.admin-user-card').filter({hasText:user.email});
  async function loaded(){await page.locator('.admin-total').waitFor();}
  async function filter(role,status='') {
    await page.getByLabel('Vai trò',{exact:true}).selectOption(role);await loaded();
    await page.getByLabel('Trạng thái',{exact:true}).selectOption(status);await loaded();
  }
  async function submitDialog(name) {
    const response=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/status'));
    await page.getByRole('button',{name,exact:true}).click();return response;
  }
  await page.setViewportSize({width:1440,height:1000});await page.goto(base+'/admin/users');await page.waitForURL(/\/login\?/);
  check('Guest redirected with Admin return-to',new URL(page.url()).searchParams.get('return_to')==='/admin/users');
  await login(fixture.student);await page.goto(base+'/admin/users');await page.waitForURL(base+'/student');check('Student route denied',true);await logout();
  await login(fixture.employer);await page.goto(base+'/admin/users');await page.waitForURL(base+'/employer');check('Employer route denied',true);await logout();
  await login(fixture.admin,'/admin/users');await loaded();const adminSession=await session();
  check('Admin login returns to account list',new URL(page.url()).pathname==='/admin/users');
  check('List shows profile names, email, role, date and account status',(await page.locator('main').innerText()).includes(fixture.student.full_name)&&(await page.locator('main').innerText()).includes(fixture.employer.display_name)&&(await card(fixture.student).innerText()).includes('Hoạt động')&&(await card(fixture.student).innerText()).includes('Đăng ký'));
  check('List excludes Admin',!await page.locator('main').getByText(fixture.admin.email,{exact:true}).count());
  if(fixture.desktopScreenshot)await page.screenshot({path:fixture.desktopScreenshot,fullPage:true});
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();await loaded();check('Pagination moves to page 2',(await page.getByRole('navigation',{name:'Phân trang tài khoản'}).innerText()).includes('Trang 2 /'));
  await filter('STUDENT');check('Role filter resets page and excludes employer',(await page.getByRole('navigation',{name:'Phân trang tài khoản'}).innerText()).includes('Trang 1 /')&&await card(fixture.student).count()===1&&await card(fixture.employer).count()===0);
  for(const user of [fixture.student,fixture.employer]) {
    await filter(user.role);await card(user).getByRole('button').click();await page.getByRole('dialog').waitFor();await page.getByRole('button',{name:'Hủy',exact:true}).click();await loaded();check('Cancel keeps ACTIVE '+user.role,(await card(user).innerText()).includes('Hoạt động'));
    await card(user).getByRole('button').click();await page.getByLabel('Lý do khóa').fill('   ');await page.getByRole('button',{name:'Xác nhận khóa',exact:true}).click();await page.getByRole('alert').waitFor();check('Whitespace reason rejected '+user.role,(await page.getByRole('alert').innerText()).includes('1.000'));
    await page.getByLabel('Lý do khóa').fill('  Kiểm thử khóa D15  ');const locked=await submitDialog('Xác nhận khóa');check('Real lock API 200 '+user.role,locked.status()===200);const lockedData=(await locked.json()).data;check('Lock metadata returned '+user.role,lockedData.lock_reason==='Kiểm thử khóa D15'&&lockedData.locked_by===fixture.admin.user_id&&!JSON.stringify(lockedData).includes('token_version'));
    await page.getByRole('dialog').waitFor({state:'hidden'});await loaded();check('Row updates after success '+user.role,(await card(user).innerText()).includes('Đã khóa'));
    await filter(user.role,'LOCKED');check('Role and status filter combined '+user.role,await card(user).count()===1&&!(await page.locator('.admin-user-status').allTextContents()).some(text=>text==='Hoạt động'));
    const blockedLogin=await page.request.post(api+'/api/auth/login',{data:{email:user.email,password:fixture.password}});check('Locked login rejected '+user.role,blockedLogin.status()===403&&(await blockedLogin.json()).error.code==='ACCOUNT_LOCKED');
    const blockedProfile=await page.request.get(api+`/api/${user.role.toLowerCase()}/profile`,{headers:headers(user.oldToken)});check('Old JWT profile blocked while LOCKED '+user.role,blockedProfile.status()===403);
    await card(user).getByRole('button').click();check('Unlock dialog has no new reason',await page.getByRole('dialog').locator('textarea').count()===0);check('Real unlock API 200 '+user.role,(await submitDialog('Xác nhận mở khóa')).status()===200);await page.getByRole('dialog').waitFor({state:'hidden'});await loaded();check('Unlocked row leaves LOCKED filter '+user.role,await card(user).count()===0);
    const oldProfile=await page.request.get(api+`/api/${user.role.toLowerCase()}/profile`,{headers:headers(user.oldToken)});check('Old JWT remains invalid after unlock '+user.role,oldProfile.status()===401&&(await oldProfile.json()).error.code==='INVALID_TOKEN');
    const fresh=await page.request.post(api+'/api/auth/login',{data:{email:user.email,password:fixture.password}});const freshData=(await fresh.json()).data;check('New login and profile PATCH work '+user.role,fresh.status()===200&&(await page.request.patch(api+`/api/${user.role.toLowerCase()}/profile`,{headers:headers(freshData.access_token),data:{introduction:'D15 browser regression'}})).status()===200);
    await filter(user.role,'ACTIVE');check('Unlocked account appears ACTIVE '+user.role,(await card(user).innerText()).includes('Hoạt động'));
  }
  await filter('STUDENT');await card(fixture.student).getByRole('button').click();await page.getByLabel('Lý do khóa').fill('Conflict browser');
  const statusPath=api+`/api/admin/users/${fixture.student.user_id}/status`;
  check('Concurrent real API lock succeeds',(await page.request.patch(statusPath,{headers:headers(adminSession.access_token),data:{account_status:'LOCKED',lock_reason:'Other request'}})).status()===200);
  check('Stale dialog receives real conflict',(await submitDialog('Xác nhận khóa')).status()===409);check('Conflict keeps dialog with useful error',(await page.getByRole('dialog').getByRole('alert').innerText()).includes('Trạng thái đã được thay đổi'));
  await page.getByRole('button',{name:'Hủy',exact:true}).click();await loaded();await page.request.patch(statusPath,{headers:headers(adminSession.access_token),data:{account_status:'ACTIVE'}});
  await page.route('**/api/admin/users?*',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'DATABASE_UNAVAILABLE',message:'Lỗi tải danh sách fixture.',details:[]}})}));await page.getByRole('button',{name:'Tải lại danh sách',exact:true}).click();await page.getByRole('button',{name:'Thử lại danh sách',exact:true}).waitFor();await page.unroute('**/api/admin/users?*');await page.getByRole('button',{name:'Thử lại danh sách',exact:true}).click();await loaded();check('Mock transport error retry uses real list again',await card(fixture.student).count()===1);
  await page.route('**/api/admin/users?*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:[],meta:{page:1,size:20,total_elements:0,total_pages:0}})}));await page.getByRole('button',{name:'Tải lại danh sách',exact:true}).click();await page.getByText('Không có tài khoản phù hợp.',{exact:true}).waitFor();check('Mock empty list state',true);await page.unroute('**/api/admin/users?*');await page.getByRole('button',{name:'Tải lại danh sách',exact:true}).click();await loaded();
  let release,started;const held=new Promise(resolve=>release=resolve),intercepted=new Promise(resolve=>started=resolve);
  await page.route('**/api/admin/users?*',async route=>{if(new URL(route.request().url()).searchParams.get('role')==='EMPLOYER'){const response=await route.fetch();started();await held;try{await route.fulfill({response});}catch{ /* request aborted after filter change */ }}else await route.continue();});
  await page.getByLabel('Vai trò',{exact:true}).selectOption('EMPLOYER');await intercepted;await page.getByLabel('Vai trò',{exact:true}).selectOption('STUDENT');await loaded();release();await page.unroute('**/api/admin/users?*',{behavior:'wait'});check('Late real employer response cannot replace student filter',await card(fixture.student).count()===1&&await card(fixture.employer).count()===0);
  await page.setViewportSize({width:390,height:844});check('Mobile list has no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await card(fixture.student).getByRole('button').click();check('Mobile confirmation fits viewport',await page.getByRole('dialog').evaluate(el=>el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth));if(fixture.mobileScreenshot)await page.screenshot({path:fixture.mobileScreenshot});await page.keyboard.press('Escape');await loaded();check('Escape closes confirmation',!await page.getByRole('dialog').count());
  await logout();await login(fixture.student,'/student/profile');await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();await page.request.patch(statusPath,{headers:headers(adminSession.access_token),data:{account_status:'LOCKED',lock_reason:'Session eviction'}});await page.reload();await page.waitForURL(/\/login\?/);check('Locked session clears and returns to login',(await session())===null);await page.request.patch(statusPath,{headers:headers(adminSession.access_token),data:{account_status:'ACTIVE'}});
  check('No browser JavaScript errors',errors.length===0);
  return {checks,errors};
}
