async (page,{base,api,fixture:f,password},{inspect}={})=>{
  const checks=[],errors=[],posts=[];
  const check=(pass,name)=>{if(!pass)throw Error(name);checks.push(name);};
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST' && /\/api\/jobs\/\d+\/applications$/.test(new URL(r.url()).pathname))posts.push(r);});
  const detail=id=>base+'/jobs/'+id,apply=id=>detail(id)+'/apply';
  const submitLogin=async(user=f.a,pass=password)=>{
    await page.getByLabel('Email',{exact:true}).fill(user.email);
    await page.getByLabel('Mật khẩu',{exact:true}).fill(pass);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();
  };
  const login=async(user=f.a,to='/'+user.role.toLowerCase())=>{
    await page.goto(base+'/login?'+new URLSearchParams({return_to:to}));await submitLogin(user);
    await page.waitForURL(base+to);
  };
  const logout=async()=>{
    await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
    await page.locator('.header-auth a[href="/login"], #login-title').first().waitFor();
  };
  const dbCount=async()=>Number((await f.db.query('SELECT count(*) n FROM applications')).rows[0].n);
  const before=await dbCount();
  const guestApply=async id=>{
    await page.goto(detail(id));await page.getByRole('link',{name:'Đăng nhập để ứng tuyển →',exact:true}).click();
    await page.waitForURL(/\/login\?return_to=/);
  };
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.site-header a,.site-header button,main input,main select,main button')].filter(e=>e.getClientRects().length).every(e=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth;}));
  const routeLayout=async paths=>{
    for(const width of [360,1440]) {
      await page.setViewportSize({width,height:900});
      for(const path of paths){await page.goto(base+path);await page.waitForLoadState('networkidle');check(await fits(),'Integrated route '+path+' fits '+width);if(inspect && width===360 && ['/login','/admin/users','/employer/jobs','/student/availability'].includes(path))await inspect({label:'D16 '+path+' '+width,bytes:await page.screenshot({fullPage:true})});}
    }
  };
  await page.setViewportSize({width:1440,height:1000});
  await routeLayout(['/login','/register']);
  await guestApply(f.ids.day);
  check(new URL(page.url()).searchParams.get('return_to')==='/jobs/'+f.ids.day,'Guest apply preserves exact job intent');
  await submitLogin(f.a,'IncorrectD16!');await page.getByRole('alert').filter({hasText:'Email hoặc mật khẩu không đúng.'}).waitFor();
  check(new URL(page.url()).searchParams.get('return_to')==='/jobs/'+f.ids.day && await page.getByLabel('Email',{exact:true}).inputValue()===f.a.email,'Wrong password retains intent and email');
  const reloaded=page.waitForResponse(r=>r.url()===api+'/api/jobs/'+f.ids.day && !!r.request().headers().authorization);
  await submitLogin();await page.waitForURL(detail(f.ids.day));check((await reloaded).status()===200,'Login returns to exact job and re-fetches with Bearer');
  check(posts.length===0 && await dbCount()===before && await page.locator('input[type=file]').count()===0,'Returning never submits an application or restores a CV');
  await page.getByRole('link',{name:'Chọn ca và ứng tuyển →',exact:true}).click();
  await page.getByRole('group',{name:'1. Chọn ca đăng ký',exact:true}).waitFor();
  check(await page.evaluate(()=>document.activeElement.id)==='main-content','Page navigation moves keyboard focus into main');
  const slots=page.locator('.application-slots input');await slots.first().focus();await page.keyboard.press('Space');
  await page.getByLabel('Tôi xác nhận',{exact:false}).focus();await page.keyboard.press('Space');
  await page.getByRole('button',{name:'Gửi đơn ứng tuyển',exact:true}).focus();await page.keyboard.press('Enter');
  await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).waitFor();
  check(posts.length===1 && await dbCount()===before+1,'Keyboard explicit submit creates exactly one real application');
  await logout();

  // Register through the guest intent, then log in. No response bodies are mocked.
  await guestApply(f.ids.monday);await page.getByRole('link',{name:'Đăng ký',exact:true}).click();
  const registerEmail='d16-'+Date.now()+'@example.invalid';
  await page.getByLabel('Email',{exact:true}).fill(registerEmail);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByLabel('Họ và tên',{exact:true}).fill('Sinh viên D16');
  const invalidRegistration=await page.locator('form').evaluate(form=>[...form.elements].filter(e=>e.willValidate && !e.validity.valid).map(e=>({name:e.name,type:e.type,length:e.value.length,message:e.validationMessage})));
  check(!invalidRegistration.length,'Register native validity '+JSON.stringify(invalidRegistration));
  const registered=page.waitForResponse(api+'/api/auth/register');
  await page.getByRole('button',{name:'Tạo tài khoản →',exact:true}).click();const registration=await registered;
  const registeredUser=(await f.db.query('SELECT * FROM users WHERE email=$1',[registerEmail])).rows[0];
  if(registeredUser)f.browserUsers.push(registeredUser.user_id);
  await page.waitForURL(/\/login\?return_to=/);await page.getByRole('status').filter({hasText:'Đăng ký thành công'}).waitFor();
  check(registration.status()===201 && new URL(page.url()).searchParams.get('return_to')==='/jobs/'+f.ids.monday,'Registration retains guest job intent');
  await submitLogin(registeredUser);await page.waitForURL(detail(f.ids.monday));await page.getByRole('link',{name:'Chọn ca và ứng tuyển →',exact:true}).waitFor();
  check(posts.length===1 && await dbCount()===before+1,'Register and login return without submitting');
  await page.goto(base+'/register?'+new URLSearchParams({return_to:'/jobs/'+f.ids.monday}));await page.waitForURL(detail(f.ids.monday));
  check(true,'Already signed-in student registration link preserves destination');await logout();
  await page.goto(base+'/register');
  check(await page.getByLabel('Bạn tham gia với vai trò',{exact:true}).inputValue()==='STUDENT','Ordinary registration still defaults to student');
  await page.goto(base+'/');await page.getByRole('link',{name:'Đăng tuyển ngay',exact:true}).click();
  await page.getByRole('link',{name:'Đăng ký',exact:true}).click();
  await page.waitForURL(u=>u.pathname==='/register' && u.searchParams.get('return_to')==='/employer/jobs/new');
  const roleSelect=page.getByLabel('Bạn tham gia với vai trò',{exact:true});
  await page.getByLabel('Tên đơn vị',{exact:true}).waitFor();
  check(await roleSelect.inputValue()==='EMPLOYER','Posting action through login defaults registration to employer');
  await roleSelect.selectOption('STUDENT');await page.getByLabel('Họ và tên',{exact:true}).waitFor();
  check(await page.getByRole('link',{name:'Đăng nhập',exact:true}).getAttribute('href')==='/login','Manual student choice clears incompatible employer return-to');
  await roleSelect.selectOption('EMPLOYER');
  const employerEmail='d16-employer-'+Date.now()+'@example.invalid';
  await page.getByLabel('Email',{exact:true}).fill(employerEmail);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
  await page.getByLabel('Tên đơn vị',{exact:true}).fill('Đơn vị thử luồng đăng tuyển');await page.getByLabel('Người liên hệ',{exact:true}).fill('Người thử đăng ký');await page.getByLabel('Số điện thoại',{exact:true}).fill('0900000000');
  await page.locator('#register-industry option[value="'+f.category.category_id+'"]').waitFor({state:'attached'});
  await page.getByLabel('Lĩnh vực hoạt động',{exact:true}).selectOption(f.category.category_id);
  await page.getByLabel('Tỉnh/thành phố',{exact:true}).selectOption(f.location.province_code);
  const wardSelect=page.getByLabel('Phường/xã/đặc khu',{exact:true});await wardSelect.locator('option[value="'+f.location.ward_code+'"]').waitFor({state:'attached'});await wardSelect.selectOption(f.location.ward_code);
  await page.getByLabel('Địa chỉ cụ thể',{exact:true}).fill('Địa chỉ fixture không phải dữ liệu thật');
  const employerRegistered=page.waitForResponse(api+'/api/auth/register');await page.getByRole('button',{name:'Tạo tài khoản →',exact:true}).click();const employerResponse=await employerRegistered;
  const newEmployer=(await f.db.query('SELECT * FROM users WHERE email=$1',[employerEmail])).rows[0];if(newEmployer)f.browserUsers.push(newEmployer.user_id);
  await page.waitForURL(u=>u.pathname==='/login' && u.searchParams.get('return_to')==='/employer/jobs/new');
  check(employerResponse.status()===201 && employerResponse.request().postDataJSON().role==='EMPLOYER','Employer registration retains posting intent after real API success');
  await submitLogin(newEmployer);await page.waitForURL(base+'/employer/jobs/new');await page.getByRole('heading',{name:'Tạo tin tuyển dụng',exact:true}).waitFor();
  check(Number((await f.db.query('SELECT count(*) n FROM job_posts WHERE employer_id=$1',[newEmployer.user_id])).rows[0].n)===0,'New employer login reaches posting form without automatically creating a job');await logout();
  for(const user of [f.owner,f.admin]) {
    await page.goto(base+'/login?'+new URLSearchParams({return_to:'/jobs/'+f.ids.day}));await submitLogin(user);await page.waitForURL(base+(user.role==='ADMIN'?'/admin/dashboard':'/employer/jobs'));
    check(await page.locator('.application-slots,input[type=file]').count()===0,user.role+' intent resolves to correct role home');
    await page.goto(apply(f.ids.night));await page.waitForURL(base+'/'+user.role.toLowerCase());check(true,user.role+' direct apply cannot open form');
    await page.setViewportSize({width:360,height:900});check(await fits(),user.role+' mobile header and account fit 360px');
    if(user.role==='ADMIN') {await page.getByRole('link',{name:'Dashboard Admin →',exact:true}).click();await page.locator('.dashboard-metric').first().waitFor();check(await fits(),'Admin Dashboard remains usable at 360px');}
    await routeLayout(user.role==='ADMIN'?['/admin/users','/admin/jobs','/admin/job-categories']:['/employer/profile','/employer/jobs','/employer/jobs/new','/employer/jobs/'+f.ids.night+'/edit','/employer/jobs/'+f.ids.all+'/applications','/employer/applications/'+f.noCv.application_id]);
    await logout();await page.setViewportSize({width:1440,height:1000});
  }
  for(const target of ['https://evil.invalid/path','//evil.invalid','/%2f%2fevil.invalid','/jobs/../student','/jobs/01','/login']) {
    await page.goto(base+'/login?'+new URLSearchParams({return_to:target}));await submitLogin();await page.waitForURL(base+'/');
    check(new URL(page.url()).origin===base,'Reject unsafe target '+target);await logout();
  }
  await page.goto(base+'/login?return_to=/student/profile&return_to=/student/availability');await submitLogin();await page.waitForURL(base+'/');check(true,'Duplicate return_to falls back safely');await logout();
  await page.goto(base+'/login');await submitLogin();await page.waitForURL(base+'/');check(true,'Direct login goes home');await logout();

  // A genuine employer edit puts the job back into PENDING while guest is at login.
  const changed=await f.job('D16 thay đổi trong lúc đăng nhập');await guestApply(changed);
  const edit=await page.request.patch(api+'/api/jobs/'+changed,{headers:{Authorization:'Bearer '+f.token(f.owner)},data:{title:'D16 tin đã sửa, chờ duyệt'}});
  check(edit.status()===200,'Employer edit really returns job to moderation');
  await submitLogin();await page.waitForURL(detail(changed));await page.getByRole('heading',{name:'Không tìm thấy tin tuyển dụng',exact:true}).waitFor();
  check(await page.locator('input[type=file]').count()===0,'PENDING after login cannot open application');await page.goto(apply(changed));await page.getByRole('alert').waitFor();
  check(await page.locator('form').count()===0,'Direct apply re-fetch rejects newly hidden job');await logout();

  const cancelled=await f.job('D16 hủy khi đăng nhập');await guestApply(cancelled);
  const cancel=await page.request.patch(api+'/api/jobs/'+cancelled+'/status',{headers:{Authorization:'Bearer '+f.token(f.owner)},data:{status:'CANCELLED'}});
  check(cancel.status()===200,'Employer cancels real job during login');await submitLogin();await page.waitForURL(detail(cancelled));await page.getByText('Đã hủy',{exact:true}).first().waitFor();
  check(await page.getByRole('link',{name:'Chọn ca và ứng tuyển →',exact:true}).count()===0,'Cancelled job has no apply action after login');await page.goto(apply(cancelled));await page.getByText('Tin hiện không còn nhận đơn ứng tuyển.',{exact:true}).waitFor();
  check(await page.locator('form').count()===0,'Cancelled direct apply is blocked');await logout();
  const schedule=await f.job('D16 lịch đã đổi');await guestApply(schedule);
  const scheduleEdit=await page.request.patch(api+'/api/jobs/'+schedule,{headers:{Authorization:'Bearer '+f.token(f.owner)},data:{time_slots:[{day_of_week:2,start_time:'13:00',end_time:'15:00'}]}});
  check(scheduleEdit.status()===200,'Schedule edit accepted on real API');
  const approve=await page.request.patch(api+'/api/admin/jobs/'+schedule+'/moderation',{headers:{Authorization:'Bearer '+f.token(f.admin)},data:{moderation_status:'APPROVED'}});
  check(approve.status()===200,'Admin approves edited schedule');
  await submitLogin();await page.waitForURL(detail(schedule));await page.getByRole('link',{name:'Chọn ca và ứng tuyển →',exact:true}).click();await page.locator('.application-slots').waitFor();
  check((await page.locator('.application-slots').innerText()).includes('13:00') && await slots.count()===1 && !await slots.first().isChecked(),'Return fetches new slots with no old selection');
  const lock=await page.request.patch(api+'/api/admin/users/'+f.a.user_id+'/status',{headers:{Authorization:'Bearer '+f.token(f.admin)},data:{account_status:'LOCKED',lock_reason:'D16 fixture'}});
  check(lock.status()===200,'Admin locks active student via actual API');
  await slots.first().check();await page.getByLabel('Tôi xác nhận',{exact:false}).check();await page.getByRole('button',{name:'Gửi đơn ứng tuyển',exact:true}).click();await page.waitForURL(/\/login\?return_to=/);
  check(await dbCount()===before+1,'Locked session is cleared on real 403 without saving application');
  const unlock=await page.request.patch(api+'/api/admin/users/'+f.a.user_id+'/status',{headers:{Authorization:'Bearer '+f.token(f.admin)},data:{account_status:'ACTIVE'}});check(unlock.status()===200,'Admin unlocks student');
  await submitLogin();await page.waitForURL(apply(schedule));await slots.first().waitFor();check(!await slots.first().isChecked() && await page.locator('#cv').inputValue()==='','Re-login into protected apply fetches without auto selection or CV');
  // A protected review route also survives a new login with its role intact.
  await logout();await login(f.a,'/student/applications/'+f.noCv.application_id+'/reviews');await page.getByRole('heading',{name:'Đánh giá nhà tuyển dụng',exact:true}).waitFor();check(true,'Review return-to keeps exact application route');
  await routeLayout(['/student/profile','/student/availability','/student/recommendations','/student/applications','/student/applications/'+f.noCv.application_id,'/student/notifications','/student/applications/'+f.noCv.application_id+'/reviews']);

  for(const width of [360,768,1440]) {
    await page.setViewportSize({width,height:900});
    for(const path of ['/', '/jobs/'+f.ids.monday, '/jobs/'+f.ids.monday+'/apply','/student']) {
      await page.goto(base+path);
      if(path==='/')await page.locator('.results[aria-busy=false]').waitFor();
      if(path.endsWith('/apply'))await page.locator('.application-slots').waitFor();
      if(path==='/jobs/'+f.ids.monday)await page.getByRole('link',{name:'Chọn ca và ứng tuyển →',exact:true}).waitFor();
      check(await fits(),'STUDENT '+path+' fits '+width);
      if(inspect && path.endsWith('/apply') && [360,1440].includes(width))await inspect({label:'D16 apply '+width,bytes:await page.screenshot({fullPage:true})});
    }
  }
  await page.goto(base+'/?keyword=missing&category_id='+f.category.category_id+'&page=2&size=1');await page.locator('.results[aria-busy=false]').waitFor();
  const cleared=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/jobs' && !new URL(r.url()).searchParams.has('keyword'));
  await page.getByRole('button',{name:'Xóa từ khóa',exact:true}).click();await cleared;await page.locator('.results[aria-busy=false]').waitFor();
  const query=new URL(page.url()).searchParams;
  check(query.get('category_id')===f.category.category_id && query.get('page')==='1' && query.get('size')==='1' && !query.has('keyword'),'Clear keyword retains other filters and resets page');
  await page.getByLabel('Tìm công việc',{exact:true}).focus();await page.keyboard.type('abc');
  check(await page.getByLabel('Tìm công việc',{exact:true}).inputValue()==='abc' && await page.evaluate(()=>document.activeElement.id)==='job-keyword','Query navigation preserves typing and keyboard focus');
  await page.waitForURL(u=>u.searchParams.get('keyword')==='abc');
  await page.locator('.filter-schedule > summary').click();
  await page.getByRole('group',{name:'Loại lịch',exact:true}).getByRole('radio',{name:'Hằng tuần',exact:true}).check();await page.getByRole('button',{name:'Áp dụng bộ lọc',exact:true}).click();await page.waitForURL(u=>u.searchParams.get('schedule_type')==='WEEKLY');await page.waitForLoadState('networkidle');
  await page.getByLabel('Tìm công việc',{exact:true}).fill('different');await page.waitForURL(u=>u.searchParams.get('keyword')==='different');await page.waitForLoadState('networkidle');
  await page.goBack();await page.waitForURL(u=>u.searchParams.get('keyword')==='abc');
  await page.waitForFunction(()=>document.getElementById('job-keyword')?.value==='abc' && document.querySelector('[name=schedule_type]:checked')?.value==='').catch(async()=>{throw Error('History Back state '+JSON.stringify(await page.evaluate(()=>({url:location.href,keyword:document.getElementById('job-keyword')?.value,schedule:document.querySelector('[name=schedule_type]:checked')?.value}))));});
  check(await page.getByLabel('Tìm công việc',{exact:true}).inputValue()==='abc' && await page.locator('[name=schedule_type]:checked').inputValue()==='','History Back restores keyword and filter controls');
  await page.goForward();await page.waitForURL(u=>u.searchParams.get('keyword')==='different');
  await page.waitForFunction(()=>document.getElementById('job-keyword')?.value==='different');
  check(await page.getByLabel('Tìm công việc',{exact:true}).inputValue()==='different','History Forward restores keyword');
  await page.getByRole('button',{name:'Bộ lọc',exact:true}).click();
  await page.getByRole('button',{name:'Bỏ toàn bộ bộ lọc',exact:true}).first().click();await page.locator('.results[aria-busy=false]').waitFor();
  check(new URL(page.url()).search==='' && await page.getByLabel('Tìm công việc',{exact:true}).inputValue()==='','Reset removes every filter');
  await page.goto(base+'/jobs?keyword=D07B&status=RECRUITING&page=1&bad=x');await page.waitForURL(u=>u.pathname==='/');await page.locator('.results[aria-busy=false]').waitFor();
  check(new URL(page.url()).searchParams.get('keyword')==='D07B' && !new URL(page.url()).searchParams.has('bad'),'Legacy /jobs preserves valid queries only');
  check(await page.getByRole('navigation',{name:'Điều hướng chính',exact:true}).getByRole('link',{name:/Khám phá cơ hội/}).count()===0,'Explore link removed from top navigation');
  const exploreQuery=new URL(page.url()).search;
  await page.locator('.home-hero').getByRole('link',{name:'Khám phá cơ hội',exact:true}).click();await page.waitForURL(u=>u.pathname==='/' && u.hash==='#co-hoi');
  await page.waitForFunction(()=>{const r=document.getElementById('co-hoi').getBoundingClientRect();return scrollY>0 && r.top<innerHeight && r.bottom>0;});
  check(new URL(page.url()).search===exploreQuery,'Homepage explore button scrolls to opportunities and retains filters');
  await page.goto(base+'/unknown-d16');await page.getByRole('heading',{name:'Trang không tồn tại',exact:true}).waitFor();await page.getByRole('link',{name:'Về trang chủ',exact:true}).click();await page.waitForURL(base+'/');check(true,'Unknown route offers working home action');
  await logout();

  // Hold a real response, leave login, then release: no stale authentication/navigation.
  let release,arrive;const held=new Promise(r=>release=r),started=new Promise(r=>arrive=r);
  await page.route(api+'/api/auth/login',async route=>{const response=await route.fetch();arrive();await held;await route.fulfill({response}).catch(()=>{});});
  await page.goto(base+'/login');await submitLogin();await started;
  check(await page.getByRole('button',{name:'Đang đăng nhập…',exact:true}).isDisabled(),'Login disables repeat submit while real response waits');
  await page.getByRole('link',{name:'Đăng ký',exact:true}).click();await page.waitForURL(base+'/register');release();await page.unrouteAll({behavior:'wait'});await page.waitForLoadState('networkidle');
  check(new URL(page.url()).pathname==='/register' && await page.getByRole('heading',{name:'Đăng ký tài khoản',exact:true}).isVisible() && await page.evaluate(()=>sessionStorage.getItem('student-jobs-v4-session'))===null,'Late login after leaving cannot authenticate or redirect');
  let releaseRegister,registerArrive;
  const registerHeld=new Promise(r=>releaseRegister=r),registerStarted=new Promise(r=>registerArrive=r);
  await page.route(api+'/api/auth/register',async route=>{const response=await route.fetch();registerArrive();await registerHeld;await route.fulfill({response}).catch(()=>{});});
  const lateEmail='d16-late-'+Date.now()+'@example.invalid';
  await page.getByLabel('Email',{exact:true}).fill(lateEmail);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByLabel('Họ và tên',{exact:true}).fill('Sinh viên D16 rời trang');
  await page.getByRole('button',{name:'Tạo tài khoản →',exact:true}).click();await registerStarted;
  const lateUser=(await f.db.query('SELECT user_id FROM users WHERE email=$1',[lateEmail])).rows[0];if(lateUser)f.browserUsers.push(lateUser.user_id);
  check(await page.getByRole('button',{name:'Đang tạo tài khoản…',exact:true}).isDisabled(),'Register disables duplicate submit while actual response waits');
  await page.getByRole('link',{name:'JobRảnh — Trang chủ',exact:true}).click();await page.waitForURL(base+'/');releaseRegister();await page.unrouteAll({behavior:'wait'});await page.waitForLoadState('networkidle');
  await page.locator('.home-hero').waitFor();
  check(new URL(page.url()).pathname==='/' && await page.getByRole('link',{name:'Đăng nhập →',exact:true}).isVisible(),'Late registration cannot navigate away from the new page; URL='+page.url());
  // Network errors preserve the original intent and recover using the same real API.
  await page.route(api+'/api/auth/login',r=>r.abort('failed'));await page.goto(base+'/login?'+new URLSearchParams({return_to:'/jobs/'+f.ids.night}));await submitLogin();await page.getByRole('alert').filter({hasText:'Chưa thể đăng nhập'}).waitFor();await page.unroute(api+'/api/auth/login');
  check(new URL(page.url()).searchParams.get('return_to')==='/jobs/'+f.ids.night,'Network login error retains intent');await submitLogin();await page.waitForURL(detail(f.ids.night));check(true,'Retry recovers real login');
  check(errors.length===0,'No browser JavaScript errors');
  return {status:'PASS',checks,applicationPosts:posts.length,runtimeErrors:errors};
}
