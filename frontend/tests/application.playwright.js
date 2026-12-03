async function run(page,{base,api,fixture:f,password,pdf},{inspect}={}) {
  let passed=0,posts=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST' && /\/applications$/.test(r.url()))posts++;});
  const check=(value,message)=>{if(!value)throw Error(message);passed++;};
  const row=async id=>(await f.db.query('SELECT * FROM applications WHERE student_id=$1 AND job_id=$2',[f.a.user_id,id])).rows[0];
  async function login(actor) {await page.getByLabel('Email',{exact:true}).fill(actor.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();}
  async function signOut() {await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();}
  const confirmation=()=>page.getByRole('checkbox',{name:/Tôi xác nhận/});
  const send=()=>page.getByRole('button',{name:'Gửi đơn ứng tuyển',exact:true});
  const choices=()=>page.locator('.application-slots input[type=checkbox]');
  await page.goto(base+'/jobs/'+f.ids.all);await page.getByRole('link',{name:'Đăng nhập để ứng tuyển →',exact:true}).click();
  check(new URL(page.url()).searchParams.get('return_to')==='/jobs/'+f.ids.all,'Guest returns to the exact job');
  const register=page.getByRole('link',{name:'Đăng ký',exact:true});check((await register.getAttribute('href')).includes(encodeURIComponent('/jobs/'+f.ids.all)),'Registration preserves return-to');
  await login(f.a);await page.waitForURL(base+'/jobs/'+f.ids.all);await page.getByRole('link',{name:'Chọn ca và ứng tuyển →',exact:true}).waitFor();check(posts===0,'Login never auto-submits');
  await page.getByRole('link',{name:'Chọn ca và ứng tuyển →',exact:true}).click();await choices().first().waitFor();check(await send().isDisabled(),'Confirmation and slot required');
  check(await choices().first().isEnabled(),'No availability does not block slot selection');
  await choices().first().check();await confirmation().check();
  if(inspect)await inspect(page,'desktop');
  await send().dblclick();await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).waitFor();
  if(inspect)await inspect(page,'success');
  const noCv=await row(f.ids.all);check(noCv && noCv.cv_storage_key===null && noCv.cv_size_bytes===null,'Real SQL no-CV application');check(posts===1,'Double click creates exactly one request');
  check((await f.db.query('SELECT count(*) FROM application_selected_slots WHERE application_id=$1',[noCv.application_id])).rows[0].count==='1','Partial ALL persisted exactly one slot');
  await page.reload();await choices().first().waitFor();await choices().first().check();await confirmation().check();await send().click();await page.getByRole('alert').filter({hasText:'Bạn đã ứng tuyển tin này.'}).waitFor();check(await send().isDisabled(),'Duplicate retry is stopped');
  await f.db.query("INSERT INTO student_availability_slots(student_id,day_of_week,start_time,end_time) VALUES($1,2,'08:00','09:00')",[f.a.user_id]);
  await page.goto(base+'/jobs/'+f.ids.once+'/apply');await choices().first().waitFor();check(await choices().first().isDisabled(),'Past ONE_TIME disabled');await choices().last().check();await page.getByText('Ca đã chọn không khớp trọn lịch rảnh',{exact:false}).waitFor();check(await page.getByText('Ca đã chọn không khớp trọn lịch rảnh',{exact:false}).isVisible(),'Nonmatching schedule warns');
  await page.getByLabel('Có thể bỏ qua CV',{exact:false}).setInputFiles({name:'cv.pdf',mimeType:'application/pdf',buffer:pdf});await confirmation().check();await send().click();await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).waitFor();
  const withCv=await row(f.ids.once);check(withCv.cv_size_bytes===pdf.length && withCv.cv_mime_type==='application/pdf','PDF metadata in real SQL');const fs=await import('node:fs/promises'),path=await import('node:path');check((await fs.readFile(path.join(f.root,withCv.cv_storage_key))).equals(pdf),'Private CV exact bytes');
  await page.goto(base+'/jobs/'+f.ids.night+'/apply');await choices().first().waitFor();
  await page.getByLabel('Có thể bỏ qua CV',{exact:false}).setInputFiles({name:'empty.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(0)});await page.getByRole('alert').filter({hasText:'CV không được rỗng.'}).waitFor();check(!await row(f.ids.night),'Empty file never posts');
  await page.getByLabel('Có thể bỏ qua CV',{exact:false}).setInputFiles({name:'fake.pdf',mimeType:'application/pdf',buffer:Buffer.from('fake PDF')});await choices().first().check();await confirmation().check();await send().click();await page.getByRole('alert').filter({hasText:'CV phải có định dạng'}).waitFor();check(!await row(f.ids.night),'Signature rejected by real backend');
  await page.getByRole('button',{name:'Bỏ CV',exact:true}).click();await page.getByLabel('Có thể bỏ qua CV',{exact:false}).setInputFiles({name:'cv.pdf',mimeType:'application/pdf',buffer:pdf});await page.getByRole('button',{name:'Bỏ CV',exact:true}).click();check(await page.locator('#cv').inputValue()==='','Removing CV clears browser file');
  await confirmation().check();await send().click();await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).waitFor();check((await row(f.ids.night)).cv_storage_key===null,'Retry without CV explicitly succeeds');
  const start=Date.now()+4000,timeJob=await f.job('D08 Browser time boundary',{type:'ONE_TIME',slots:[{start_at:new Date(start),end_at:new Date(start+3600000)},{start_at:new Date(start+86400000),end_at:new Date(start+90000000)}]});
  await page.goto(base+'/jobs/'+timeJob+'/apply');await choices().first().waitFor();await choices().first().check();await page.getByLabel('Có thể bỏ qua CV',{exact:false}).setInputFiles({name:'cv.pdf',mimeType:'application/pdf',buffer:pdf});await confirmation().check();
  await page.getByRole('alert').filter({hasText:'Có ca vừa hết giờ đăng ký.'}).waitFor();check(await send().isDisabled() && await choices().first().isDisabled(),'Selected shift expires while form is open');check(!await row(timeJob),'Time passing never auto-submits');
  await page.getByRole('button',{name:'Tải lại tin và ca',exact:true}).click();await choices().first().waitFor();check(await choices().first().isDisabled() && await page.locator('#cv').inputValue()==='','Re-fetch resets stale selection and file');await choices().last().check();await confirmation().check();await send().click();await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).waitFor();check((await row(timeJob)).cv_storage_key===null,'Explicit retry selects only a future shift');
  let releaseAvailability,availabilityStarted,availabilityFinished;
  const held=new Promise(resolve=>{releaseAvailability=resolve;}),started=new Promise(resolve=>{availabilityStarted=resolve;}),finished=new Promise(resolve=>{availabilityFinished=resolve;});
  const availabilityUrl=api+'/api/student/availability';
  const holdAvailability=async route=>{try{const response=await route.fetch();availabilityStarted();await held;await route.fulfill({response});}finally{availabilityFinished();}};
  await page.route(availabilityUrl,holdAvailability);
  try {
    await page.goto(base+'/jobs/'+f.ids.any+'/apply');await started;
    await choices().first().waitFor({timeout:2000});check(true,'Job form opens while real availability response is held');
    await choices().first().check();await confirmation().check();await send().click();await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).waitFor();check((await row(f.ids.any)).status==='PENDING','Application succeeds without waiting for availability');
    const delivered=page.waitForResponse(availabilityUrl);releaseAvailability();await (await delivered).finished();check(await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).isVisible(),'Late availability never resets submitted result');
  } finally {releaseAvailability();await finished;await page.unroute(availabilityUrl,holdAvailability);}
  await f.db.query('DELETE FROM student_availability_slots WHERE student_id=$1',[f.a.user_id]);await f.db.query("INSERT INTO student_availability_slots(student_id,day_of_week,start_time,end_time) VALUES($1,1,'07:00','11:00')",[f.a.user_id]);
  await page.goto(base+'/jobs/'+f.ids.all+'/apply');await choices().first().waitFor();await choices().first().check();await page.getByText('Lịch rảnh của bạn chưa khớp tất cả ca của tin.',{exact:false}).waitFor();check(await page.getByText('Ca đã chọn không khớp trọn lịch rảnh',{exact:false}).count()===0,'ALL warning distinguishes unselected mismatching shifts');
  await page.setViewportSize({width:390,height:844});await page.goto(base+'/jobs/'+f.ids.legacy+'/apply');await page.getByText('Tin cũ chưa có lịch ca cấu trúc.',{exact:false}).waitFor();check(await choices().count()===0,'Legacy has no inferred slots');check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile no horizontal overflow');
  if(inspect)await inspect(page,'mobile');
  await confirmation().check();await send().click();await page.getByRole('heading',{name:'Đã gửi đơn ứng tuyển',exact:true}).waitFor();check((await row(f.ids.legacy)).cv_storage_key===null,'Legacy/no-CV submitted from mobile');
  await signOut();await page.goto(base+'/jobs/'+f.ids.day+'/apply');await page.waitForURL(/\/login\?/);check(new URL(page.url()).searchParams.get('return_to').endsWith('/apply'),'Direct form return-to');
  await f.db.query("UPDATE job_posts SET status='FILLED' WHERE job_id=$1",[f.ids.day]);await login(f.a);await page.getByText('Tin hiện không còn nhận đơn ứng tuyển.',{exact:true}).waitFor();check(await send().count()===0,'State re-fetched after login');
  await signOut();await page.goto(base+'/jobs/'+f.ids.any+'/apply');await page.waitForURL(/\/login\?/);await login(f.owner);await page.waitForURL(base+'/employer/jobs');check(await choices().count()===0,'Wrong role never opens form');
  check(errors.length===0,JSON.stringify(errors));return {passed,apiMocks:0,pageErrors:errors.length};
}
