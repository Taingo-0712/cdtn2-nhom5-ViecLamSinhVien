// Execute through Edge Playwright MCP browser_run_code_unsafe(filename).
async (page) => {
  const checks=[],errors=[];const base='http://localhost:5181';
  const check=(name,pass)=>{if(!pass)throw Error(name);checks.push({name,status:'PASS'});};
  page.on('pageerror',error=>errors.push(error.message));
  const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.clearDeviceMetricsOverride');
  await page.unrouteAll({behavior:'wait'});await page.setViewportSize({width:1440,height:1000});
  await page.goto(base+'/');await page.locator('.job-card').first().waitFor();
  check('Fixture clearly identified, real HTTP list renders six cards',await page.getByRole('note').filter({hasText:'BẢN KIỂM THỬ'}).isVisible()&&await page.locator('.job-card').count()===6);
  check('Single home, no Jobs navigation or public status dropdown',await page.locator('header nav a[href="/jobs"]').count()===0&&await page.locator('select[name="status"]').count()===0);
  await page.getByRole('link',{name:'Khám phá cơ hội',exact:true}).last().click();
  check('Explore scrolls to the same page list',new URL(page.url()).pathname==='/'&&new URL(page.url()).hash==='#co-hoi');
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();await page.getByRole('link',{name:'Nhân viên pha chế bán thời gian',exact:true}).waitFor();
  check('Real HTTP pagination page 2',new URL(page.url()).searchParams.get('page')==='2'&&await page.locator('.job-card').count()===2);
  await page.getByRole('button',{name:'Trang trước',exact:true}).click();await page.locator('.job-card').nth(5).waitFor();
  check('Previous returns to first page',await page.getByRole('button',{name:'Trang trước',exact:true}).isDisabled());
  const group=page.getByRole('group',{name:'Khu vực làm việc',exact:true});
  const province=group.getByLabel('Tỉnh/thành phố',{exact:true});
  await province.locator('option[value="01"]').waitFor({state:'attached'});await province.selectOption('01');
  await group.getByRole('button',{name:'Thêm khu vực',exact:true}).click();
  check('D07C selector reused with real catalog and leading zero province',await group.getByRole('button',{name:'Sửa Thành phố Hà Nội',exact:true}).isVisible());
  await page.getByRole('button',{name:'Đặt lại',exact:true}).click();
  check('Reset clears selected location and URL page',await group.getByRole('button',{name:'Sửa Thành phố Hà Nội',exact:true}).count()===0&&new URL(page.url()).search==='');
  await page.goto(base+'/jobs?keyword=ban&page=2&locations='+encodeURIComponent(JSON.stringify([{province_code:'01',ward_codes:[]}]))+'&unknown=bad');
  await page.getByText('Đường dẫn cũ đã được giữ lại.',{exact:false}).waitFor();
  check('Legacy redirect keeps valid grouped query and removes unknown',new URL(page.url()).pathname==='/'&&new URL(page.url()).searchParams.get('keyword')==='ban'&&JSON.parse(new URL(page.url()).searchParams.get('locations'))[0].province_code==='01'&&!new URL(page.url()).searchParams.has('unknown'));
  await page.getByRole('button',{name:'Bỏ toàn bộ bộ lọc',exact:true}).click();await page.locator('.job-card').nth(5).waitFor();
  check('Reset all returns default page 1',new URL(page.url()).search===''&&await page.getByRole('button',{name:'Trang trước',exact:true}).isDisabled());
  await page.goto(base+'/jobs?page=0&size=999&status=BAD&keyword='+('x'.repeat(201)));await page.locator('.job-card').first().waitFor();
  check('Invalid legacy query values not propagated',new URL(page.url()).search==='');
  /* Verified full-page CDP captures are generated separately. */
  // Actual CSS viewport assertions are in job-responsive.playwright.js.
  await page.setViewportSize({width:390,height:844});/* Verified full-page CDP captures are generated separately. */
  await page.goto(base+'/jobs/301');await page.getByRole('heading',{name:'Nhân viên pha chế bán thời gian',exact:true}).waitFor();
  check('Weekly, Sunday overnight, salary and address rendered',await page.getByText('Chủ nhật',{exact:true}).isVisible()&&await page.getByText('22:00 – 02:00 · Qua đêm, kết thúc ngày kế tiếp',{exact:true}).isVisible()&&await page.getByText('Địa điểm minh họa, không phải địa chỉ tuyển dụng thực tế',{exact:true}).isVisible());
  await page.setViewportSize({width:1440,height:1000});/* Verified full-page CDP captures are generated separately. */
  await page.goto(base+'/jobs/302');await page.getByRole('heading',{name:'Cộng tác viên hỗ trợ sự kiện',exact:true}).waitFor();
  check('One-time mixed started/future slots both visible and differentiated',await page.locator('.slot-list li').count()===2&&await page.locator('.slot-warning').count()===1&&await page.getByText('Giờ Việt Nam (UTC+07)',{exact:false}).isVisible());
  /* Verified full-page CDP captures are generated separately. */

  await page.setViewportSize({width:390,height:844});/* Verified full-page CDP captures are generated separately. */
  await page.goto(base+'/jobs/303');await page.getByText('Tin này chưa có lịch ca cấu trúc.',{exact:true}).waitFor();
  check('Legacy renders empty structured schedule without inferred slots',await page.locator('.slot-list').count()===0);
  await page.goto(base+'/jobs/309');await page.getByRole('heading',{name:'Tin kiểm thử 9',exact:true}).waitFor();
  check('Filled job remains readable in detail',await page.locator('.detail-header').getByText('Đã đóng tuyển',{exact:true}).isVisible());
  for(const id of ['310','311','312','999']){await page.goto(base+'/jobs/'+id);await page.getByRole('heading',{name:'Không tìm thấy tin tuyển dụng',exact:true}).waitFor();check(`Detail ${id} safely shows 404 and no previous job`,await page.locator('.detail-header').count()===0);}
  // Network mocks below exercise UI-only states, not real PostgreSQL acceptance.
  await page.route('**/api/jobs?*',async route=>{await new Promise(resolve=>setTimeout(resolve,500));await route.continue();});
  await page.goto(base+'/');await page.getByRole('status',{name:'Đang tải tin tuyển dụng'}).waitFor();check('Loading state (delayed real HTTP)',true);await page.locator('.job-card').first().waitFor();await page.unrouteAll({behavior:'wait'});
  await page.route('**/api/jobs?*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:[],meta:{page:1,size:6,total_elements:0,total_pages:0}})}));
  await page.reload();await page.getByRole('heading',{name:'Chưa có cơ hội phù hợp',exact:true}).waitFor();check('Empty state (network mock)',await page.locator('.job-card').count()===0);await page.unrouteAll({behavior:'wait'});
  await page.route('**/api/jobs?*',route=>route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:{code:'INTERNAL_ERROR',message:'Fixture failure',details:[]},trace_id:'fixture'})}));
  await page.reload();await page.getByRole('heading',{name:'Chưa tải được cơ hội việc làm',exact:true}).waitFor();check('Error state (network mock)',true);await page.unrouteAll({behavior:'wait'});
  await page.getByRole('button',{name:'Thử lại',exact:true}).click();await page.locator('.job-card').first().waitFor();check('Retry recovers from real HTTP/PostgreSQL',await page.locator('.job-card').count()===6);
  await page.route('**/api/jobs?*',async route=>{if(new URL(route.request().url()).searchParams.get('page')==='2')await new Promise(resolve=>setTimeout(resolve,600));await route.continue().catch(()=>{});});
  await page.getByRole('button',{name:'Trang sau',exact:true}).click();await page.getByRole('button',{name:'Đặt lại',exact:true}).click();await page.locator('.job-card').nth(5).waitFor();await page.waitForTimeout(700);
  check('Late list response cannot replace reset results',await page.locator('.job-card').count()===6&&new URL(page.url()).search==='');await page.unrouteAll({behavior:'wait'});
  await page.route('**/api/jobs/301',async route=>{await new Promise(resolve=>setTimeout(resolve,600));await route.continue().catch(()=>{});});
  await page.goto(base+'/jobs/301');await page.getByRole('link',{name:'JobRảnh — Trang chủ',exact:true}).click();await page.locator('.job-card').first().waitFor();await page.waitForTimeout(700);check('Leaving detail aborts stale response without runtime error',await page.locator('.detail-header').count()===0);await page.unrouteAll({behavior:'wait'});
  // Production runtime remains closed; health/catalog use the real v4 target.
  await page.goto('http://localhost:5180/');await page.getByRole('heading',{name:'Danh sách đang được chuẩn bị',exact:true}).waitFor();check('Real runtime public job list remains closed',await page.locator('.job-card').count()===0&&await page.getByText('BẢN KIỂM THỬ D01',{exact:false}).count()===0);
  await page.goto('http://localhost:5180/jobs/301');await page.getByRole('heading',{name:'Không tìm thấy tin tuyển dụng',exact:true}).waitFor();check('Real runtime job detail remains closed',await page.locator('.detail-header').count()===0);
  await page.goto('http://localhost:5180/no-such-route');await page.getByRole('heading',{name:'Trang không tồn tại',exact:true}).waitFor();check('D00 unknown route regression',true);
  check('No JavaScript runtime errors',errors.length===0);
  await page.goto(base+'/');await page.locator('.job-card').first().waitFor();await page.setViewportSize({width:1440,height:1000});
  return {status:'PASS',captured_at:new Date().toISOString(),browser:'Edge Playwright MCP',fixture_backend:'http://localhost:8091',fixture_database:'isolated PostgreSQL16 / 127.0.0.1:55437 / d01_fixture; TEMP tables only',real_runtime:'http://localhost:5180 + localhost:8090',checks,runtime_errors:errors};
}
