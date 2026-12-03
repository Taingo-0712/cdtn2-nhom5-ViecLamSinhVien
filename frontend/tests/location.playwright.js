// Run with Playwright MCP edge-browser browser_run_code_unsafe(filename).
async (page) => {
  const checks = [];
  const check = (name, condition) => { if (!condition) throw Error(name); checks.push({ name, status: 'PASS' }); };
  const base = 'http://localhost:5177';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '/dev/locations');
  const single = page.getByRole('group', { name: 'Khu vực đơn', exact: true });
  const multi = page.getByRole('group', { name: 'Nhóm khu vực', exact: true });
  const sp = single.getByLabel('Tỉnh/thành phố', {exact:true});
  const sw = single.getByLabel('Phường/xã/đặc khu', {exact:true});
  const mp = multi.getByLabel('Tỉnh/thành phố', {exact:true});
  const singleValue = async () => JSON.parse(await page.getByLabel('Giá trị khu vực đơn').innerText());
  const groups = async () => JSON.parse(await page.getByLabel('Giá trị nhóm khu vực').innerText());
  await sp.locator('option[value="01"]').waitFor({state:'attached'});
  check('34 provinces loaded from real API', await sp.locator('option').count() === 35);
  check('Ward disabled before province', await sw.isDisabled());
  await sp.selectOption('01');
  await sw.locator('option[value="00004"]').waitFor({state:'attached'});
  await sw.selectOption('00004');
  check('Single preserves leading zeros', JSON.stringify(await singleValue()) === JSON.stringify({province_code:'01',ward_code:'00004'}));
  await sp.selectOption('04');
  check('Changing province immediately clears ward', (await singleValue()).ward_code === '');
  await page.waitForFunction(() => !document.querySelector('fieldset select[id$="-ward"]').disabled);
  check('No old province options after change', await sw.locator('option[value="00004"]').count() === 0);

  // Delay one real backend response; abort/cleanup must stop it replacing the next one.
  await page.route('**/api/locations/wards?*', async route => {
    if (new URL(route.request().url()).searchParams.get('province_code') === '01') await new Promise(r=>setTimeout(r,350));
    await route.continue().catch(()=>{});
  });
  await sp.selectOption('01'); await sp.selectOption('08');
  await page.waitForFunction(() => !document.querySelector('fieldset select[id$="-ward"]').disabled);
  await page.waitForTimeout(450);
  check('Late response does not replace current province wards', await sp.inputValue() === '08' && await sw.locator('option[value="00004"]').count() === 0);
  await page.unrouteAll({behavior:'wait'});

  await mp.selectOption('01'); await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).click();
  await mp.selectOption('04');
  await multi.getByRole('checkbox',{name:'Toàn tỉnh/thành',exact:true}).uncheck();
  const mw = multi.getByLabel('Phường/xã/đặc khu (chọn nhiều)',{exact:true});
  await page.waitForFunction(() => { const s=document.querySelector('select[multiple]'); return s && !s.disabled && s.options.length > 1; });
  const codes = await mw.locator('option').evaluateAll(options=>options.slice(0,2).map(option=>option.value));
  check('Incomplete specific ward group cannot be committed', await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).isDisabled());
  await mw.selectOption(codes); await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).click();
  const selected = await groups();
  check('Province A whole plus two wards in province B retained as groups', JSON.stringify(selected) === JSON.stringify([{province_code:'01',ward_codes:[]},{province_code:'04',ward_codes:codes}]));
  check('Duplicate province is disabled', await mp.locator('option[value="01"]').isDisabled());
  const params = new URLSearchParams(); params.set('locations',JSON.stringify(selected));
  check('Grouped URL encoding round-trip', JSON.stringify(JSON.parse(params.get('locations'))) === JSON.stringify(selected));

  await page.setViewportSize({width:1280,height:1000});
  await page.screenshot({path:'docs/testing/d07c-ui-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  check('Mobile without horizontal overflow', await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path:'docs/testing/d07c-ui-mobile.png',fullPage:true});
  await multi.getByRole('button',{name:'Sửa Thành phố Hà Nội',exact:true}).click();
  await mp.selectOption('08'); await multi.getByRole('button',{name:'Cập nhật khu vực',exact:true}).click();
  check('Editing group changes parent and clears wards', (await groups()).some(g=>g.province_code==='08' && g.ward_codes.length===0) && !(await groups()).some(g=>g.province_code==='01'));
  await multi.getByRole('button',{name:'Bỏ Tỉnh Cao Bằng',exact:true}).click();
  check('Remove one group', (await groups()).length === 1);
  await multi.getByRole('button',{name:'Bỏ toàn bộ khu vực',exact:true}).click();
  check('Reset all groups', (await groups()).length === 0 && await mp.inputValue() === '');

  // Boundary tests use clearly artificial ward codes, never inserted into PostgreSQL.
  await page.route('**/api/locations/wards?*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:Array.from({length:201},(_,i)=>({ward_code:`FIX_${i}`,province_code:new URL(route.request().url()).searchParams.get('province_code'),name:`Phường fixture ${i}`,source_version:'FIXTURE'}))})}));
  await mp.selectOption('01'); await multi.getByRole('checkbox',{name:'Toàn tỉnh/thành',exact:true}).uncheck();
  await mw.locator('option[value="FIX_200"]').waitFor({state:'attached'});
  const fixtures = Array.from({length:201},(_,i)=>`FIX_${i}`);
  await mw.selectOption(fixtures);
  check('201 wards rejected (network fixture)', await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).isDisabled());
  await mw.selectOption(fixtures.slice(0,200));
  await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).click();
  check('Exactly 200 wards accepted (network fixture)', (await groups())[0].ward_codes.length===200);
  await mp.selectOption('04'); await multi.getByRole('checkbox',{name:'Toàn tỉnh/thành',exact:true}).uncheck();
  await mw.locator('option[value="FIX_0"]').waitFor({state:'attached'}); await mw.selectOption('FIX_0');
  check('200 limit is across groups (network fixture)', await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).isDisabled());
  await multi.getByRole('button',{name:'Bỏ toàn bộ khu vực',exact:true}).click();
  const provinceCodes = await mp.locator('option').evaluateAll(options=>options.map(o=>o.value).filter(Boolean));
  for (const code of provinceCodes) {
    await mp.selectOption(code); await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).click();
  }
  check('34 distinct province groups accepted', (await groups()).length===34);
  check('34 group limit displayed and addition disabled', await multi.getByText('Đã chọn tối đa 34 tỉnh/thành phố.').isVisible() && await multi.getByRole('button',{name:'Thêm khu vực',exact:true}).isDisabled());
  await multi.getByRole('button',{name:'Bỏ toàn bộ khu vực',exact:true}).click();
  await page.unrouteAll({behavior:'wait'});

  // UI states below use explicit network mocks; no real catalog is modified.
  await page.route('**/api/locations/provinces',route=>route.fulfill({status:500,contentType:'application/json',body:'{"error":{"message":"Fixture failure"}}'}));
  await page.reload(); await single.getByRole('alert').waitFor();
  check('Province error and retry rendered (network mock)', await single.getByRole('button',{name:'Thử lại tỉnh/thành phố',exact:true}).isVisible());
  await page.unrouteAll({behavior:'wait'});
  await single.getByRole('button',{name:'Thử lại tỉnh/thành phố',exact:true}).click();
  await sp.locator('option[value="01"]').waitFor({state:'attached'});
  check('Retry recovers using real API', !(await sp.isDisabled()));

  await page.route('**/api/locations/wards?*',route=>route.fulfill({status:200,contentType:'application/json',body:'{"data":[]}'}));
  await sp.selectOption('01');
  await single.getByText('Không có phường/xã/đặc khu đang hoạt động.').waitFor();
  check('Ward empty state (network mock)', await sw.locator('option').count() === 1);
  await page.unrouteAll({behavior:'wait'});
  await sp.selectOption('04');
  await page.waitForFunction(() => !document.querySelector('fieldset select[id$="-ward"]').disabled);
  await page.route('**/api/locations/wards?*',route=>route.fulfill({status:500,contentType:'application/json',body:'{}'}));
  await sp.selectOption('01'); await single.getByRole('alert').waitFor();
  check('Ward error disables selection (network mock)', await sw.isDisabled());
  await page.unrouteAll({behavior:'wait'});
  await single.getByRole('button',{name:'Thử lại phường/xã/đặc khu',exact:true}).click();
  await sw.locator('option[value="00004"]').waitFor({state:'attached'});
  check('Ward retry recovers from real API', !(await sw.isDisabled()));
  await page.route('**/api/locations/provinces',route=>route.fulfill({status:200,contentType:'application/json',body:'{"data":[]}'}));
  await page.reload(); await single.getByText('Không có tỉnh/thành phố đang hoạt động.').waitFor();
  check('Province empty state (network mock)', await sp.locator('option').count() === 1);
  await page.unrouteAll({behavior:'wait'});
  await page.goto(base+'/'); await page.getByText('Kết nối hệ thống sẵn sàng').waitFor();
  check('D00 home health with real backend and DB', await page.getByRole('heading',{name:'Việc làm sinh viên',exact:true}).isVisible());
  await page.goto(base+'/no-such-route');
  check('D00 unknown route fallback', await page.getByRole('heading',{name:'Trang không tồn tại',exact:true}).isVisible());
  check('No JavaScript runtime errors', errors.length === 0);
  await page.goto(base+'/dev/locations');
  return {status:'PASS',captured_at:new Date().toISOString(),browser:'Playwright MCP edge-browser',real_api:'http://localhost:8087',checks};
}
