async function run(page,{base,api,fixture:f,password},{inspect}={}) {
  const assert=(await import('node:assert/strict')).default,checks=[],errors=[];let writes=0;
  function check(value,label){assert(value,label);checks.push(label);}
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error' && /same key|unique.*key|React/.test(m.text()))errors.push(m.text());});
  page.on('request',r=>{if(r.url().startsWith(api)&&['POST','PATCH','PUT','DELETE'].includes(r.method())&&!r.url().endsWith('/auth/login'))writes++;});
  const list=base+'/student/applications',detail=id=>base+`/student/applications/${id}`;
  const login=async actor=>{await page.getByLabel('Email',{exact:true}).fill(actor.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(url=>url.pathname!=='/login');};
  const logout=async()=>page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
  await page.goto(detail(f.mixedApp));await page.getByRole('heading',{name:'Đăng nhập',exact:true}).waitFor();check(page.url().includes('return_to='),'Guest protected detail return-to');
  await login(f.a);await page.getByText('Đã qua trước khi duyệt',{exact:true}).waitFor();
  check(new URL(page.url()).pathname===`/student/applications/${f.mixedApp}`,'Student login returns to exact application');
  check(await page.getByText('Có hiệu lực sau khi duyệt',{exact:true}).isVisible(),'Late ONE_TIME has effective future shift');
  check(await page.locator('.application-slot-passed').count()===1,'Past shift visibly gray and history retained');
  check(await page.getByText('Trạng thái đơn: Đã được duyệt',{exact:true}).isVisible(),'Approved application result');
  check(await page.getByText('Trạng thái tin: Đã đóng tuyển',{exact:false}).isVisible(),'FILLED job kept separate from APPROVED application');
  check(await page.getByText('Đã hoàn thành',{exact:true}).count()===0,'FILLED never displayed as COMPLETED');
  check(await page.getByRole('button',{name:'Duyệt đơn',exact:true}).count()===0 && await page.getByRole('button',{name:'Từ chối đơn',exact:true}).count()===0,'Student has no employer decision actions');
  check(await page.getByRole('button',{name:/đánh giá/i}).count()===0,'No premature review action on FILLED');
  if(inspect)await inspect(page,'student-late-desktop');
  await page.getByRole('link',{name:'Về đơn ứng tuyển của tôi',exact:true}).click();await page.getByText('6 đơn ứng tuyển',{exact:true}).waitFor();
  check(await page.locator('.application-history-card').count()===6,'API-14 only own six applications');
  check(await page.getByRole('link',{name:`Xem chi tiết đơn #${f.withCv.application_id}`,exact:true}).count()===0,'Other student application excluded');
  for(const [status,label] of [['PENDING','Chờ xét duyệt'],['APPROVED','Đã được duyệt'],['REJECTED','Đã bị từ chối'],['JOB_EXPIRED','Đơn đã hết hạn'],['JOB_CANCELLED','Công việc đã hủy']]){
    await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption(status);await page.getByText(`${status==='APPROVED'?2:1} đơn ứng tuyển`,{exact:true}).waitFor();
    check(await page.getByText('Trạng thái đơn: '+label,{exact:true}).first().isVisible(),'Filter '+status);
    if(status==='JOB_EXPIRED')check(await page.getByText('Trạng thái tin: Đã hết hạn',{exact:false}).isVisible(),'EXPIRED job never displayed as completed');
  }
  check(await page.getByText('Trước khi hủy: Đã được duyệt',{exact:true}).isVisible(),'Cancellation keeps previous approved result');
  check(await page.getByText('Lý do hủy: D11 NTD hủy lịch tuyển dụng',{exact:true}).isVisible(),'Cancellation reason in own list');
  check(await page.getByText('Hủy lúc ',{exact:false}).isVisible(),'Cancellation date in Vietnam time');
  await page.getByRole('link',{name:`Xem chi tiết đơn #${f.studentCancelled.application_id}`,exact:true}).click();await page.getByText('Lý do hủy: D11 NTD hủy lịch tuyển dụng',{exact:true}).waitFor();check(true,'Cancellation detail retains reason and history');
  await page.goto(list);await page.getByText('6 đơn ứng tuyển',{exact:true}).waitFor();await page.getByLabel('Số đơn mỗi trang',{exact:true}).selectOption('5');await page.getByText('Trang 1 / 2',{exact:true}).waitFor();check(await page.locator('.application-history-card').count()===5,'Pagination first five');
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();await page.getByText('Trang 2 / 2',{exact:true}).waitFor();check(await page.locator('.application-history-card').count()===1,'Pagination final one');
  await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption('REJECTED');await page.getByText('Trang 1 / 1',{exact:true}).waitFor();check(await page.getByText('1 đơn ứng tuyển',{exact:true}).isVisible(),'Filter resets page to one');
  let release,started;const held=new Promise(r=>release=r),ready=new Promise(r=>started=r),pattern=api+'/api/student/applications?*';
  const handler=async route=>{if(new URL(route.request().url()).searchParams.get('status')==='APPROVED'){const response=await route.fetch();started();await held;await route.fulfill({response}).catch(()=>{});}else await route.continue();};
  await page.route(pattern,handler);
  try {await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption('APPROVED');await ready;await page.getByText('Đang tải đơn ứng tuyển…',{exact:true}).waitFor();check(true,'List loading state');await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption('PENDING');await page.getByText('Trạng thái đơn: Chờ xét duyệt',{exact:true}).waitFor();release();await page.waitForLoadState('networkidle');check(await page.getByText('Trạng thái đơn: Đã được duyệt',{exact:true}).count()===0,'Late real response cannot replace active filter');}finally{release();await page.unroute(pattern,handler);}
  // Change real PostgreSQL through D10 service, then refresh the read UI.
  const {applicationService}=require('../src/services/applicationService');
  await applicationService({db:f.db,cvStorage:f.storage}).decide({sub:f.owner.user_id,role:f.owner.role,token_version:f.owner.token_version},f.noCv.application_id,{status:'APPROVED'});
  await page.getByRole('button',{name:'Tải lại danh sách',exact:true}).click();await page.getByText('Chưa có đơn ứng tuyển phù hợp.',{exact:true}).waitFor();check(true,'List refresh sees D10 decision, empty state');
  await page.goto(detail(f.noCv.application_id));await page.getByText('Trạng thái đơn: Đã được duyệt',{exact:true}).waitFor();check(true,'API-16 sees actual D10 result');
  const {workflowService}=require('../src/services/workflowService'),actor={sub:f.owner.user_id,role:f.owner.role,token_version:f.owner.token_version};
  for(const row of (await f.db.query("SELECT application_id FROM applications WHERE job_id=$1 AND status='PENDING'",[f.ids.all])).rows)await applicationService({db:f.db}).decide(actor,row.application_id,{status:'REJECTED'});
  await workflowService({db:f.db}).changeStatus(actor,f.ids.all,{status:'FILLED'});
  await workflowService({db:f.db}).changeStatus(actor,f.ids.all,{status:'COMPLETED'});
  await page.getByRole('button',{name:'Tải lại đơn',exact:true}).click();await page.getByText('Trạng thái tin: Đã hoàn thành',{exact:false}).waitFor();check(await page.getByText('Trạng thái đơn: Đã được duyệt',{exact:true}).isVisible(),'Detail refresh separates actual D12 COMPLETED job and APPROVED result');
  await page.goto(detail(f.studentCv.application_id));await page.getByRole('button',{name:'Xem CV',exact:true}).waitFor();await page.getByRole('button',{name:'Xem CV',exact:true}).click();await page.locator('iframe').waitFor();check(true,'Student own CV private API-17 works');
  check(await page.getByText('Lịch hằng tuần từ 2099-01-01',{exact:false}).isVisible(),'Weekly bounds and night schedule visible');
  await page.goto(detail(f.withCv.application_id));await page.getByRole('alert').filter({hasText:'Bạn không có quyền xem đơn ứng tuyển này.'}).waitFor();check(await page.getByRole('button',{name:'Xem CV',exact:true}).count()===0,'Other student detail and CV blocked');
  await page.goto(detail('9223372036854775807'));await page.getByRole('alert').filter({hasText:'Không tìm thấy đơn ứng tuyển.'}).waitFor();check(await page.getByRole('button',{name:'Thử lại',exact:true}).isVisible(),'Missing application error/retry');
  await page.goto(list);await page.getByText('6 đơn ứng tuyển',{exact:true}).waitFor();
  let fail=true;const outage=async route=>{if(fail)await route.abort('failed');else await route.continue();};await page.route(pattern,outage);
  try{await page.getByRole('button',{name:'Tải lại danh sách',exact:true}).click();await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();check(await page.locator('.application-history-card').count()===0,'Read network error hides stale results');fail=false;await page.getByRole('button',{name:'Thử lại',exact:true}).click();await page.getByText('6 đơn ứng tuyển',{exact:true}).waitFor();check(true,'List retry recovers real API');}finally{await page.unroute(pattern,outage);}
  await page.setViewportSize({width:390,height:844});await page.goto(detail(f.mixedApp));await page.getByText('Đã qua trước khi duyệt',{exact:true}).waitFor();check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Student mobile detail no horizontal overflow');if(inspect)await inspect(page,'student-mobile-detail');
  await page.goto(list);await page.getByText('6 đơn ứng tuyển',{exact:true}).waitFor();check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Student mobile list no horizontal overflow');if(inspect)await inspect(page,'student-mobile-list');
  await logout();await page.goto(base+'/login');await login(f.b);await page.getByRole('link',{name:'Đơn ứng tuyển của tôi →',exact:true}).click();await page.getByText('1 đơn ứng tuyển',{exact:true}).waitFor();check(await page.getByRole('link',{name:`Xem chi tiết đơn #${f.withCv.application_id}`,exact:true}).isVisible(),'Account entry and SV B isolation');
  await logout();await page.goto(list);await page.getByRole('heading',{name:'Đăng nhập',exact:true}).waitFor();await login(f.owner);await page.getByRole('heading',{name:'Nhà tuyển dụng',exact:true}).waitFor();check(new URL(page.url()).pathname==='/employer','Employer denied student route');
  await logout();await page.goto(base+'/login');await login(f.admin);await page.goto(detail(f.noCv.application_id));await page.getByRole('heading',{name:'Quản trị viên',exact:true}).waitFor();check(new URL(page.url()).pathname==='/admin','Admin denied student detail');
  check(writes===0,'Student read UI never sends mutation');check(errors.length===0,'No browser pageerror');
  return {passed:checks.length,checks,pageerrors:errors,mockApiResponses:0};
}
