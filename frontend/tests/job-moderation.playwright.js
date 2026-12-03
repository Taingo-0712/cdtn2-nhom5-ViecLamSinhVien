async (page,fixture,{inspect,db})=>{
  const checks=[],errors=[],{base,api}=fixture;
  const check=(name,pass)=>{if(!pass)throw Error(name);checks.push(name);};
  page.on('pageerror',error=>errors.push(error.message));
  const loginApi=async role=>{
    const res=await fetch(api+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:fixture[role].email,password:fixture.password})});
    if(!res.ok)throw Error('Fixture login failed');return (await res.json()).data.access_token;
  };
  const ownerToken=await loginApi('employer'),adminToken=await loginApi('admin');
  async function call(path,token,body,method='PATCH') {
    const res=await fetch(api+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const payload=await res.json();if(!res.ok)throw Error(JSON.stringify(payload));return payload.data;
  }
  const make=async(name,patch={})=>call('/api/jobs',ownerToken,{title:fixture.prefix+' '+name,description:'Nội dung kiểm duyệt trên trình duyệt.\nDữ liệu fixture không có PII.',work_time:'Ca đêm Chủ nhật, một ca qua ngày kế tiếp',category_id:fixture.activeCategory.category_id,salary_min:'25000.10',salary_max:'30000.20',salary_unit:'HOUR',...fixture.location,location_detail:'Địa điểm kiểm thử',schedule_type:'WEEKLY',schedule_start_date:'2099-01-01',time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}],...patch},'POST');
  for(let i=0;i<21;i++)await make('phân trang '+i);
  const conflict=await make('quyết định đồng thời'),rejected=await make('từ chối — Nhân viên bán hàng và pha chế quầy mang đi (Ca sáng / Ca chiều)',{description:Array(18).fill('Nội dung tuyển dụng dài để kiểm tra đọc và cuộn độc lập trong khung chi tiết.').join('\n')}),approved=await make('duyệt ONE_TIME',{schedule_type:'ONE_TIME',schedule_start_date:null,time_slots:[{start_at:'2099-01-04T22:00:00+07:00',end_at:'2099-01-05T02:00:00+07:00'}]});
  async function login(role,returnTo) {
    await page.goto(base+'/login?'+new URLSearchParams({return_to:returnTo}));await page.getByLabel('Email',{exact:true}).fill(fixture[role].email);await page.getByLabel('Mật khẩu',{exact:true}).fill(fixture.password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+returnTo);
  }
  const open=async job=>{await page.getByRole('button',{name:'Xem kiểm duyệt '+job.title,exact:true}).click();await page.getByRole('dialog').getByRole('heading',{name:job.title,exact:true}).waitFor();};
  await page.goto(base+'/admin/jobs');await page.waitForURL(/\/login/);check('Guest protected admin route returns to login',page.url().includes('return_to='));
  await login('admin','/admin/jobs');await page.getByRole('button',{name:'Xem kiểm duyệt '+approved.title,exact:true}).waitFor();check('Admin return-to and default pending filter',await page.getByLabel('Kiểm duyệt',{exact:true}).inputValue()==='PENDING');
  for(const width of [360,786,1190]) {
    await page.setViewportSize({width,height:678});
    check('Moderation toolbar aligns controls and fits '+width,await page.locator('.employer-jobs-toolbar').evaluate((e,width)=>{
      const controls=[...e.querySelectorAll('select,button')].map(el=>el.getBoundingClientRect());
      return controls.length===3 && controls.every(r=>r.left>=0 && r.right<=innerWidth && r.height>=44) && (width>640?controls.every(r=>Math.abs(r.top-controls[0].top)<1 && Math.abs(r.bottom-controls[0].bottom)<1):controls.every((r,i)=>i===0 || r.top>=controls[i-1].bottom));
    },width));
  }
  await page.setViewportSize({width:1365,height:900});
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();await page.getByText('Trang 2 /',{exact:false}).waitFor();check('Real list pagination works',await page.getByRole('button',{name:'Trang trước',exact:true}).isEnabled());await page.getByRole('button',{name:'Trang trước',exact:true}).click();
  await open(rejected);const dialog=page.getByRole('dialog');
  check('Detail has no reload button',await dialog.getByRole('button',{name:'Tải lại chi tiết',exact:true}).count()===0);
  check('Admin detail shows employer, location codes and overnight weekly schedule',(await dialog.innerText()).includes('NTD Browser D05')&&(await dialog.innerText()).includes(fixture.location.ward_code)&&(await dialog.innerText()).includes('Qua đêm'));
  const body=dialog.getByRole('region',{name:'Nội dung kiểm duyệt',exact:true});
  for(const width of [360,786,1365]) {
    await page.setViewportSize({width,height:678});await body.evaluate(e=>{e.scrollTop=0;});
    const before=await dialog.locator('.moderation-dialog-heading').boundingBox();
    if(inspect && width===786)await inspect(page,'moderation-top-786');
    await body.focus();await page.keyboard.press('PageDown');
    await page.waitForFunction(()=>document.querySelector('.moderation-dialog-body').scrollTop>0);
    check('Keyboard scrolls detail body at '+width,await body.evaluate(e=>e.scrollTop>0));
    await body.evaluate(e=>{e.scrollTop=e.scrollHeight;});
    check('Header stays above clipped body and close remains usable at '+width,await dialog.evaluate((e,top)=>{
      const header=e.querySelector('.moderation-dialog-heading').getBoundingClientRect(),content=e.querySelector('.moderation-dialog-body'),r=content.getBoundingClientRect(),button=e.querySelector('.moderation-dialog-heading button'),b=button.getBoundingClientRect(),d=e.getBoundingClientRect();
      return Math.abs(header.top-top)<1 && r.top>=header.bottom-1 && content.scrollTop>0 && e.scrollTop===0 && d.top>=0 && d.bottom<=innerHeight && d.left>=0 && d.right<=innerWidth && e.scrollWidth<=e.clientWidth && button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    },before.y));
    if(inspect && width!==1365)await inspect(page,'moderation-scroll-'+width);
  }
  await page.setViewportSize({width:1365,height:900});
  await dialog.getByRole('button',{name:'Từ chối tin',exact:true}).click();await dialog.getByRole('alert').waitFor();check('Missing rejection reason is blocked without DB change',(await db.query('SELECT moderation_status FROM job_posts WHERE job_id=$1',[rejected.job_id])).rows[0].moderation_status==='PENDING');
  await dialog.getByLabel('Lý do từ chối (bắt buộc khi từ chối)').fill('  Lý do kiểm thử D15B.  ');
  if(inspect)await inspect(page,'moderation-desktop');
  await page.setViewportSize({width:390,height:844});check('Mobile modal and page fit viewport',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth));if(inspect)await inspect(page,'moderation-mobile');
  await dialog.getByRole('button',{name:'Từ chối tin',exact:true}).click();await page.getByText('Đã từ chối tin “'+rejected.title+'”.',{exact:true}).waitFor();check('Reject refreshes pending list',await page.getByRole('button',{name:'Xem kiểm duyệt '+rejected.title,exact:true}).count()===0);
  await page.setViewportSize({width:1365,height:900});await open(approved);check('ONE_TIME detail uses Vietnam timestamps',(await page.getByRole('dialog').innerText()).includes('22:00'));
  await page.getByRole('dialog').getByRole('button',{name:'Duyệt tin',exact:true}).click();await page.getByText('Đã duyệt tin “'+approved.title+'”.',{exact:true}).waitFor();
  check('Approval saved actor/time and preserved lifecycle',(await db.query('SELECT * FROM job_posts WHERE job_id=$1',[approved.job_id])).rows.every(j=>j.moderation_status==='APPROVED' && j.status==='RECRUITING' && j.moderated_by===fixture.admin.user_id && j.moderated_at));
  await open(conflict);await call('/api/admin/jobs/'+conflict.job_id+'/moderation',adminToken,{moderation_status:'APPROVED'});
  await page.getByRole('dialog').getByRole('button',{name:'Duyệt tin',exact:true}).click();await page.getByRole('dialog').getByRole('alert').waitFor();check('Real repeated decision explains reopening and prevents another stale action',await page.getByRole('dialog').getByRole('button',{name:'Duyệt tin',exact:true}).isDisabled() && (await page.getByRole('dialog').getByRole('alert').innerText()).includes('Đóng và mở lại'));
  await page.getByRole('dialog').getByRole('button',{name:'Đóng chi tiết',exact:true}).click();
  await page.getByLabel('Kiểm duyệt',{exact:true}).selectOption('APPROVED');await page.getByRole('button',{name:'Xem kiểm duyệt '+conflict.title,exact:true}).waitFor();
  await open(conflict);await page.getByRole('dialog').getByText('Đã duyệt',{exact:true}).waitFor();check('Reopening fetches current decision without action buttons',await page.getByRole('dialog').getByRole('button',{name:'Duyệt tin',exact:true}).count()===0);await page.getByRole('dialog').getByRole('button',{name:'Đóng chi tiết',exact:true}).click();
  const allResponse=page.waitForResponse(r=>r.url().includes('/api/admin/jobs?') && r.url().includes('scope=all'));
  await page.getByLabel('Kiểm duyệt',{exact:true}).selectOption('');const all=await allResponse;check('All filter sends scope=all without moderation_status',!new URL(all.url()).searchParams.has('moderation_status'));
  await page.getByLabel('Trạng thái tuyển dụng',{exact:true}).selectOption('CANCELLED');await page.getByText('Trang 1 /',{exact:false}).waitFor();
  const filteredResponse=page.waitForResponse(r=>r.url().includes('/api/admin/jobs?') && r.url().includes('moderation_status=APPROVED') && r.url().includes('status=CANCELLED'));
  await page.getByLabel('Kiểm duyệt',{exact:true}).selectOption('APPROVED');const filtered=await (await filteredResponse).json();check('Moderation and lifecycle filters are ANDed',filtered.data.every(j=>j.moderation_status==='APPROVED' && j.status==='CANCELLED'));
  await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await page.goto(base+'/jobs/'+approved.job_id);await page.getByRole('heading',{name:approved.title,exact:true}).waitFor();check('Approved job is public via actual API-10',true);
  await page.goto(base+'/jobs/'+rejected.job_id);await page.getByRole('heading',{name:'Không tìm thấy tin tuyển dụng',exact:true}).waitFor();check('Rejected ID cannot bypass public gate',true);
  await call('/api/admin/users/'+fixture.employer.user_id+'/status',adminToken,{account_status:'LOCKED',lock_reason:'D15B browser fixture'});
  await page.goto(base+'/jobs/'+approved.job_id);await page.getByRole('heading',{name:'Không tìm thấy tin tuyển dụng',exact:true}).waitFor();check('Real API-37 lock hides approved job',true);
  await call('/api/admin/users/'+fixture.employer.user_id+'/status',adminToken,{account_status:'ACTIVE'});
  await page.goto(base+'/jobs/'+approved.job_id);await page.getByRole('heading',{name:approved.title,exact:true}).waitFor();check('Unlock restores eligible public detail',true);
  await login('employer','/employer/jobs');await page.getByLabel('Kiểm duyệt',{exact:true}).selectOption('REJECTED');const card=page.locator('.employer-job-card').filter({has:page.getByRole('heading',{name:rejected.title,exact:true})});await card.getByText('Lý do kiểm thử D15B.',{exact:false}).waitFor();check('Employer sees actual rejection reason',true);
  await page.goto(base+'/admin/jobs');await page.waitForURL(base+'/employer');check('Employer cannot access moderation page',await page.getByRole('heading',{name:'Nhà tuyển dụng',exact:true}).count()===1);
  check('No browser JavaScript errors',errors.length===0);
  return {passed:checks.length,checks,apiMocking:false};
}
