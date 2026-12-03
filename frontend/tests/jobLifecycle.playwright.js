async function run(page,{base,api,fixture:f,password},{inspect}={}) {
  const assert=(await import('node:assert/strict')).default,checks=[],errors=[];
  const check=(value,label)=>{assert(value,label);checks.push(label);};
  page.on('pageerror',e=>errors.push(e.message));
  const claims=u=>({sub:u.user_id,role:u.role,token_version:u.token_version});
  async function login(user) {
    await page.goto(base+'/login');await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+(user.role==='EMPLOYER'?'/employer/jobs':user.role==='STUDENT'?'/':'/admin'));
  }
  const logout=async()=>{await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();};
  const card=name=>page.locator('.employer-job-card').filter({has:page.getByRole('heading',{name:'D12 '+name,exact:true})});
  const list=async()=>{await page.goto(base+'/employer/jobs');await card('close').waitFor();};
  await login(f.owner);await list();
  await card('close').getByRole('button',{name:'Đóng tuyển',exact:true}).click();
  await page.getByRole('dialog').waitFor();check(await page.getByText(/không còn đơn chờ xét duyệt/).isVisible(),'Close confirmation explains pending/approved conditions');
  await page.getByRole('button',{name:'Quay lại',exact:true}).click();
  check((await f.db.query('SELECT status FROM job_posts WHERE job_id=$1',[f.lifecycle.close.id])).rows[0].status==='RECRUITING','Cancel dialog leaves job unchanged');
  await card('close').getByRole('button',{name:'Đóng tuyển',exact:true}).click();await page.getByRole('button',{name:'Xác nhận đóng tuyển',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Còn đơn chờ xét duyệt.'}).waitFor();check(true,'PENDING_APPLICATIONS_EXIST displayed from real API');
  check((await f.db.query('SELECT status FROM applications WHERE application_id=$1',[f.lifecycle.close.application])).rows[0].status==='PENDING','Manual close never rejects pending applicant');
  await page.getByRole('button',{name:'Quay lại',exact:true}).click();
  await card('none').getByRole('button',{name:'Đóng tuyển',exact:true}).click();await page.getByRole('button',{name:'Xác nhận đóng tuyển',exact:true}).click();await page.getByRole('alert').filter({hasText:'Cần ít nhất một đơn đã được duyệt'}).waitFor();check(true,'NO_APPROVED_APPLICATION displayed');await page.getByRole('button',{name:'Quay lại',exact:true}).click();
  const {applicationService}=require('../src/services/applicationService');
  await applicationService({db:f.db}).decide(claims(f.owner),f.lifecycle.close.application,{status:'APPROVED'});
  await card('close').getByRole('button',{name:'Đóng tuyển',exact:true}).click();await page.getByRole('button',{name:'Xác nhận đóng tuyển',exact:true}).click();
  await card('close').getByRole('button',{name:'Xác nhận hoàn thành',exact:true}).waitFor();check(await card('close').getByText('Đã đóng tuyển',{exact:false}).isVisible(),'Successful close refreshes management list to FILLED');
  await card('close').getByRole('button',{name:'Xác nhận hoàn thành',exact:true}).click();check(await page.getByText(/hoàn thành thực tế/).isVisible(),'Completion requires explicit real-work confirmation');await page.getByRole('button',{name:'Quay lại',exact:true}).click();
  check((await f.db.query('SELECT completed_at FROM job_posts WHERE job_id=$1',[f.lifecycle.close.id])).rows[0].completed_at===null,'Dismiss completion never writes completed_at');
  await card('close').getByRole('button',{name:'Xác nhận hoàn thành',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Xác nhận hoàn thành',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});await card('close').locator('.employer-job-meta').filter({hasText:'Đã hoàn thành'}).waitFor();check(await card('close').getByRole('button').count()===0,'Completed card has no lifecycle actions');
  await card('cancel').getByRole('button',{name:'Hủy tin',exact:true}).click();await page.getByRole('button',{name:'Xác nhận hủy tin',exact:true}).click();await page.getByRole('alert').filter({hasText:'Vui lòng nhập lý do hủy'}).waitFor();check(true,'Cancellation requires reason when application exists');
  const reason='D12 sự kiện dừng <script>không chạy</script>';
  await page.getByLabel('Lý do hủy (bắt buộc khi đã có ứng viên)',{exact:true}).fill('  '+reason+'  ');
  if(inspect)await inspect(page,'lifecycle-cancel-desktop');
  await page.getByRole('button',{name:'Xác nhận hủy tin',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await card('cancel').locator('.employer-job-meta').filter({hasText:'Đã hủy'}).waitFor();check(await card('cancel').getByRole('button').count()===0,'Cancelled card cannot reopen/complete');
  const n=(await f.db.query('SELECT recipient_id,message FROM notifications WHERE application_id=$1 ORDER BY notification_id',[f.lifecycle.cancel.application])).rows;
  check(n.length===2&&n[1].recipient_id===f.a.user_id&&n[1].message.endsWith(reason),'Real cancellation notification retains trimmed reason and recipient');
  await card('today').getByRole('button',{name:'Hủy tin',exact:true}).click();await page.getByRole('button',{name:'Xác nhận hủy tin',exact:true}).click();await page.getByRole('alert').filter({hasText:'Chỉ được hủy trước ngày bắt đầu ca đầu tiên'}).waitFor();check(true,'Same-day cancellation rejected before evening shift starts');await page.getByRole('button',{name:'Quay lại',exact:true}).click();
  await card('none').getByRole('button',{name:'Hủy tin',exact:true}).click();await page.keyboard.press('Escape');check(await page.getByRole('dialog').count()===0,'Escape closes idle native dialog');
  await page.setViewportSize({width:390,height:844});await card('none').getByRole('button',{name:'Hủy tin',exact:true}).click();await page.getByRole('dialog').waitFor();
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Employer mobile list has no horizontal overflow');
  check(await page.getByRole('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),'Mobile dialog fits viewport');if(inspect)await inspect(page,'lifecycle-mobile-dialog');
  let failed=false,release,started;const held=new Promise(r=>release=r),ready=new Promise(r=>started=r),pattern=api+`/api/jobs/${f.lifecycle.none.id}/status`;
  const handler=async route=>{if(!failed){failed=true;await route.abort('failed');}else{const response=await route.fetch();started();await held;await route.fulfill({response});}};
  await page.route(pattern,handler);
  try {
    await page.getByRole('button',{name:'Xác nhận hủy tin',exact:true}).click();await page.getByRole('alert').waitFor();check(true,'Transport error stays in confirmation for retry');
    await page.getByRole('button',{name:'Xác nhận hủy tin',exact:true}).click();await ready;
    check(await page.getByRole('button',{name:'Đang xử lý…',exact:true}).isDisabled(),'In-flight mutation disables duplicate submit');
    check(await page.getByRole('button',{name:'Quay lại',exact:true}).isDisabled(),'In-flight dialog cannot be dismissed by action');
    await page.keyboard.press('Escape');check(await page.getByRole('dialog').isVisible(),'Escape keeps pending mutation visible');
    release();await page.getByRole('dialog').waitFor({state:'hidden'});await card('none').locator('.employer-job-meta').filter({hasText:'Đã hủy'}).waitFor();check(true,'Retry processes real cancellation without optional reason');
  } finally {release();await page.unroute(pattern,handler);}
  await logout();await login(f.a);await page.goto(base+'/student/applications/'+f.lifecycle.cancel.application);await page.getByText('Lý do hủy: '+reason,{exact:true}).waitFor();
  check(await page.getByText('Trước khi hủy: Đã được duyệt',{exact:true}).isVisible(),'D11 sees actual D12 cancellation history');check(await page.locator('main script').count()===0,'Cancellation reason rendered as text');
  check(await page.getByRole('button',{name:'Hủy tin',exact:true}).count()===0,'Student has no employer lifecycle action');
  await page.goto(base+'/student/applications/'+f.lifecycle.close.application);await page.getByLabel('Trạng thái tin: Đã hoàn thành',{exact:false}).waitFor();check(await page.getByLabel('Trạng thái đơn: Đã được duyệt',{exact:true}).isVisible(),'D11 separates actual COMPLETED job and APPROVED application');
  check(await page.getByRole('button',{name:/đánh giá/i}).count()===0,'No unimplemented D13 review action');
  const {startJobLifecycleWorker}=require('../src/workers/jobLifecycleWorker');
  const worker=startJobLifecycleWorker({db:f.db,clock:async()=>new Date('2100-01-01T00:00Z')});try{await worker.ready;}finally{await worker.stop();}
  await page.goto(base+'/student/applications/'+f.lifecycle.auto.application);await page.getByLabel('Trạng thái tin: Đã đóng tuyển',{exact:false}).waitFor();check(await page.getByLabel('Trạng thái đơn: Đã được duyệt',{exact:true}).isVisible(),'Real startup worker -> FILLED is distinct from COMPLETED in D11');
  if(inspect)await inspect(page,'lifecycle-student-mobile');
  check(errors.length===0,'No browser page errors');return {passed:checks.length,checks};
}
