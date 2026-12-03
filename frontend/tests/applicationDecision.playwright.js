async function run(page,{base,api,fixture:f,password},{inspect}={}) {
  const checks=[],errors=[],patches=[];const check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label);};
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='PATCH' && r.url().endsWith('/status'))patches.push(r.postDataJSON());});
  const detail=id=>base+`/employer/applications/${id}`,url=id=>api+`/api/applications/${id}/status`;
  const row=async id=>(await f.db.query('SELECT status,decided_at FROM applications WHERE application_id=$1',[id])).rows[0];
  const notices=async id=>(await f.db.query('SELECT * FROM notifications WHERE application_id=$1',[id])).rows;
  const open=async id=>{await page.goto(detail(id));await page.getByRole('heading',{name:'Quyết định đơn ứng tuyển',exact:true}).waitFor();};
  const choose=async name=>page.getByRole('button',{name,exact:true}).click();
  async function checkResultPopup(message,label) {
    const popup=page.getByRole('dialog',{name:message,exact:true}),original=page.viewportSize();
    await popup.waitFor();
    check(await popup.evaluate(el=>el.matches(':modal') && el.contains(document.activeElement)) && await page.getByText(message,{exact:true}).count()===1,label+' is one modal popup with focus');
    for(const width of [360,786,1440]) {
      await page.setViewportSize({width,height:800});
      check(await popup.evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.x+r.width/2-innerWidth/2)<2 && Math.abs(r.y+r.height/2-innerHeight/2)<2 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && document.documentElement.scrollWidth<=innerWidth;}),label+' centered without overflow at '+width+'px');
      if(inspect && width===786)await inspect(page,label+'-popup-786');
    }
    await page.setViewportSize(original);
  }
  await page.goto(detail(f.noCv.application_id));await page.getByLabel('Email',{exact:true}).fill(f.owner.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await choose('Đăng nhập →');await page.getByRole('heading',{name:'Quyết định đơn ứng tuyển',exact:true}).waitFor();check(true,'Real login returns to application decision');
  await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+1000));
  // Hold a real API response to verify repeat submission is blocked.
  let release,started;const held=new Promise(r=>release=r),ready=new Promise(r=>started=r);
  const handler=async route=>{const response=await route.fetch();started();await held;await route.fulfill({response}).catch(()=>{});};
  await page.route(url(f.noCv.application_id),handler);
  try {
    await choose('Duyệt đơn');await ready;check(await page.getByRole('button',{name:'Duyệt đơn',exact:true}).isDisabled(),'Approve disabled while pending');check(await page.getByRole('button',{name:'Từ chối đơn',exact:true}).isDisabled(),'Reject disabled while pending');release();await page.getByText('Đã duyệt đơn ứng tuyển.',{exact:true}).waitFor();
  }finally{release();await page.unroute(url(f.noCv.application_id),handler);}
  check(patches.length===1,'Single request during delayed response');check((await notices(f.noCv.application_id)).length===1,'Approval inserts exactly one real notification');
  check(await page.getByRole('button',{name:'Duyệt đơn',exact:true}).isDisabled(),'Decision disabled after success');check(await page.getByText('Ứng viên không nộp CV',{exact:true}).isVisible(),'No CV retained after approval');
  await checkResultPopup('Đã duyệt đơn ứng tuyển.','approval');
  await page.clock.runFor(1499);check(page.url()===detail(f.noCv.application_id) && await page.getByText('Đã duyệt đơn ứng tuyển.',{exact:true}).isVisible(),'Approval notice stays on detail until 1.5 seconds');
  await page.clock.runFor(1);await page.waitForURL(base+`/employer/jobs/${f.ids.all}/applications`);await page.getByLabel('Trạng thái đơn: Đã được duyệt',{exact:true}).waitFor();check(true,'Approval returns to the correct candidate list at 1.5 seconds with fresh status');
  await open(f.noCv.application_id);await page.reload();await page.getByLabel('Trạng thái đơn: Đã được duyệt',{exact:true}).waitFor();await page.clock.runFor(1600);check(page.url()===detail(f.noCv.application_id),'Reloaded approved detail stays open without a new approval');
  await open(f.withCv.application_id);await choose('Từ chối đơn');await page.getByText('Đã từ chối đơn ứng tuyển.',{exact:true}).waitFor();check((await row(f.withCv.application_id)).status==='REJECTED','Reject saved in PostgreSQL');check((await notices(f.withCv.application_id))[0].recipient_id===f.b.user_id,'Rejection targets correct student');check(await page.getByRole('button',{name:'Xem CV',exact:true}).isVisible(),'CV remains after rejection');
  await checkResultPopup('Đã từ chối đơn ứng tuyển.','rejection');
  await page.clock.runFor(1499);check(page.url()===detail(f.withCv.application_id) && await page.getByText('Đã từ chối đơn ứng tuyển.',{exact:true}).isVisible(),'Rejection notice stays on detail until 1.5 seconds');
  await page.clock.runFor(1);await page.waitForURL(base+`/employer/jobs/${f.ids.all}/applications`);await page.getByLabel('Trạng thái đơn: Đã bị từ chối',{exact:true}).waitFor();check(true,'Rejection returns to the correct candidate list at 1.5 seconds with fresh status');
  await open(f.withCv.application_id);await page.reload();await page.getByLabel('Trạng thái đơn: Đã bị từ chối',{exact:true}).waitFor();await page.clock.runFor(1600);check(page.url()===detail(f.withCv.application_id),'Reloaded rejected detail stays open without a new rejection');await page.clock.resume();
  await open(f.mixedApp);const initial=patches.length;await choose('Duyệt đơn');await page.getByRole('dialog',{name:'Xác nhận duyệt muộn',exact:true}).waitFor();check((await row(f.mixedApp)).status==='PENDING' && (await notices(f.mixedApp)).length===0,'Late warning persists no decision/notification');check(await page.getByRole('dialog').getByText(/Ca #/).count()===1,'Server lists passed slot');
  if(inspect)await inspect(page,'desktop-late');
  await choose('Hủy thao tác');await page.getByRole('dialog').waitFor({state:'hidden'});check(patches.length===initial+1 && (await row(f.mixedApp)).decided_at===null,'Cancel sends no confirming request');
  await choose('Duyệt đơn');await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});check((await notices(f.mixedApp)).length===0,'Escape cancels without mutation');
  await page.setViewportSize({width:390,height:844});await choose('Duyệt đơn');await page.getByRole('dialog').waitFor();check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile dialog no horizontal overflow');
  if(inspect)await inspect(page,'mobile-late');
  await choose('Xác nhận duyệt muộn');await page.getByText('Đã duyệt đơn ứng tuyển.',{exact:true}).waitFor();check(patches.at(-1).confirm_late_approval===true,'Explicit late flag sent only after confirmation');check(await page.getByText('Đã qua trước khi duyệt',{exact:true}).isVisible(),'Passed selected shift retained with label');check(await page.getByText('Có hiệu lực sau khi duyệt',{exact:true}).isVisible(),'Future selected shift effective');check(await page.locator('.application-slot-passed').count()===1,'Passed shift visually gray');check((await notices(f.mixedApp)).length===1,'Confirmed approval exactly one notification');
  if(inspect)await inspect(page,'mobile-approved');
  await page.waitForURL(base+`/employer/jobs/${f.mixedJob}/applications`);check(true,'Confirmed late approval also returns to its own candidate list');
  await page.setViewportSize({width:1280,height:900});await open(f.weeklyLateApp);await choose('Duyệt đơn');await page.getByRole('dialog').waitFor();await choose('Xác nhận duyệt muộn');await page.getByText('Đã duyệt đơn ứng tuyển.',{exact:true}).waitFor();check(await page.getByText('Chỉ các lần bắt đầu sau ',{exact:false}).count()>0,'Weekly future occurrences use decided_at');
  await open(f.expiredApp);await choose('Duyệt đơn');await page.getByRole('alert').filter({hasText:'Đơn đã hết mọi ca làm tương lai.'}).waitFor();check((await row(f.expiredApp)).status==='JOB_EXPIRED','Real-time expired application cannot approve');check((await notices(f.expiredApp)).length===1,'Expiry notification inserted');await choose('Tải lại đơn');await page.getByLabel('Trạng thái đơn: Đơn đã hết hạn',{exact:true}).waitFor();check(await page.getByRole('button',{name:'Duyệt đơn',exact:true}).isDisabled(),'Reload reflects expired decision lock');
  await page.waitForTimeout(1600);check(page.url()===detail(f.expiredApp),'Leaving an approved detail cancels its pending redirect and approval errors stay on detail');
  await open(f.staleApp);
  const changed=await page.request.patch(url(f.staleApp),{headers:{Authorization:'Bearer '+f.token(f.owner)},data:{status:'REJECTED'}});check(changed.status()===200,'Concurrent real API decision');
  await choose('Duyệt đơn');await page.getByRole('alert').filter({hasText:'Đơn không còn chờ xét duyệt.'}).waitFor();check(await page.getByRole('button',{name:'Từ chối đơn',exact:true}).isDisabled(),'409 disables stale decisions');await choose('Tải lại đơn');await page.getByLabel('Trạng thái đơn: Đã bị từ chối',{exact:true}).waitFor();check((await notices(f.staleApp)).length===1,'409 creates no duplicate notification');
  await open(f.lockedApp);
  await f.db.query("UPDATE users SET account_status='LOCKED',locked_at=now(),locked_by=$2,lock_reason='D10 browser fixture' WHERE user_id=$1",[f.a.user_id,f.admin.user_id]);
  try {
    await choose('Duyệt đơn');await page.getByRole('alert').filter({hasText:'Không thể duyệt mới sinh viên đang bị khóa.'}).waitFor();check(await page.getByRole('button',{name:/^Tài khoản của /}).isVisible(),'Locked applicant does not log employer out');check((await notices(f.lockedApp)).length===0,'Locked approval leaves no notification');await choose('Từ chối đơn');await page.getByText('Đã từ chối đơn ứng tuyển.',{exact:true}).waitFor();check((await row(f.lockedApp)).status==='REJECTED','Locked student can still be rejected');
  }finally{await f.db.query("UPDATE users SET account_status='ACTIVE',locked_at=NULL,locked_by=NULL,lock_reason=NULL WHERE user_id=$1",[f.a.user_id]);}
  await open(f.legacyApp);await choose('Duyệt đơn');await page.getByText('Đã duyệt đơn ứng tuyển.',{exact:true}).waitFor();check(await page.getByText('Tin cũ chưa có lịch ca cấu trúc.',{exact:true}).isVisible(),'Legacy decision without inferred shifts');
  await page.goto(base+`/employer/jobs/${f.ids.all}/applications`);await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption('APPROVED');await page.getByText('1 đơn ứng tuyển',{exact:true}).waitFor();check(await page.locator('.application-history-card').count()===1,'Candidate list refetches real approved status');
  check(errors.length===0,'No browser JavaScript errors');return {passed:checks.length,checks,mockedApiResponses:0,pageErrors:errors};
}
