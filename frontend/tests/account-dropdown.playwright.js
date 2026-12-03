async (page,{base,api,fixture:f,password},{inspect}={})=>{
  const checks=[],errors=[],posts=[];
  const check=(pass,name)=>{if(!pass)throw Error(name);checks.push(name);};
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.method()==='POST' && /\/applications$/.test(new URL(r.url()).pathname))posts.push(r);});
  const trigger=()=>page.getByRole('button',{name:/^Tài khoản của /});
  const panel=()=>page.getByRole('region',{name:'Menu tài khoản',exact:true});
  const login=async(user,to='')=>{
    await page.goto(base+'/login'+to);
    await page.getByLabel('Email',{exact:true}).fill(user.email);
    await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();
  };
  const logout=async()=>{
    if(await trigger().getAttribute('aria-expanded')!=='true')await trigger().click();
    await panel().getByRole('button',{name:'Đăng xuất',exact:true}).click();
    await page.locator('.header-auth a[href="/login"], #login-title').first().waitFor();
    check(await page.evaluate(()=>sessionStorage.getItem('student-jobs-v4-session'))===null,'Logout clears session');
  };
  for(const [user,role,name] of [[f.a,'Sinh viên','Ứng viên không CV'],[f.owner,'Nhà tuyển dụng','D07B fixture'],[f.admin,'Quản trị viên',f.admin.email.split('@')[0]]]) {
    await page.setViewportSize({width:1440,height:900});
    const defaultPath=user.role==='ADMIN'?'/admin/dashboard':user.role==='EMPLOYER'?'/employer/jobs':'/';
    await login(user);await page.waitForURL(base+defaultPath);
    check(true,user.role+' direct login goes to '+defaultPath);
    const navigation=page.getByRole('navigation',{name:'Điều hướng chính',exact:true});
    const studentLinks=[['Thông báo','/student/notifications'],['Đơn ứng tuyển của tôi','/student/applications'],['Lịch rảnh','/student/availability'],['Công việc phù hợp','/student/recommendations']];
    const employerLinks=[['Quản lý tin tuyển dụng','/employer/jobs'],['Đăng tin','/employer/jobs/new']];
    const adminLinks=[['Kiểm duyệt tin','/admin/jobs'],['Quản lý tài khoản','/admin/users'],['Quản lý danh mục','/admin/job-categories'],['Thống kê','/admin/dashboard']];
    const taskLinks=user.role==='STUDENT'?studentLinks:user.role==='EMPLOYER'?employerLinks:adminLinks;
    for(const [label,path] of taskLinks)check(await navigation.getByRole('link',{name:label,exact:true}).getAttribute('href')===path,user.role+' top navigation: '+label);
    for(const [label] of [...studentLinks,...employerLinks,...adminLinks].filter(link=>!taskLinks.includes(link)))check(await navigation.getByRole('link',{name:label,exact:true}).count()===0,user.role+' hides other role task: '+label);
    await page.reload();await trigger().waitFor();
    check(new URL(page.url()).pathname===defaultPath,user.role+' landing session survives reload');
    await page.waitForFunction(expected=>document.querySelector('.account-trigger-name')?.textContent===expected,name);
    await trigger().focus();await page.keyboard.press('Enter');await panel().waitFor();
    check(await panel().getByText(role,{exact:true}).isVisible() && await panel().getByText(name,{exact:true}).isVisible() && await panel().getByText(user.email,{exact:true}).isVisible(),user.role+' shows role, real profile name and email');
    for(const [label] of taskLinks)check(await panel().getByRole('link',{name:label,exact:true}).count()===0,user.role+' task moved out of dropdown: '+label);
    await panel().getByText(user.email,{exact:true}).click();
    check(await panel().isVisible(),user.role+' summary stays open for selecting email');
    check(await page.locator('.account-avatar').innerText()===(user.role==='STUDENT'?'ỨC':user.role==='EMPLOYER'?'DF':name.slice(0,2).toUpperCase()),user.role+' avatar initials');
    await page.keyboard.press('Escape');
    check(await panel().count()===0 && await trigger().evaluate(e=>e===document.activeElement),user.role+' Escape closes and restores focus');
    await page.keyboard.press('Space');await panel().waitFor();
    await page.getByRole('main').click({position:{x:8,y:8}});
    check(await panel().count()===0,user.role+' outside click closes');
    for(const width of [360,390,768,1440]) {
      await page.setViewportSize({width,height:900});await trigger().click();await panel().waitFor();
      check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && ['.account-panel','.account-trigger'].every(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.left>=0 && r.right<=innerWidth;})),user.role+' dropdown fits '+width);
      for(const [label] of taskLinks)check(await navigation.getByRole('link',{name:label,exact:true}).isVisible() && await navigation.getByRole('link',{name:label,exact:true}).evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.height>=44;}),user.role+' visible top task '+label+' at '+width);
      if(inspect && [360,1440].includes(width))await inspect({label:'Account '+user.role+' '+width,bytes:await page.screenshot()});
      await page.keyboard.press('Escape');
      if(inspect && [360,1440].includes(width))await inspect({label:'Navigation '+user.role+' '+width,bytes:await page.screenshot()});
    }
    for(const [label,path] of taskLinks){
      await navigation.getByRole('link',{name:label,exact:true}).click();await page.waitForURL(base+path);
      await page.waitForFunction(expected=>[...document.querySelectorAll('.site-nav a')].some(e=>e.getAttribute('href')===expected && e.getAttribute('aria-current')==='page'),path);
      if(user.role==='ADMIN') {
        await page.getByRole('heading',{level:1,name:({'/admin/jobs':'Kiểm duyệt tin tuyển dụng','/admin/users':'Quản lý tài khoản','/admin/job-categories':'Quản lý danh mục','/admin/dashboard':'Dashboard Admin'})[path],exact:true}).waitFor();
        check(await page.getByRole('main').getByRole('link',{name:/^Về tài khoản/}).count()===0,'No redundant account return link at '+path);
      }
      check(true,user.role+' top task navigates and becomes active: '+label);
    }
    await trigger().click();
    if(user.role==='ADMIN') {
      check(await panel().getByRole('link',{name:'Hồ sơ cá nhân',exact:true}).count()===0,'Admin has no unavailable profile link');
      check(await panel().getByRole('link').count()===0,'Admin dropdown has no redundant administration link');
      await page.keyboard.press('Escape');
    } else {
      await panel().getByRole('link',{name:'Hồ sơ cá nhân',exact:true}).click();await page.waitForURL(base+'/'+user.role.toLowerCase()+'/profile');
      await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();
    }
    check(await panel().count()===0,user.role+' dropdown closes after action');
    await trigger().focus();await page.keyboard.press('Enter');await page.keyboard.press('Tab');
    check(await panel().evaluate(e=>e.contains(document.activeElement)),user.role+' Tab reaches account action');
    await logout();
  }
  for(const [path,heading] of [['/admin','Quản trị viên'],['/admin/dashboard','Dashboard Admin'],['/admin/jobs','Kiểm duyệt tin tuyển dụng'],['/admin/users','Quản lý tài khoản'],['/admin/job-categories','Quản lý danh mục']]) {
    await page.goto(base+path);await page.waitForURL(u=>u.pathname==='/login' && u.searchParams.get('return_to')===path);
    await page.getByLabel('Email',{exact:true}).fill(f.admin.email);
    await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+path);
    await page.getByRole('heading',{level:1,name:heading,exact:true}).waitFor();
    check(true,'Admin login returns to requested protected page '+path);await logout();
  }
  for(const [path,heading] of [['/employer','Nhà tuyển dụng'],['/employer/jobs','Tin tuyển dụng của tôi'],['/employer/jobs/new','Tạo tin tuyển dụng'],['/employer/profile','Hồ sơ nhà tuyển dụng'],['/employer/jobs/'+f.ids.night+'/edit','Sửa tin tuyển dụng'],['/employer/jobs/'+f.ids.all+'/applications','Ứng viên của tin #'+f.ids.all],['/employer/applications/'+f.noCv.application_id,'Chi tiết đơn ứng tuyển']]) {
    await page.goto(base+path);await page.waitForURL(u=>u.pathname==='/login' && u.searchParams.get('return_to')===path);
    await page.getByLabel('Email',{exact:true}).fill(f.owner.email);
    await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+path);
    await page.getByRole('heading',{level:1,name:heading,exact:true}).waitFor();
    check(true,'Employer login returns to requested protected page '+path);await logout();
  }
  for(const [path,heading] of [['/student/applications','Đơn ứng tuyển của tôi'],['/student/availability','Lịch rảnh hằng tuần'],['/student/recommendations','Công việc phù hợp'],['/student/recommendations?category_id='+f.category.category_id+'&size=5','Công việc phù hợp'],['/jobs/'+f.ids.night+'/apply','Ứng tuyển công việc']]) {
    await page.goto(base+path);await page.waitForURL(u=>u.pathname==='/login' && u.searchParams.get('return_to')===path);
    await page.getByLabel('Email',{exact:true}).fill(f.a.email);
    await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+path);
    await page.getByRole('heading',{level:1,name:heading,exact:true}).waitFor();
    check(posts.length===0,'Student login returns without submitting to '+path);await logout();
  }
  const postCta=()=>page.getByRole('link',{name:'Đăng tuyển ngay',exact:true});
  for(const width of [360,731,1440]) {
    await page.setViewportSize({width,height:900});await page.goto(base+'/');
    check(await postCta().isVisible() && await postCta().evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.height>=44;}) && await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Guest posting action fits '+width);
  }
  async function postingLogin(user) {
    await page.goto(base+'/');await postCta().focus();await page.keyboard.press('Enter');
    await page.waitForURL(u=>u.pathname==='/login' && u.searchParams.get('return_to')==='/employer/jobs/new');
    check(true,'Posting action opens login with internal employer intent');
    await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();
  }
  await postingLogin(f.owner);await page.waitForURL(base+'/employer/jobs/new');
  await page.getByRole('heading',{name:'Tạo tin tuyển dụng',exact:true}).waitFor();
  check(await postCta().count()===0,'Employer login reaches posting form and guest action disappears');await logout();
  await postingLogin(f.a);await page.waitForURL(base+'/');
  await page.locator('.home-hero').waitFor();
  check(await page.locator('.home-hero').isVisible() && await page.getByRole('heading',{name:'Tạo tin tuyển dụng',exact:true}).count()===0,'Student login falls back home from employer posting intent');await logout();
  const profile=api+'/api/student/profile';
  await page.route(profile,route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'UNAVAILABLE'}})}));
  await login(f.a);await page.waitForURL(base+'/');await trigger().click();
  check(await panel().getByText(f.a.email.split('@')[0],{exact:true}).isVisible(),'Profile failure keeps login name and account links');
  await logout();await page.unroute(profile);
  await page.goto(base+'/jobs/'+f.ids.day);
  await page.getByRole('link',{name:'Đăng nhập để ứng tuyển →',exact:true}).click();
  check(new URL(page.url()).searchParams.get('return_to')==='/jobs/'+f.ids.day,'Guest apply keeps exact job');
  const refetch=page.waitForResponse(r=>r.url()===api+'/api/jobs/'+f.ids.day && !!r.request().headers().authorization);
  await page.getByLabel('Email',{exact:true}).fill(f.a.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+'/jobs/'+f.ids.day);
  check((await refetch).status()===200 && posts.length===0,'Apply login returns and refetches without submitting');
  await logout();
  check(errors.length===0,'No browser page errors: '+errors.join(';'));
  return {status:'PASS',checks};
}
