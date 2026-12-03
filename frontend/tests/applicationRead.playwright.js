async function run(page,{base,api,fixture:f,password,pdf},{inspect}={}) {
  const assert=(await import('node:assert/strict')).default,fs=await import('node:fs/promises'),path=await import('node:path');
  const checks=[],errors=[],cvRequests=[];let writes=0;
  function check(condition,label){assert(condition,label);checks.push(label);}
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(req.url().startsWith(api)){if(/\/cv$/.test(req.url()))cvRequests.push(req);if(['POST','PATCH','PUT','DELETE'].includes(req.method())&&!req.url().endsWith('/auth/login'))writes++;}});
  await page.addInitScript(()=>{
    window.d09Urls={created:[],revoked:[]};const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
    URL.createObjectURL=blob=>{const url=create(blob);window.d09Urls.created.push(url);return url;};URL.revokeObjectURL=url=>{window.d09Urls.revoked.push(url);return revoke(url);};
  });
  const login=async actor=>{await page.getByLabel('Email',{exact:true}).fill(actor.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();};
  const logout=async()=>{await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();};
  const list=base+`/employer/jobs/${f.ids.all}/applications`,detail=id=>base+`/employer/applications/${id}`;
  await page.goto(list);await page.getByRole('heading',{name:'Đăng nhập',exact:true}).waitFor();check(page.url().includes('return_to='),'Guest returns to login');
  await login(f.owner);await page.getByRole('heading',{name:`Ứng viên của tin #${f.ids.all}`,exact:true}).waitFor();await page.getByText('7 đơn ứng tuyển',{exact:true}).waitFor();check(true,'Real NTD login returns to candidate list');
  const noCard=page.locator('.application-history-card').filter({has:page.getByRole('heading',{name:'Ứng viên không CV',exact:true})}),cvCard=page.locator('.application-history-card').filter({has:page.getByRole('heading',{name:'Ứng viên có CV',exact:true})});
  check(await noCard.getByText('Ứng viên không nộp CV',{exact:true}).isVisible(),'Exact no-CV label in list');check(await noCard.getByRole('button',{name:'Xem CV',exact:true}).count()===0 && await noCard.locator('a[download]').count()===0,'No preview/download action for no CV');check(cvRequests.length===0,'No automatic API-17 call');
  check(await noCard.getByText('Chủ nhật · 22:00 – 02:00',{exact:false}).isVisible(),'Sunday overnight weekly slot kept');
  await cvCard.getByRole('button',{name:'Xem CV',exact:true}).dblclick();await cvCard.locator('iframe').waitFor();check(cvRequests.length===1,'Double click fetches one authenticated CV');check(!!cvRequests[0].headers().authorization,'CV fetch carries Bearer token');
  const blob=await cvCard.locator('iframe').getAttribute('src');check(blob.startsWith('blob:'),'Preview uses private blob URL');
  const bytes=await page.evaluate(async url=>Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())),blob);check(Buffer.from(bytes).equals(pdf),'Browser CV bytes equal original PDF');
  await cvCard.getByRole('button',{name:'Đóng CV',exact:true}).click();check(await page.evaluate(url=>window.d09Urls.revoked.includes(url),blob),'Close revokes object URL');
  await cvCard.getByRole('button',{name:'Xem CV',exact:true}).click();await cvCard.locator('iframe').waitFor();const blob2=await cvCard.locator('iframe').getAttribute('src');
  if(inspect)await inspect(page,'desktop-list');
  await cvCard.getByRole('link',{name:`Xem chi tiết đơn #${f.withCv.application_id}`,exact:true}).click();await page.getByRole('heading',{name:`Đơn ứng tuyển #${f.withCv.application_id}`,exact:true}).waitFor();await page.getByRole('button',{name:'Xem CV',exact:true}).waitFor();check(await page.evaluate(url=>window.d09Urls.revoked.includes(url),blob2),'Navigation revokes preview URL');
  await page.getByRole('button',{name:'Xem CV',exact:true}).click();await page.locator('iframe').waitFor();
  const download=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'Tải CV',exact:true}).click()]);check(download[0].suggestedFilename()==='CV ứng viên.pdf','Download keeps original filename');check((await fs.readFile(await download[0].path())).equals(pdf),'Downloaded PDF exact bytes');
  await page.goto(detail(f.noCv.application_id));await page.getByText('Ứng viên không nộp CV',{exact:true}).waitFor();check(await page.getByRole('button',{name:'Xem CV',exact:true}).count()===0,'No-CV detail has no preview button');
  const before=cvRequests.length;await page.reload();await page.getByText('Ứng viên không nộp CV',{exact:true}).waitFor();check(cvRequests.length===before,'No-CV detail reload never calls API-17');
  await page.goto(detail(f.mixedApp));await page.getByText('Cảnh báo duyệt muộn:',{exact:false}).waitFor();check(await page.locator('.application-slot-history li').count()===2,'Pending mixed past/future shifts preserved');
  let row=(await f.db.query('SELECT status,decided_at FROM applications WHERE application_id=$1',[f.mixedApp])).rows[0];check(row.status==='PENDING' && row.decided_at===null,'Reading never decides pending application');
  await f.db.query("UPDATE applications SET status='APPROVED',decided_at=now() WHERE application_id=$1",[f.mixedApp]);await page.reload();await page.getByText('Đã qua trước khi duyệt',{exact:true}).waitFor();check(await page.getByText('Có hiệu lực sau khi duyệt',{exact:true}).isVisible(),'Approval effect distinguishes past and future shifts');
  await f.db.query("UPDATE applications SET status='JOB_CANCELLED',status_before_cancel='APPROVED' WHERE application_id=$1",[f.mixedApp]);await page.reload();await page.getByText('Trạng thái đơn: Công việc đã hủy',{exact:true}).waitFor();check(await page.getByText('Trước khi hủy: Đã được duyệt',{exact:true}).isVisible(),'Cancellation retains prior status');
  await page.goto(list);await page.getByText('7 đơn ứng tuyển',{exact:true}).waitFor();await page.getByLabel('Số đơn mỗi trang',{exact:false}).selectOption('5');await page.getByText('Trang 1 / 2',{exact:true}).waitFor();check(await page.locator('.application-history-card').count()===5,'Real pagination first page');await page.getByRole('button',{name:'Trang sau',exact:true}).click();await page.getByText('Trang 2 / 2',{exact:true}).waitFor();check(await page.locator('.application-history-card').count()===2,'Real pagination second page');
  await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption('REJECTED');await page.getByText('Chưa có đơn ứng tuyển phù hợp.',{exact:true}).waitFor();check(await page.getByText('Trang 1 / 1',{exact:true}).isVisible(),'Filter resets page and empty state');
  // Delay a real response without mocking data; a stale filter must not overwrite newer results.
  let release,started;const held=new Promise(r=>release=r),ready=new Promise(r=>started=r);
  const pattern=api+`/api/jobs/${f.ids.all}/applications?*`;
  const handler=async route=>{if(new URL(route.request().url()).searchParams.get('status')==='APPROVED'){const response=await route.fetch();started();await held;await route.fulfill({response}).catch(()=>{});}else await route.continue();};
  await page.route(pattern,handler);
  try{await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption('APPROVED');await ready;await page.getByLabel('Trạng thái đơn',{exact:true}).selectOption('PENDING');await page.getByText('7 đơn ứng tuyển',{exact:true}).waitFor();release();await page.getByText('Trang 1 / 2',{exact:true}).waitFor();check(await page.locator('.application-history-card').count()===5,'Late response cannot replace current filter');}finally{release();await page.unroute(pattern,handler);}
  await page.goto(base+`/employer/jobs/${f.ids.empty}/applications`);await page.getByText('Chưa có đơn ứng tuyển phù hợp.',{exact:true}).waitFor();check(true,'Empty job list');
  const stored=(await f.db.query('SELECT cv_storage_key FROM applications WHERE application_id=$1',[f.withCv.application_id])).rows[0];const target=path.join(f.root,stored.cv_storage_key),moved=target+'.held';
  await fs.rename(target,moved);
  try{await page.goto(detail(f.withCv.application_id));await page.getByRole('button',{name:'Xem CV',exact:true}).click();await page.getByRole('alert').filter({hasText:'Chưa đọc được CV đã nộp.'}).waitFor();check(await page.getByText('Ứng viên không nộp CV',{exact:true}).count()===0,'Missing stored file is an error, not no CV');}finally{await fs.rename(moved,target);}
  await page.getByRole('button',{name:'Xem CV',exact:true}).click();await page.locator('iframe').waitFor();check(true,'CV retry works after storage recovery');
  await page.setViewportSize({width:390,height:844});await page.goto(detail(f.noCv.application_id));await page.getByText('Ứng viên không nộp CV',{exact:true}).waitFor();check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal overflow on mobile');if(inspect)await inspect(page,'mobile-detail');
  await page.goto(base+'/employer/jobs');await page.getByRole('link',{name:'Xem ứng viên',exact:true}).first().waitFor();check(true,'Employer job cards link to candidate lists');
  await logout();await page.goto(list);await page.getByRole('heading',{name:'Đăng nhập',exact:true}).waitFor();await login(f.other);await page.getByRole('alert').filter({hasText:'Bạn không sở hữu tin tuyển dụng này.'}).waitFor();check(true,'Other NTD cannot list candidates');
  await page.goto(detail(f.withCv.application_id));await page.getByRole('alert').filter({hasText:'Bạn không có quyền xem đơn ứng tuyển này.'}).waitFor();check(await page.getByRole('button',{name:'Xem CV',exact:true}).count()===0,'Other NTD cannot see CV button or application');
  await logout();await page.goto(base+'/login');await login(f.admin);await page.goto(list);await page.getByRole('heading',{name:'Quản trị viên',exact:true}).waitFor();check(new URL(page.url()).pathname==='/admin','Admin route denied');
  await logout();await page.goto(base+'/login');await login(f.a);await page.goto(list);await page.getByRole('heading',{name:'Sinh viên',exact:true}).waitFor();check(new URL(page.url()).pathname==='/student','Student employer route denied');
  check(writes===0,'Read UI never calls decision/write API');check(errors.length===0,'No browser pageerror');
  return {passed:checks.length,checks,pageerrors:errors,mockApiResponses:0};
}
