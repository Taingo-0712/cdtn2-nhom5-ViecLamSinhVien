// Real Edge + HTTP + PostgreSQL, except the four explicitly labeled UI mocks.
async (page,fixture,{inspect,db})=>{
  const {base,api,prefix}=fixture,checks=[],errors=[];
  const check=(name,pass)=>{if(!pass)throw Error(name);checks.push(name);};
  page.on('pageerror',e=>errors.push(e.message));
  const loaded=()=>page.locator('.employer-job-pagination').waitFor();
  async function login(user,returnTo='/'+user.role.toLowerCase()) {
    await page.goto(base+'/login'+(returnTo?'?'+new URLSearchParams({return_to:returnTo}):''));await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(fixture.password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+(returnTo || '/'+user.role.toLowerCase()));
  }
  const logout=async()=>{await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();};
  await page.goto(base+'/employer/jobs/new');await page.waitForURL(/\/login\?/);check('Guest redirected with internal return-to',new URL(page.url()).searchParams.get('return_to')==='/employer/jobs/new');
  await login(fixture.employer,'/employer/jobs/new');await page.getByRole('heading',{name:'Tạo tin tuyển dụng',exact:true}).waitFor();
  check('Employer return-to opens create form',true);
  const category=page.getByLabel('Ngành nghề *',{exact:true});await category.locator('option').filter({hasText:fixture.activeCategory.name}).waitFor({state:'attached'});
  check('Real active selector includes category',await category.locator(`option[value="${fixture.activeCategory.category_id}"]`).count()===1);
  check('Real inactive category excluded',await category.locator(`option[value="${fixture.inactiveCategory.category_id}"]`).count()===0);
  await page.getByLabel('Tiêu đề *',{exact:true}).fill('Tiêu đề bản nháp trong trang');await page.getByLabel('Mô tả công việc *',{exact:true}).fill('Mô tả');await category.selectOption(fixture.activeCategory.category_id);
  await page.getByLabel('Lương tối thiểu (VND) *',{exact:true}).fill('25000.10');await page.getByLabel('Lương tối đa (VND) *',{exact:true}).fill('30000.20');
  check('Decimal input retains precision',await page.getByLabel('Lương tối thiểu (VND) *',{exact:true}).inputValue()==='25000.10');
  await page.getByLabel('Tỉnh/thành phố',{exact:true}).selectOption(fixture.location.province_code);
  await page.getByLabel('Phường/xã/đặc khu',{exact:true}).selectOption(fixture.location.ward_code);
  check('Real province/ward selection preserves code',await page.getByLabel('Phường/xã/đặc khu',{exact:true}).inputValue()===fixture.location.ward_code);
  const options=await page.getByLabel('Tỉnh/thành phố',{exact:true}).locator('option').evaluateAll(items=>items.map(x=>x.value).filter(Boolean));
  await page.getByLabel('Tỉnh/thành phố',{exact:true}).selectOption(options.find(x=>x!==fixture.location.province_code));
  check('Changing province clears ward',await page.getByLabel('Phường/xã/đặc khu',{exact:true}).inputValue()==='');
  check('D07A schedule editor and send available',await page.getByRole('button',{name:'Tạo tin',exact:true}).isEnabled() && await page.getByLabel('Loại lịch',{exact:true}).count()===1);
  check('No required workers field',await page.locator('[name="required_workers"]').count()===0);
  await db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[fixture.activeCategory.category_id]);
  await page.getByRole('button',{name:'Tải lại ngành nghề',exact:true}).click();await category.getByRole('option',{name:'Ngành nghề không còn khả dụng',exact:true}).waitFor({state:'attached'});
  check('Stale category not silently replaced',await category.inputValue()===fixture.activeCategory.category_id&&await category.getByRole('option',{name:'Ngành nghề không còn khả dụng',exact:true}).isDisabled());
  check('Content preserved after catalog reload',await page.getByLabel('Tiêu đề *',{exact:true}).inputValue()==='Tiêu đề bản nháp trong trang');
  await db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[fixture.activeCategory.category_id]);
  // UI-only category network error and empty catalog mocks.
  const categoryPattern='**/api/job-categories?*';
  await page.route(categoryPattern,r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Mock category error'}})}));
  await page.getByRole('button',{name:'Tải lại ngành nghề',exact:true}).click();await page.getByRole('button',{name:'Thử lại ngành nghề',exact:true}).waitFor();check('Mock category error offers retry',true);
  await page.unroute(categoryPattern);await page.getByRole('button',{name:'Thử lại ngành nghề',exact:true}).click();await category.locator(`option[value="${fixture.activeCategory.category_id}"]`).waitFor({state:'attached'});check('Category retry returns real data',true);
  await page.route(categoryPattern,r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:[]})}));await page.getByRole('button',{name:'Tải lại ngành nghề',exact:true}).click();await page.getByText('Không có ngành nghề đang hoạt động.',{exact:true}).waitFor();check('Mock empty category state',true);await page.unroute(categoryPattern);
  if(inspect)await inspect(page,'create-desktop');
  await page.setViewportSize({width:390,height:844});check('Create mobile no overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(inspect)await inspect(page,'create-mobile');
  await page.getByRole('navigation',{name:'Điều hướng phân cấp',exact:true}).getByRole('link',{name:'Quản lý tin tuyển dụng',exact:true}).click();await loaded();
  check('Real owner list paginated 20/23',await page.locator('.employer-job-card').count()===20&&(await page.locator('.employer-job-pagination').innerText()).includes('Trang 1 / 2'));
  check('Historical inactive category still visible',(await page.locator('.employer-job-list').innerText()).includes(fixture.inactiveCategory.name));
  check('Private moderation reason visible to owner',(await page.locator('.employer-job-list').innerText()).includes('Lý do từ chối fixture D05'));
  check('Separate lifecycle and moderation filters',await page.getByLabel('Trạng thái tuyển dụng',{exact:true}).locator('option').count()===6&&await page.getByLabel('Kiểm duyệt',{exact:true}).locator('option').count()===4);
  check('List mobile no overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(inspect)await inspect(page,'list-mobile');
  await page.setViewportSize({width:1366,height:900});if(inspect)await inspect(page,'list-desktop');
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();await loaded();check('Real page 2 has 3 remaining jobs',await page.locator('.employer-job-card').count()===3&&(await page.locator('.employer-job-pagination').innerText()).includes('Trang 2 / 2'));
  await page.getByLabel('Trạng thái tuyển dụng',{exact:true}).selectOption('CANCELLED');await loaded();check('Status filter resets page and retains cancelled history',(await page.locator('.employer-job-pagination').innerText()).includes('Trang 1 / 1')&&await page.locator('.employer-job-card').count()===4);
  await page.getByLabel('Kiểm duyệt',{exact:true}).selectOption('REJECTED');await loaded();check('Real AND filters return one cancelled/rejected job',await page.locator('.employer-job-card').count()===1&&(await page.locator('.employer-job-card').innerText()).includes('Đã hủy'));
  const pattern='**/api/employer/jobs?*';
  // UI-only list network error and delayed-response mocks.
  await page.route(pattern,r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{message:'Lỗi mạng fixture D05'}})}));await page.reload();await page.getByRole('alert').waitFor();check('Mock list error hides stale cards',await page.locator('.employer-job-card').count()===0);await page.unroute(pattern);await page.getByRole('button',{name:'Thử lại danh sách',exact:true}).click();await loaded();check('Retry restores real owner list',await page.locator('.employer-job-card').count()===20);
  await page.getByLabel('Trạng thái tuyển dụng',{exact:true}).selectOption('CANCELLED');await loaded();await page.getByLabel('Kiểm duyệt',{exact:true}).selectOption('REJECTED');await loaded();
  let lateStarted=false;
  await page.route(pattern,async route=>{if(new URL(route.request().url()).searchParams.get('status')==='RECRUITING'){lateStarted=true;const response=await route.fetch();await new Promise(resolve=>setTimeout(resolve,800));await route.fulfill({response}).catch(()=>{});}else await route.continue();});
  await page.getByLabel('Trạng thái tuyển dụng',{exact:true}).selectOption('RECRUITING');await page.waitForTimeout(100);check('Delayed request started',lateStarted);await page.getByLabel('Trạng thái tuyển dụng',{exact:true}).selectOption('CANCELLED');await loaded();await page.waitForTimeout(1000);check('Late response cannot overwrite latest filter',(await page.locator('.employer-job-card').innerText()).includes('Đã hủy'));await page.unroute(pattern);
  await page.goto(base+'/employer');await page.getByRole('link',{name:'Quản lý tin tuyển dụng →',exact:true}).click();await loaded();check('Employer account links to management',true);
  await logout();await login(fixture.student);await page.goto(base+'/employer/jobs');await page.waitForURL(base+'/student');check('Student cannot open employer list',true);await logout();await login(fixture.admin);await page.goto(base+'/employer/jobs/new');await page.waitForURL(base+'/admin');check('Admin cannot open create form',true);
  await logout();await login(fixture.employer);await db.query("UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason='Fixture D05',token_version=token_version+1 WHERE user_id=$1",[fixture.employer.user_id,fixture.admin.user_id]);await page.goto(base+'/employer/jobs');await page.waitForURL(/\/login/);check('Real locked employer session cleared on protected API',true);
  check('No browser runtime errors',errors.length===0);
  return {passed:checks.length,checks,uiMocks:['category error','category empty','list error','late list response']};
}
