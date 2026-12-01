// D06 browser acceptance uses real HTTP + PostgreSQL fixtures; no API mocks.
async (page,fixture,{inspect,db})=>{
  const checks=[],errors=[],{base,api}=fixture;
  const check=(name,pass)=>{if(!pass)throw Error(name);checks.push(name);};
  page.on('pageerror',e=>errors.push(e.message));
  const token=async role=>{
    const r=await fetch(api+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:fixture[role].email,password:fixture.password})});
    if(!r.ok)throw Error('Fixture login failed');return (await r.json()).data.access_token;
  };
  const ownerToken=await token('employer'),adminToken=await token('admin');
  async function call(path,auth,body,method='PATCH') {
    const r=await fetch(api+path,{method,headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body)}),payload=await r.json();
    if(!r.ok)throw Error(JSON.stringify(payload));return payload.data;
  }
  const make=async name=>call('/api/jobs',ownerToken,{title:fixture.prefix+' '+name,description:'Mô tả ban đầu',work_time:'Ca đêm theo lịch',category_id:fixture.activeCategory.category_id,salary_min:'25000.10',salary_max:'30000.20',salary_unit:'HOUR',...fixture.location,location_detail:'Địa điểm ban đầu',schedule_type:'WEEKLY',schedule_start_date:'2099-01-01',time_slots:[{day_of_week:7,start_time:'22:00',end_time:'02:00'}]},'POST');
  const moderate=(id,status='APPROVED')=>call('/api/admin/jobs/'+id+'/moderation',adminToken,{moderation_status:status,...(status==='REJECTED'?{moderation_reason:'Bổ sung mô tả công việc'}:{})});
  const j=await make('D06 sửa nội dung');await moderate(j.job_id);
  const edit='/employer/jobs/'+j.job_id+'/edit',url=id=>base+'/employer/jobs/'+id+'/edit';
  async function open(id=j.job_id) {await page.goto(url(id));await page.getByLabel('Tiêu đề *',{exact:true}).waitFor();}
  const save=()=>page.getByRole('button',{name:'Lưu tin và gửi kiểm duyệt',exact:true});
  const title=()=>page.getByLabel('Tiêu đề *',{exact:true});
  const salaryMin=()=>page.getByLabel('Lương tối thiểu (VND) *',{exact:true});
  const salaryMax=()=>page.getByLabel('Lương tối đa (VND) *',{exact:true});
  const stored=async id=>(await db.query('SELECT * FROM job_posts WHERE job_id=$1',[id])).rows[0];
  const slotIds=async id=>(await db.query('SELECT job_slot_id FROM job_time_slots WHERE job_id=$1 ORDER BY job_slot_id',[id])).rows;
  const saved=()=>page.getByRole('heading',{name:'Đã lưu tin · Chờ kiểm duyệt',exact:true}).waitFor();
  await page.goto(base+edit);await page.waitForURL(/\/login/);
  await page.getByLabel('Email',{exact:true}).fill(fixture.employer.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(fixture.password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+edit);await title().waitFor();
  check('Login return-to refetches current content and schedule',await title().inputValue()===j.title && await salaryMin().inputValue()==='25000.10' && await page.getByLabel('Bắt đầu ca 1',{exact:true}).inputValue()==='22:00');
  check('Reapproval effect shown before save',(await page.locator('.employer-job-notice').innerText()).includes('ẩn tin công khai'));
  const before=await slotIds(j.job_id);
  await save().click();await page.getByRole('alert').waitFor();check('No-change submit explains without sending PATCH',(await page.getByRole('alert').innerText()).includes('chưa thay đổi'));
  await title().fill('Tiêu đề D06 đã sửa');await page.getByLabel('Mô tả công việc *',{exact:true}).fill('Nội dung mới\nGiữ dòng thứ hai');await salaryMin().fill('35000');await salaryMax().fill('45000');await page.getByLabel('Đơn vị lương *',{exact:true}).selectOption('SHIFT');
  await page.getByLabel('Mô tả thời gian làm việc *',{exact:true}).fill('Mô tả ca mới');await page.getByLabel('Địa chỉ cụ thể *',{exact:true}).fill('Địa điểm mới');
  if(inspect)await inspect(page,'edit-desktop');
  await page.setViewportSize({width:390,height:844});check('Content editor fits mobile',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(inspect)await inspect(page,'edit-mobile');
  let sent;const capture=request=>{if(request.method()==='PATCH' && request.url().endsWith('/api/jobs/'+j.job_id))sent=request.postDataJSON();};page.on('request',capture);
  await save().click();await saved();page.off('request',capture);
  let row=await stored(j.job_id);check('Content persisted, moderation metadata cleared, lifecycle preserved',row.title==='Tiêu đề D06 đã sửa' && row.salary_min==='35000.00' && row.salary_max==='45000.00' && row.salary_unit==='SHIFT' && row.moderation_status==='PENDING' && row.moderated_at===null && row.moderated_by===null && row.status==='RECRUITING');
  check('Content-only payload omits unchanged schedule/location and DTO metadata',sent.title===row.title && !('time_slots' in sent) && !('province_code' in sent) && !('employer' in sent) && !('moderation_status' in sent));
  check('Content-only update preserves slot IDs',JSON.stringify(await slotIds(j.job_id))===JSON.stringify(before));
  check('Edited approved job hidden publicly',(await fetch(api+'/api/jobs/'+j.job_id)).status===404);
  check('Saved form disabled against duplicate submit',await title().isDisabled() && await save().isDisabled());
  await open();check('Reload shows saved values',await title().inputValue()===row.title && await salaryMax().inputValue()==='45000.00');
  await salaryMin().fill('50000');await title().fill('Bản nhập giữ sau lỗi');await save().click();await page.getByRole('alert').waitFor();check('Merged salary validation keeps entered content',await title().inputValue()==='Bản nhập giữ sau lỗi' && await salaryMin().inputValue()==='50000' && (await stored(j.job_id)).title===row.title);
  await salaryMin().fill('35000');await save().click();await saved();check('Correction retries successfully',(await stored(j.job_id)).title==='Bản nhập giữ sau lỗi');
  await moderate(j.job_id,'REJECTED');await open();check('Rejected reason visible in editor',(await page.locator('.employer-job-reason').innerText()).includes('Bổ sung mô tả'));
  await title().fill('Sửa sau từ chối');await page.getByLabel('Loại lịch',{exact:true}).selectOption('ONE_TIME');await page.getByLabel('Bắt đầu ca 1',{exact:true}).fill('2099-01-04T22:00');await page.getByLabel('Kết thúc ca 1',{exact:true}).fill('2099-01-05T02:00');await save().click();await saved();
  row=await stored(j.job_id);check('Combined content/schedule edit resets rejected result',row.title==='Sửa sau từ chối' && row.schedule_type==='ONE_TIME' && row.moderation_status==='PENDING' && row.moderation_reason===null && row.status==='RECRUITING');
  check('Successful resubmission removes old rejection reason from editor',await page.locator('.employer-job-reason').count()===0);
  await moderate(j.job_id);check('Admin reapproval makes edited detail public',(await fetch(api+'/api/jobs/'+j.job_id)).status===200);
  await open();const second=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active AND province_code<>$1 ORDER BY ward_code LIMIT 1',[fixture.location.province_code])).rows[0];
  await page.getByLabel('Tỉnh/thành phố',{exact:true}).selectOption(second.province_code);check('Changing province clears ward',await page.getByLabel('Phường/xã/đặc khu',{exact:true}).inputValue()==='');
  await page.getByLabel('Phường/xã/đặc khu',{exact:true}).locator(`option[value="${second.ward_code}"]`).waitFor({state:'attached'});await page.getByLabel('Phường/xã/đặc khu',{exact:true}).selectOption(second.ward_code);await save().click();await saved();row=await stored(j.job_id);check('Location pair and server-derived city persisted',row.province_code===second.province_code && row.ward_code===second.ward_code && row.city===(await db.query('SELECT name FROM administrative_provinces WHERE province_code=$1',[second.province_code])).rows[0].name);
  // Keep legacy fields without forcing a category, location, or schedule upgrade.
  const legacy=(await db.query("SELECT job_id FROM job_posts WHERE employer_id=$1 AND schedule_type IS NULL AND status='RECRUITING' ORDER BY job_id LIMIT 1",[fixture.employer.user_id])).rows[0];
  await open(legacy.job_id);await title().fill('Legacy chỉ sửa nội dung');await save().click();await saved();const old=await stored(legacy.job_id);
  check('Legacy content save retains inactive category, null codes and empty schedule',old.category_id===fixture.inactiveCategory.category_id && old.province_code===null && old.ward_code===null && old.schedule_type===null && (await slotIds(legacy.job_id)).length===0);
  await open(legacy.job_id);await page.getByLabel('Ngành nghề *',{exact:true}).locator(`option[value="${fixture.activeCategory.category_id}"]`).waitFor({state:'attached'});await page.getByLabel('Ngành nghề *',{exact:true}).selectOption(fixture.activeCategory.category_id);await save().click();await saved();check('Legacy can change to active category without other upgrades',(await stored(legacy.job_id)).category_id===fixture.activeCategory.category_id);
  const stale=await make('D06 ngành mới ngừng dùng'),newCategory=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING category_id',[fixture.prefix+' D06 ngành mới'])).rows[0];
  await open(stale.job_id);const category=page.getByLabel('Ngành nghề *',{exact:true});await category.locator(`option[value="${newCategory.category_id}"]`).waitFor({state:'attached'});await category.selectOption(newCategory.category_id);await title().fill('Bản nhập ngành cũ');
  await call('/api/admin/job-categories/'+newCategory.category_id,adminToken,{is_active:false});await save().click();await page.getByRole('alert').waitFor();
  check('New inactive category is rejected without losing draft',await title().inputValue()==='Bản nhập ngành cũ' && await category.inputValue()===newCategory.category_id && (await stored(stale.job_id)).category_id===fixture.activeCategory.category_id);
  await page.getByRole('button',{name:'Tải lại ngành nghề',exact:true}).click();await category.getByRole('option',{name:'Ngành nghề không còn khả dụng',exact:true}).waitFor({state:'attached'});
  check('Refreshing catalog retains unavailable new selection without silent replacement',await category.inputValue()===newCategory.category_id && await category.getByRole('option',{name:'Ngành nghề không còn khả dụng',exact:true}).isDisabled());
  await category.selectOption(fixture.activeCategory.category_id);await save().click();await saved();check('Restoring original category allows content correction',(await stored(stale.job_id)).title==='Bản nhập ngành cũ');
  // Insert historical application only into the isolated DB fixture.
  await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'D06 fixture') ON CONFLICT DO NOTHING",[fixture.student.user_id]);
  const addApplication=async id=>{
    const a=(await db.query("INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,status,decided_at) VALUES($1,$2,$3,'fixture.pdf','application/pdf',12,'REJECTED',clock_timestamp()) RETURNING application_id",[id,fixture.student.user_id,'d06-browser-'+id])).rows[0];
    await db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) SELECT $1,job_slot_id FROM job_time_slots WHERE job_id=$2',[a.application_id,id]);
  };
  await addApplication(j.job_id);await open();await page.getByText('Không thể sửa nội dung hoặc lịch ca của tin này.',{exact:false}).waitFor();
  check('Rejected application disables all content, location and schedule controls on load',await title().isDisabled() && await salaryMax().isDisabled() && await page.getByLabel('Tỉnh/thành phố',{exact:true}).isDisabled() && await page.getByLabel('Loại lịch',{exact:true}).isDisabled() && await save().isDisabled());
  if(inspect)await inspect(page,'edit-locked-mobile');
  const race=await make('D06 đơn xuất hiện sau tải');await open(race.job_id);await title().fill('Nội dung giữ sau 409');await addApplication(race.job_id);await save().click();await page.getByRole('alert').waitFor();
  check('Application after load returns 409, retains draft and locks full form',await title().inputValue()==='Nội dung giữ sau 409' && await title().isDisabled() && await save().isDisabled() && (await stored(race.job_id)).title===race.title);
  const terminal=await make('D06 terminal');await db.query("UPDATE job_posts SET status='CANCELLED',cancelled_at=clock_timestamp() WHERE job_id=$1",[terminal.job_id]);await page.goto(url(terminal.job_id));await page.getByText('Tin không còn đang tuyển, không thể sửa nội dung hoặc lịch ca.').waitFor();check('Terminal job has no edit form',await page.locator('form.employer-job-form').count()===0);
  // Another ACTIVE employer's public job is readable but must have no edit form.
  const other=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD','EMPLOYER') RETURNING user_id",['d06-other-'+Date.now()+'@example.invalid'])).rows[0];await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D06 other')",[other.user_id]);
  const foreign=await make('D06 owner khác');await moderate(foreign.job_id);await db.query('UPDATE job_posts SET employer_id=$2 WHERE job_id=$1',[foreign.job_id,other.user_id]);await page.goto(url(foreign.job_id));await page.getByRole('alert').waitFor();check('Public foreign job cannot render editable form',await page.locator('form.employer-job-form').count()===0 && (await page.getByRole('alert').innerText()).includes('của mình'));
  check('No browser runtime errors',errors.length===0);return {passed:checks.length,checks,uiMocks:[]};
}
