async function run(page,{base,api,fixture:f,password},{inspect}={}) {
  let passed=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const check=(value,message)=>{if(!value)throw Error(message);passed++;};
  const read=async()=>JSON.parse(await page.locator('body').evaluate(()=>sessionStorage.getItem('student-jobs-v4-session')));
  const apiCall=async(path,options={})=>{const session=await read();const r=await page.request.fetch(api+path,{...options,headers:{Authorization:'Bearer '+session.access_token,...options.headers}});return {status:r.status(),body:await r.json()};};
  async function login(actor) {
    await page.getByLabel('Email',{exact:true}).fill(actor.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();
  }
  await page.goto(base+'/student/availability');await page.waitForURL(/\/login\?/);check(new URL(page.url()).searchParams.get('return_to')==='/student/availability','Guest return-to');
  await login(f.a);await page.waitForURL(base+'/student/availability');await page.getByText('Chưa có khoảng rảnh.',{exact:false}).waitFor();passed++;
  await page.getByRole('button',{name:'Thêm khoảng (0/21)',exact:true}).click();
  await page.getByLabel('Thứ khoảng 1',{exact:true}).selectOption('7');await page.getByLabel('Bắt đầu khoảng 1',{exact:true}).fill('21:00');await page.getByLabel('Kết thúc khoảng 1',{exact:true}).fill('03:00');
  check(await page.getByText('Qua đêm, kết thúc ngày kế tiếp (Thứ Hai).',{exact:true}).isVisible(),'Night label');
  await page.getByRole('button',{name:'Lưu lịch rảnh',exact:true}).click();await page.getByRole('status').filter({hasText:'Đã lưu lịch rảnh.'}).waitFor();
  const stored=await apiCall('/api/student/availability');check(stored.body.data.slots.length===1 && stored.body.data.slots[0].day_of_week===7,'SQL-backed night persisted');
  await page.reload();await page.getByRole('button',{name:'Thêm khoảng (1/21)',exact:true}).waitFor();check(await page.getByLabel('Bắt đầu khoảng 1',{exact:true}).inputValue()==='21:00','Reload preserved');
  await page.getByRole('button',{name:'Thêm khoảng (1/21)',exact:true}).click();await page.getByLabel('Bắt đầu khoảng 2',{exact:true}).fill('02:00');await page.getByLabel('Kết thúc khoảng 2',{exact:true}).fill('04:00');
  await page.getByRole('button',{name:'Lưu lịch rảnh',exact:true}).click();await page.getByRole('alert').filter({hasText:'chồng lấn'}).waitFor();check((await apiCall('/api/student/availability')).body.data.slots.length===1,'Client overlap preserves saved schedule');
  await page.getByRole('button',{name:'Xóa khoảng 2',exact:true}).click();
  if(inspect)await inspect(page,'availability-desktop');
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.getByRole('heading',{name:'Khớp 50% · 1/2 ca',exact:true}).waitFor();
  // Historical categories remain valid filters even after deactivation.
  await f.db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[f.category.category_id]);
  await page.reload();
  await page.getByLabel('Ngành nghề',{exact:true}).locator(`option[value="${f.category.category_id}"]`).waitFor({state:'attached'});
  check(await page.getByLabel('Ngành nghề',{exact:true}).inputValue()===f.category.category_id,'Inactive historical category remains selected');
  await page.getByRole('heading',{name:'Khớp 50% · 1/2 ca',exact:true}).waitFor();
  const checkbox=page.getByRole('checkbox',{name:'Toàn tỉnh/thành',exact:true});
  check(await checkbox.evaluate(el=>Math.round(el.getBoundingClientRect().width))===18,'Location checkbox keeps compact width');
  await page.getByLabel('Tỉnh/thành phố',{exact:true}).selectOption(f.location.province_code);
  await checkbox.uncheck();
  const wards=page.getByLabel('Phường/xã/đặc khu (chọn nhiều)',{exact:true});
  await wards.locator(`option[value="${f.location.ward_code}"]`).waitFor({state:'attached'});await wards.selectOption(f.location.ward_code);
  await page.getByRole('button',{name:'Thêm địa bàn',exact:true}).click();
  const filtered=page.waitForResponse(r=>r.url().includes('/api/student/job-recommendations?') && r.url().includes('locations='));
  await page.getByRole('button',{name:'Lọc gợi ý',exact:true}).click();await (await filtered).finished();await page.waitForURL(/locations=/);
  await page.getByRole('heading',{name:'Khớp 50% · 1/2 ca',exact:true}).waitFor();
  const filters=new URL(page.url()).searchParams;
  check(filters.get('category_id')===f.category.category_id && JSON.parse(filters.get('locations'))[0].ward_codes[0]===f.location.ward_code,'Category and grouped ward filters apply together');
  check(await page.getByRole('link',{name:'D07B ANY 50%',exact:true}).isVisible(),'ANY 50%');check(await page.getByRole('link',{name:'D07B ALL',exact:true}).count()===0,'ALL omitted');check(await page.getByRole('link',{name:'D07B Ca đêm 100%',exact:true}).isVisible(),'Night recommendation');
  check(await page.getByRole('link',{name:'D07B ONE_TIME',exact:true}).isVisible(),'ONE_TIME recommendation');
  await page.getByRole('link',{name:'D07B ANY 50%',exact:true}).click();await page.waitForURL(base+'/jobs/'+f.ids.any);await page.getByRole('heading',{name:'D07B ANY 50%',exact:true}).waitFor();passed++;
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id+'&size=1');await page.getByRole('button',{name:'Sau →',exact:true}).waitFor();await page.getByRole('button',{name:'Sau →',exact:true}).click();await page.waitForURL(/page=2/);await page.waitForFunction(()=>document.querySelector('.pagination')?.innerText.includes('Trang 2 /'));check(await page.locator('.recommendation-item').count()===1,'Pagination');
  await page.getByRole('button',{name:'Bỏ toàn bộ lọc',exact:true}).click();await page.waitForURL(base+'/student/recommendations');passed++;
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.locator('.recommendation-item').first().waitFor();
  await page.setViewportSize({width:390,height:844});check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile recommendations no overflow');if(inspect)await inspect(page,'recommendations-mobile');
  await page.goto(base+'/student/availability');await page.getByRole('button',{name:'Thêm khoảng (1/21)',exact:true}).waitFor();check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile editor no overflow');
  for(let n=1;n<21;n++)await page.getByRole('button',{name:`Thêm khoảng (${n}/21)`,exact:true}).click();check(await page.getByRole('button',{name:'Thêm khoảng (21/21)',exact:true}).isDisabled(),'Cap 21');
  await page.getByRole('button',{name:'Xóa tất cả khoảng',exact:true}).click();await page.getByRole('button',{name:'Lưu lịch rảnh',exact:true}).click();await page.getByText('Đã lưu lịch rảnh.',{exact:true}).waitFor();check((await apiCall('/api/student/availability')).body.data.slots.length===0,'Clear persisted');
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.getByText('Chưa có gợi ý.',{exact:false}).waitFor();passed++;
  await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await page.goto(base+'/student/availability');await page.waitForURL(/\/login/);await login(f.b);await page.waitForURL(base+'/student/availability');await page.getByText('Chưa có khoảng rảnh.',{exact:false}).waitFor();passed++;
  await page.getByRole('button',{name:'Thêm khoảng (0/21)',exact:true}).click();await page.getByLabel('Bắt đầu khoảng 1',{exact:true}).fill('07:00');await page.getByLabel('Kết thúc khoảng 1',{exact:true}).fill('11:00');await page.getByRole('button',{name:'Lưu lịch rảnh',exact:true}).click();await page.getByText('Đã lưu lịch rảnh.',{exact:true}).waitFor();
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.getByRole('link',{name:'D07B Ca ban ngày',exact:true}).waitFor();check(await page.getByRole('link',{name:'D07B Ca đêm 100%',exact:true}).count()===0,'A/B different results');
  // Query validation is exercised through the actual HTTP response, no interception.
  await page.goto(base+'/student/recommendations?student_id='+f.a.user_id);await page.getByRole('alert').filter({hasText:'không hợp lệ'}).waitFor();passed++;
  await page.goto(base+'/student/recommendations?locations='+encodeURIComponent('[{}]'));await page.getByRole('alert').filter({hasText:'không hợp lệ'}).waitFor();check(errors.length===0,'Malformed URL does not crash');
  await page.goto(base+'/student');await page.getByRole('link',{name:'Lịch rảnh hằng tuần →',exact:true}).waitFor();passed++;
  check(errors.length===0,'No browser runtime errors');
  return {passed,failed:0,mockedApi:0};
}
