async function run(page,{base,api,fixture:f,password},{inspect}={}) {
  const assert=(await import('node:assert/strict')).default,checks=[],errors=[];
  const check=(value,label)=>{assert(value,label);checks.push(label);};
  page.on('pageerror',e=>errors.push(e.message));
  async function login(user,destination='/'+user.role.toLowerCase()) {
    await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+destination);
  }
  const logout=async()=>{await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await page.waitForURL(/\/login\?/);};
  const loaded=()=>page.getByText(/\d+ thông báo · Mới nhất trước/).waitFor();
  const messages=()=>page.locator('.notification-message');
  const count=async()=>Number((await f.db.query('SELECT count(*) FROM notifications')).rows[0].count);
  const before=await count(),url=base+'/student/notifications',pattern=api+'/api/notifications*';
  await page.goto(url);await page.waitForURL(/\/login\?return_to=/);
  check(new URL(page.url()).searchParams.get('return_to')==='/student/notifications','Guest returns to exact notifications route');
  await login(f.a,'/student/notifications');await loaded();
  check(await messages().count()===8,'All eight real decision/cancel/expiry events displayed');
  check(await page.getByRole('link',{name:'Thông báo',exact:true}).isVisible(),'Student header exposes notifications');
  check(await messages().filter({hasText:/hết hạn/}).count()===1,'Expired opportunity message displayed');
  check(await messages().filter({hasText:/được duyệt/}).count()===4,'Approved messages displayed');
  check(await messages().filter({hasText:/từ chối/}).count()===2,'Rejected messages displayed');
  const cancelled=page.locator('.notification-card').filter({hasText:f.notificationReason});
  check(await cancelled.isVisible(),'Cancellation reason including newline rendered literally');
  check(await page.evaluate(()=>!window.d14Injected && document.querySelectorAll('.notification-message img').length===0),'Notification HTML cannot execute');
  const rows=(await f.db.query('SELECT * FROM notifications WHERE recipient_id=$1 ORDER BY created_at DESC,notification_id DESC',[f.a.user_id])).rows;
  check(JSON.stringify(await messages().allTextContents())===JSON.stringify(rows.map(n=>n.message)),'UI order matches PostgreSQL newest-first');
  const dates=await page.locator('.notification-card time').evaluateAll(nodes=>nodes.map(n=>({iso:n.dateTime,text:n.textContent})));
  const fmt=new Intl.DateTimeFormat('vi-VN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Ho_Chi_Minh'});
  check(dates.every((d,i)=>d.iso===rows[i].created_at.toISOString() && d.text===fmt.format(rows[i].created_at)),'UTC timestamps rendered in Vietnam timezone');
  await cancelled.getByRole('link',{name:'Xem đơn #'+f.noCv.application_id,exact:true}).click();
  await page.waitForURL(base+'/student/applications/'+f.noCv.application_id);await page.getByRole('heading',{name:'Đơn ứng tuyển #'+f.noCv.application_id,exact:true}).waitFor();
  await page.getByText('Lý do hủy: '+f.notificationReason,{exact:true}).waitFor();
  check(await page.getByText('Lý do hủy: '+f.notificationReason,{exact:true}).isVisible(),'Notification opens owned application with cancellation history');
  await page.goto(url);await loaded();await page.getByLabel('Số thông báo mỗi trang').selectOption('5');await loaded();
  check(await messages().count()===5,'Page size five applies');check(await page.getByRole('button',{name:'Trang trước',exact:true}).isDisabled(),'First page disables previous');
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();await page.getByText('Trang 2 / 2',{exact:true}).waitFor();
  check(await messages().count()===3,'Second page has remaining events');check(await page.getByRole('button',{name:'Trang sau',exact:true}).isDisabled(),'Last page disables next');
  await page.getByLabel('Số thông báo mỗi trang').selectOption('20');await page.getByText('Trang 1 / 1',{exact:true}).waitFor();
  check(await messages().count()===8,'Changing page size resets first page');
  await page.getByRole('button',{name:'Tải lại thông báo',exact:true}).click();await loaded();await page.reload();await loaded();
  check(await count()===before,'Repeated GET/refresh/navigation leaves notification rows unchanged');
  // Hold the real fetched response while changing size to verify abort and
  // stale response handling; no synthetic API payload is used.
  let release,arrived;const held=new Promise(r=>release=r),ready=new Promise(r=>arrived=r);let first=true;
  await page.route(pattern,async route=>{
    if(!first)return route.continue();first=false;const response=await route.fetch();arrived();await held;await route.fulfill({response}).catch(()=>{});
  });
  await page.getByRole('button',{name:'Tải lại thông báo',exact:true}).click();await ready;
  check(await page.getByRole('status').filter({hasText:'Đang tải thông báo'}).isVisible(),'Loading state visible for real pending response');
  check(await page.getByRole('button',{name:'Tải lại thông báo',exact:true}).isDisabled(),'Reload disabled while loading');
  await page.getByLabel('Số thông báo mỗi trang').selectOption('5');await loaded();release();await page.unroute(pattern);
  check(await messages().count()===5 && await page.getByText('Trang 1 / 2',{exact:true}).isVisible(),'Aborted old response cannot overwrite new page size');
  await page.route(pattern,route=>route.abort('failed'));await page.getByRole('button',{name:'Tải lại thông báo',exact:true}).click();await page.getByRole('alert').waitFor();
  check(await page.getByRole('button',{name:'Thử lại',exact:true}).isVisible(),'Network failure offers retry');
  await page.unroute(pattern);await page.getByRole('button',{name:'Thử lại',exact:true}).click();await loaded();check(await messages().count()===5,'Retry fetches real events');
  const decision=await page.request.patch(api+`/api/applications/${f.notificationPending}/status`,{headers:{Authorization:'Bearer '+f.token(f.owner)},data:{status:'REJECTED'}});check(decision.status()===200,'New decision committed through real API-18');
  await page.getByRole('button',{name:'Tải lại thông báo',exact:true}).click();await page.getByText('9 thông báo · Mới nhất trước',{exact:true}).waitFor();
  check(await count()===before+1,'Refresh observes one newly committed event');
  await page.setViewportSize({width:1440,height:1000});if(inspect)await inspect(await page.screenshot({fullPage:true}),'D14 desktop notifications');
  await page.getByLabel('Số thông báo mỗi trang').selectOption('20');await loaded();await page.setViewportSize({width:360,height:800});
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'360px long cancellation reason does not overflow');
  if(inspect)await inspect(await page.screenshot({fullPage:true}),'D14 mobile notifications');
  await logout();await login(f.b,'/student/notifications');await loaded();check(await messages().count()===1,'Second student sees only their own cancellation');
  check(await page.locator('.notification-card a').getAttribute('href')==='/student/applications/'+f.withCv.application_id,'Second student link belongs to their application');
  await logout();await login(f.students[3],'/student/notifications');await loaded();check(await page.getByText('Chưa có thông báo.',{exact:true}).isVisible(),'Empty student state displayed');
  check(await page.getByRole('button',{name:'Trang sau',exact:true}).isDisabled(),'Empty state disables next page');
  await logout();await login(f.owner);await page.goto(url);await page.waitForURL(base+'/employer');check(await page.getByRole('link',{name:'Thông báo',exact:true}).count()===0,'Employer redirected and has no notifications navigation');
  await logout();await login(f.admin);await page.goto(url);await page.waitForURL(base+'/admin');check(await page.getByRole('link',{name:'Thông báo',exact:true}).count()===0,'Admin redirected and has no notifications navigation');
  check(errors.length===0,'No pageerror');return {passed:checks.length,checks};
}
