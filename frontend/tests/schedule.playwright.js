// All interactions use real HTTP/PostgreSQL fixture data. No API mocks.
async (page,fixture,{inspect,db})=>{
  const checks=[],errors=[],{base}=fixture;
  const creationMessage=fixture.demoAutoApprove?'Tạo tin thành công, tin đã được duyệt':'Tạo tin thành công, chờ kiểm duyệt';
  const check=(name,pass)=>{if(!pass)throw Error(name);checks.push(name);};
  page.on('pageerror',e=>errors.push(e.message));
  async function login(returnTo) {
    await page.goto(base+'/login?'+new URLSearchParams({return_to:returnTo}));await page.getByLabel('Email',{exact:true}).fill(fixture.employer.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(fixture.password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+returnTo);
  }
  async function fillContent(title) {
    await page.getByLabel('Tiêu đề *',{exact:true}).fill(title);await page.getByLabel('Mô tả công việc *',{exact:true}).fill('D07A kiểm thử trình duyệt');
    const category=page.getByLabel('Ngành nghề *',{exact:true});await category.locator(`option[value="${fixture.activeCategory.category_id}"]`).waitFor({state:'attached'});await category.selectOption(fixture.activeCategory.category_id);
    await page.getByLabel('Lương tối thiểu (VND) *',{exact:true}).fill('25000.10');await page.getByLabel('Lương tối đa (VND) *',{exact:true}).fill('30000.20');
    const province=page.getByLabel('Tỉnh/thành phố',{exact:true}),ward=page.getByLabel('Phường/xã/đặc khu',{exact:true});await province.selectOption(fixture.location.province_code);await ward.locator(`option[value="${fixture.location.ward_code}"]`).waitFor({state:'attached'});await ward.selectOption(fixture.location.ward_code);
    await page.getByLabel('Địa chỉ cụ thể *',{exact:true}).fill('Địa điểm fixture');await page.getByLabel('Mô tả thời gian làm việc *',{exact:true}).fill('Ca đêm theo lịch');
  }
  const title=fixture.prefix+' D07A weekly';
  await page.goto(base+'/employer/jobs/new');await page.waitForURL(/\/login/);await login('/employer/jobs/new');await fillContent(title);
  check('Browser can read server Date across origins',await page.evaluate(async api=>Number.isFinite(Date.parse((await fetch(api+'/api/jobs/1')).headers.get('Date'))),fixture.api));
  await page.getByLabel('Ngày bắt đầu hiệu lực',{exact:true}).fill('2099-01-01');await page.getByLabel('Thứ ca 1',{exact:true}).selectOption('7');await page.getByLabel('Bắt đầu ca 1',{exact:true}).fill('22:00');await page.getByLabel('Kết thúc ca 1',{exact:true}).fill('02:00');
  check('Sunday overnight next Monday is explicit',(await page.locator('.schedule-slot').innerText()).includes('Thứ Hai'));
  await page.getByLabel('Yêu cầu gợi ý lịch rảnh',{exact:true}).selectOption('ALL');await page.getByRole('button',{name:/Thêm ca/}).click();await page.getByLabel('Bắt đầu ca 2',{exact:true}).fill('02:00');await page.getByLabel('Kết thúc ca 2',{exact:true}).fill('03:00');
  for(const width of [360,731,1190,1440]) {
    await page.setViewportSize({width,height:900});
    check('Create form spans centered content at '+width,await page.evaluate(()=>{const a=document.querySelector('main').getBoundingClientRect(),b=document.querySelector('.employer-job-form').getBoundingClientRect();return Math.abs(a.left-b.left)<2 && Math.abs(a.width-b.width)<2 && document.documentElement.scrollWidth<=innerWidth;}));
    check('Remove slot has clear gap below fields at '+width,await page.locator('.schedule-slot').evaluateAll(slots=>slots.every(slot=>{const f=slot.querySelector('.schedule-slot-fields').getBoundingClientRect(),b=slot.querySelector('.schedule-slot-actions button').getBoundingClientRect();return b.top-f.bottom>=15 && b.left>=0 && b.right<=innerWidth;})));
  }
  await page.setViewportSize({width:1440,height:1000});
  if(inspect)await inspect(page,'schedule-desktop');await page.setViewportSize({width:390,height:844});check('Weekly mobile no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(inspect)await inspect(page,'schedule-mobile');
  check('Creation success is absent before saving',await page.locator('.job-save-success').count()===0);
  await page.getByRole('button',{name:'Tạo tin',exact:true}).click();await page.getByRole('heading',{name:creationMessage,exact:true}).waitFor();
  check('One creation success message is focused and visible',await page.locator('.job-save-success[role=status]').count()===1 && await page.locator('.job-save-success').evaluate(e=>{const h=e.querySelector('h2').getBoundingClientRect();return document.activeElement===e && h.top>=0 && h.bottom<=innerHeight;}));
  check('Successful creation disables duplicate submission',await page.getByRole('button',{name:'Tạo tin',exact:true}).isDisabled());
  await page.waitForURL(base+'/employer/jobs');await page.locator('.employer-job-pagination').waitFor();
  check('Successful creation redirects to management with its notice',await page.getByRole('heading',{name:'Tin tuyển dụng của tôi',exact:true}).isVisible() && await page.getByRole('status').filter({hasText:creationMessage}).isVisible() && await page.getByRole('heading',{name:title,exact:true}).isVisible());
  await page.reload();await page.locator('.employer-job-pagination').waitFor();
  check('Creation notice is consumed rather than replayed on reload',await page.getByRole('status').filter({hasText:creationMessage}).count()===0);
  let j=(await db.query('SELECT * FROM job_posts WHERE employer_id=$1 AND title=$2',[fixture.employer.user_id,title])).rows[0];
  check('Weekly persisted correct moderation/recruiting with ALL and no end date',j.status==='RECRUITING' && j.moderation_status===(fixture.demoAutoApprove?'APPROVED':'PENDING') && j.schedule_mode==='ALL' && j.schedule_end_date===null);
  if(fixture.demoAutoApprove) {
    const response=await page.request.get(fixture.api+'/api/jobs/'+j.job_id);
    check('Demo new job is public immediately without manual moderation',response.status()===200 && (await response.json()).data.moderation_status==='APPROVED');
  }
  check('Exactly 2 logical slots including unsplit Sunday overnight',(await db.query('SELECT * FROM job_time_slots WHERE job_id=$1',[j.job_id])).rowCount===2);
  await page.goto(base+'/jobs/'+j.job_id);await page.getByRole('heading',{name:title,exact:true}).waitFor();check('Owner API-10 renders weekly and ALL',(await page.locator('.schedule-period').innerText()).includes('Không giới hạn')&&(await page.locator('.detail-content').innerText()).includes('ALL'));
  const edit='/employer/jobs/'+j.job_id+'/edit';await page.goto(base+edit);await page.getByRole('button',{name:'Lưu tin và gửi kiểm duyệt',exact:true}).waitFor();
  await page.getByLabel('Loại lịch',{exact:true}).selectOption('ONE_TIME');await page.getByLabel('Bắt đầu ca 1',{exact:true}).fill('2099-01-04T22:00');await page.getByLabel('Kết thúc ca 1',{exact:true}).fill('2099-01-05T02:00');
  await page.getByRole('button',{name:'Lưu tin và gửi kiểm duyệt',exact:true}).click();await page.getByRole('heading',{name:'Đã lưu tin · Chờ kiểm duyệt',exact:true}).waitFor();
  const slots=(await db.query('SELECT * FROM job_time_slots WHERE job_id=$1',[j.job_id])).rows;
  check('Real PATCH replaces weekly with ONE_TIME night in UTC',slots.length===1 && slots[0].day_of_week===null && slots[0].start_at.toISOString()==='2099-01-04T15:00:00.000Z' && slots[0].end_at.toISOString()==='2099-01-04T19:00:00.000Z');
  await page.goto(base+edit);await page.getByLabel('Bắt đầu ca 1',{exact:true}).waitFor();check('Reload uses Vietnam time independent of browser timezone',await page.getByLabel('Bắt đầu ca 1',{exact:true}).inputValue()==='2099-01-04T22:00');
  await page.getByRole('button',{name:/Thêm ca/}).click();await page.getByLabel('Bắt đầu ca 2',{exact:true}).fill('2099-01-05T01:00');await page.getByLabel('Kết thúc ca 2',{exact:true}).fill('2099-01-05T03:00');await page.getByRole('button',{name:'Lưu tin và gửi kiểm duyệt',exact:true}).click();await page.getByRole('alert').waitFor();
  check('Real overlap rejection preserves edits and DB slots',await page.getByLabel('Bắt đầu ca 2',{exact:true}).inputValue()==='2099-01-05T01:00' && (await db.query('SELECT * FROM job_time_slots WHERE job_id=$1',[j.job_id])).rowCount===1);
  await page.getByRole('button',{name:'Xóa ca 2',exact:true}).click();await page.getByRole('button',{name:/Thêm ca/}).click();await page.getByLabel('Bắt đầu ca 2',{exact:true}).fill('2099-01-06T08:00');await page.getByLabel('Kết thúc ca 2',{exact:true}).fill('2099-01-06T12:00');await page.getByRole('button',{name:'Lưu tin và gửi kiểm duyệt',exact:true}).click();await page.getByRole('heading',{name:'Đã lưu tin · Chờ kiểm duyệt',exact:true}).waitFor();
  check('Correcting invalid slot succeeds with full replacement',(await db.query('SELECT * FROM job_time_slots WHERE job_id=$1',[j.job_id])).rowCount===2);
  // Existing slot stays visible after it starts, with a future slot still present.
  await db.query("UPDATE job_time_slots SET start_at='2000-01-01T15:00:00Z',end_at='2000-01-01T19:00:00Z' WHERE job_slot_id=(SELECT min(job_slot_id) FROM job_time_slots WHERE job_id=$1)",[j.job_id]);
  await page.goto(base+'/jobs/'+j.job_id);await page.locator('.slot-started').waitFor();check('Started slot remains visible and marked unavailable',await page.locator('.slot-started').count()===1 && await page.locator('.slot-list li').count()===2 && (await page.locator('.slot-started').innerText()).includes('Không nhận thêm đơn'));
  if(inspect)await inspect(page,'detail-started-mobile');
  // Add an actual rejected application to verify the form is locked on load.
  await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'Fixture D07A') ON CONFLICT DO NOTHING",[fixture.student.user_id]);
  await db.query("INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,status,decided_at) VALUES($1,$2,$3,'fixture.pdf','application/pdf',12,'REJECTED',now())",[j.job_id,fixture.student.user_id,'D07A-browser-'+j.job_id]);
  await page.goto(base+edit);await page.getByText('Không thể sửa nội dung hoặc lịch ca của tin này.',{exact:false}).waitFor();check('Rejected application disables schedule form immediately',await page.getByLabel('Loại lịch',{exact:true}).isDisabled() && await page.getByRole('button',{name:'Lưu tin và gửi kiểm duyệt',exact:true}).isDisabled());
  await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await login(edit);check('Edit return-to re-fetches and keeps lock',await page.getByLabel('Loại lịch',{exact:true}).isDisabled());
  await page.goto(base+'/employer/jobs/new');await page.getByLabel('Loại lịch',{exact:true}).selectOption('ONE_TIME');for(let i=1;i<21;i++)await page.getByRole('button',{name:/Thêm ca/}).click();check('21 logical slot cap enforced in editor',await page.locator('.schedule-slot').count()===21 && await page.getByRole('button',{name:/Thêm ca/}).isDisabled());
  await page.getByRole('button',{name:'Xóa ca 21',exact:true}).click();
  check('Remove slot action still removes exactly one slot',await page.locator('.schedule-slot').count()===20 && await page.getByRole('button',{name:/Thêm ca/}).isEnabled());
  check('No browser runtime errors',errors.length===0);return {passed:checks.length,checks,uiMocks:[]};
}
