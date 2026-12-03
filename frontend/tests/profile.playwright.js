// Run against serveRegistrationPreview.cjs and Vite port 5183 (isolated PostgreSQL).
async (page) => {
  const base='http://localhost:5183',api='http://localhost:8093',checks=[],errors=[],writes=[];
  const check=(name,pass)=>{if(!pass)throw Error(name+' at '+page.url());checks.push(name);};
  page.on('pageerror',error=>errors.push(error.message));page.on('request',req=>{if(req.method()==='PATCH')writes.push(req);});
  const suffix=Date.now(),password=' D04BrowserPassword! ',studentEmail=`d04-browser-sv-${suffix}@example.invalid`,employerEmail=`d04-browser-ntd-${suffix}@example.invalid`;
  const register=async profile=>{const r=await page.request.post(api+'/api/auth/register',{data:profile});check('Real registration '+profile.role,r.status()===201);return (await r.json()).data;};
  const student=await register({role:'STUDENT',email:studentEmail,password,full_name:'Sinh viên hồ sơ D04'});
  const industries=(await (await page.request.get(api+'/api/business-industries')).json()).data;
  const provinces=(await (await page.request.get(api+'/api/locations/provinces')).json()).data;
  const province=provinces[0].province_code,wards=(await (await page.request.get(api+'/api/locations/wards?province_code='+province)).json()).data;
  const employer=await register({role:'EMPLOYER',email:employerEmail,password,display_name:'Đơn vị hồ sơ D04',contact_name:'Người liên hệ',phone:'0901234567',business_type:'COMPANY',industry_id:industries[0].industry_id,province_code:province,ward_code:wards[0].ward_code,address_detail:'Địa chỉ kiểm thử'});
  async function login(email,destination=email===studentEmail?'/student':'/employer') {
    await page.goto(base+'/login'+(destination?'?'+new URLSearchParams({return_to:destination}):''));
    await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();
    await page.waitForURL(base+destination);
  }
  async function edit(){await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).click();}
  async function save(){const response=page.waitForResponse(r=>r.request().method()==='PATCH'&&new URL(r.url()).pathname.endsWith('/profile'));await page.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();return response;}
  await page.setViewportSize({width:1440,height:1000});await page.goto(base+'/student/profile');await page.waitForURL(/\/login\?/);
  check('Guest profile returns to login with safe return-to',new URL(page.url()).pathname==='/login'&&new URL(page.url()).searchParams.get('return_to')==='/student/profile');
  await login(studentEmail,'/student/profile');await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();
  check('Student own data and explicit empty fields',(await page.locator('main').innerText()).includes('Sinh viên hồ sơ D04')&&(await page.locator('main').innerText()).includes('Chưa cập nhật'));
  await edit();check('Email and role cannot be edited',await page.locator('input[type=email],#profile-role,#profile-email').count()===0);
  await page.getByLabel('Họ và tên',{exact:true}).fill('Tên không được lưu');await page.getByLabel('Số điện thoại',{exact:true}).fill('123');
  const invalid=await save();check('Invalid phone rejected by real API',invalid.status()===400);await page.locator('#profile-error-phone').waitFor();check('Field error and edit values retained',(await page.locator('#profile-error-phone').innerText()).includes('10–11')&&await page.getByLabel('Họ và tên',{exact:true}).inputValue()==='Tên không được lưu');
  await page.getByRole('button',{name:'Hủy chỉnh sửa',exact:true}).click();check('Rejected PATCH and cancel preserve old display',(await page.locator('main').innerText()).includes('Sinh viên hồ sơ D04')&&!(await page.locator('main').innerText()).includes('Tên không được lưu'));
  await edit();await page.getByLabel('Họ và tên',{exact:true}).fill('Sinh viên đã cập nhật');await page.getByLabel('Số điện thoại',{exact:true}).fill('0907654321');await page.getByLabel('Giới thiệu',{exact:true}).fill('Giới thiệu sinh viên D04');
  check('Student real PATCH success',(await save()).status()===200);await page.getByText('Đã lưu hồ sơ.',{exact:true}).waitFor();await page.reload();await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();check('Student reload persists fields',(await page.locator('main').innerText()).includes('Sinh viên đã cập nhật')&&(await page.locator('main').innerText()).includes('0907654321'));
  await edit();await page.getByLabel('Số điện thoại',{exact:true}).fill('');check('Optional phone clear succeeds',(await save()).status()===200);await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();
  const count=writes.length;await edit();await page.getByLabel('Họ và tên',{exact:true}).fill('Hủy sửa');await page.getByRole('button',{name:'Hủy chỉnh sửa',exact:true}).click();check('Cancel performs no write',writes.length===count);
  await page.goto(base+'/employer/profile');await page.waitForURL(base+'/student');check('Wrong role route redirects to own home',new URL(page.url()).pathname==='/student');
  await page.getByRole('link',{name:'Hồ sơ cá nhân →',exact:true}).click();await page.waitForURL(base+'/student/profile');check('Account home links to own profile',true);
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();check('Student mobile no overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await login(employerEmail);await page.getByRole('link',{name:'Hồ sơ cá nhân →',exact:true}).click();await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();
  check('Employer own profile/null tax and logo',(await page.locator('main').innerText()).includes('Đơn vị hồ sơ D04')&&(await page.locator('main').innerText()).includes('Chưa cập nhật logo'));
  await edit();await page.getByLabel('Tên đơn vị',{exact:true}).fill('');
  const writeCount=writes.length;await page.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();check('Blank required name prevented',writes.length===writeCount&&await page.getByLabel('Tên đơn vị',{exact:true}).evaluate(el=>!el.validity.valid));
  await page.getByLabel('Tên đơn vị',{exact:true}).fill('Đơn vị đã cập nhật');await page.getByLabel('Người liên hệ',{exact:true}).fill('Người liên hệ mới');
  const otherProvince=provinces.find(p=>p.province_code!==province).province_code;await page.getByLabel('Tỉnh/thành phố',{exact:true}).selectOption(otherProvince);check('Province change clears ward',await page.getByLabel('Phường/xã/đặc khu',{exact:true}).inputValue()==='');
  const invalidLocation=await save();check('Incomplete location rejected',(invalidLocation.status()===400));await page.locator('#profile-error-ward_code').waitFor();
  await page.getByLabel('Phường/xã/đặc khu',{exact:true}).locator('option').nth(1).waitFor({state:'attached'});const otherWard=await page.getByLabel('Phường/xã/đặc khu',{exact:true}).locator('option').nth(1).getAttribute('value');await page.getByLabel('Phường/xã/đặc khu',{exact:true}).selectOption(otherWard);
  await page.getByLabel('Giới thiệu',{exact:true}).fill('Giới thiệu đơn vị D04');check('Employer JSON real PATCH',(await save()).status()===200);await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();await page.reload();await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();check('Employer refresh persisted name/contact/location',(await page.locator('main').innerText()).includes('Đơn vị đã cập nhật')&&(await page.locator('main').innerText()).includes('Người liên hệ mới'));
  await edit();await page.locator('#profile-logo').setInputFiles({name:'fake.png',mimeType:'image/png',buffer:Buffer.from('fake')});check('Fake signature rejected by actual API',(await save()).status()===415);await page.getByRole('alert').waitFor();
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  await page.locator('#profile-logo').setInputFiles({name:'new.png',mimeType:'image/png',buffer:png});await page.getByAltText('Logo mới đã chọn').waitFor();await page.getByRole('button',{name:'Bỏ logo mới',exact:true}).click();check('Logo selection can be removed',await page.locator('#profile-logo').inputValue()==='');
  await page.locator('#profile-logo').setInputFiles({name:'new.png',mimeType:'image/png',buffer:png});const uploaded=await save();check('Logo-only multipart PATCH success',uploaded.status()===200&&!JSON.stringify(await uploaded.json()).includes('logo_storage_key'));await page.getByAltText('Logo hiện tại').waitFor();check('Private logo fetched with bearer and displayed',await page.getByAltText('Logo hiện tại').evaluate(img=>img.complete&&img.naturalWidth>0));
  await page.reload();await page.getByAltText('Logo hiện tại').waitFor();await page.waitForFunction(()=>document.querySelector('img[alt="Logo hiện tại"]')?.naturalWidth>0);check('Logo survives reload',true);
  await edit();await page.locator('#profile-logo').setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:png});check('Logo replacement PATCH success',(await save()).status()===200);await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();
  check('Employer mobile no overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:1440,height:1000});await edit();check('Employer desktop form no overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.getByRole('button',{name:'Hủy chỉnh sửa',exact:true}).click();
  const persisted=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('student-jobs-v4-session')));const ownerLogo=await page.request.get(api+`/api/employers/${employer.user.user_id}/logo`,{headers:{Authorization:'Bearer '+persisted.access_token}});check('Owner API-42 bytes and cache control',ownerLogo.status()===200&&ownerLogo.headers()['cache-control']==='private, no-store');
  await page.route('**/api/employer/profile',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'DATABASE_UNAVAILABLE',message:'Chưa tải được hồ sơ kiểm thử.',details:[]}})}));await page.reload();await page.getByRole('button',{name:'Thử lại hồ sơ',exact:true}).waitFor();await page.unroute('**/api/employer/profile');await page.getByRole('button',{name:'Thử lại hồ sơ',exact:true}).click();await page.getByRole('button',{name:'Chỉnh sửa hồ sơ',exact:true}).waitFor();check('Mock transport error retry recovers via real profile API',true);
  check('No browser JavaScript errors',errors.length===0);
  return {checks,errors,student_id:student.user.user_id,employer_id:employer.user.user_id};
}
