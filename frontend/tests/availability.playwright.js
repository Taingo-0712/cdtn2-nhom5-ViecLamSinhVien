async function run(page,{base,api,fixture:f,password},{inspect}={}) {
  let passed=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let clockInstalled=false;
  const check=(value,message)=>{if(!value)throw Error(message);passed++;};
  const read=async()=>JSON.parse(await page.locator('body').evaluate(()=>sessionStorage.getItem('student-jobs-v4-session')));
  const apiCall=async(path,options={})=>{const session=await read();const r=await page.request.fetch(api+path,{...options,headers:{Authorization:'Bearer '+session.access_token,...options.headers}});return {status:r.status(),body:await r.json()};};
  async function login(actor) {
    if(clockInstalled)await page.clock.setSystemTime(new Date());
    await page.getByLabel('Email',{exact:true}).fill(actor.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();
  }
  const editor=()=>page.getByRole('dialog');
  async function addSlot(day,start,end) {
    await page.getByRole('button',{name:'Thêm lịch rảnh',exact:true}).click();
    await editor().getByLabel('Thứ',{exact:true}).selectOption(String(day));await editor().getByLabel('Bắt đầu',{exact:true}).fill(start);await editor().getByLabel('Kết thúc',{exact:true}).fill(end);
    await editor().getByRole('button',{name:'Thêm khoảng',exact:true}).click();await editor().waitFor({state:'hidden'});
  }
  async function save(verify=false) {
    const original=page.viewportSize(),url=page.url();
    if(verify){await page.clock.install();clockInstalled=true;await page.clock.pauseAt(new Date(Date.now()+1000));}
    await page.getByRole('button',{name:'Lưu lịch rảnh',exact:true}).click();
    const popup=page.getByRole('dialog',{name:'Đã lưu lịch rảnh.',exact:true});await popup.waitFor();
    if(verify) {
      check(await popup.evaluate(el=>el.matches(':modal') && el.contains(document.activeElement)) && await page.getByText('Đã lưu lịch rảnh.',{exact:true}).count()===1,'Save success is a single modal popup with focus');
      for(const width of [360,786,1440]) {
        await page.setViewportSize({width,height:900});
        check(await popup.evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.x+r.width/2-innerWidth/2)<2 && Math.abs(r.y+r.height/2-innerHeight/2)<2 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;}),'Save popup centered at '+width+'px');
        if(inspect && width===786)await inspect(page,'availability-save-popup');
      }
      await page.clock.runFor(1499);check(await popup.isVisible(),'Save popup stays visible until 1.5 seconds');await page.clock.runFor(1);
    }
    await popup.waitFor({state:'hidden'});
    if(verify){check(page.url()===url && await page.getByRole('button',{name:'Thêm lịch rảnh',exact:true}).isEnabled(),'Save popup closes at 1.5 seconds without leaving the page');await page.setViewportSize(original);await page.clock.resume();}
  }
  await page.goto(base+'/student/availability');await page.waitForURL(/\/login\?/);check(new URL(page.url()).searchParams.get('return_to')==='/student/availability','Guest return-to');
  await login(f.a);await page.waitForURL(base+'/student/availability');await page.getByText('Chưa có khoảng rảnh',{exact:true}).waitFor();passed++;
  if(inspect)await inspect(page,'availability-empty');
  check(await page.locator('.availability-day').count()===7 && await page.locator('.dashboard-metric,.dashboard-metrics').count()===0,'Seven day rows without dashboard');
  check(await page.getByRole('button',{name:'Lưu lịch rảnh',exact:true}).isDisabled(),'Unchanged schedule does not submit');
  await page.getByRole('button',{name:'Thêm khoảng rảnh Chủ nhật',exact:true}).click();
  check(await editor().getByLabel('Thứ',{exact:true}).inputValue()==='7','Day add preselects its own day');
  await editor().getByLabel('Bắt đầu',{exact:true}).fill('21:00');await editor().getByLabel('Kết thúc',{exact:true}).fill('03:00');
  check(await page.getByText('Qua đêm, kết thúc ngày kế tiếp (Thứ Hai).',{exact:true}).isVisible(),'Night label');
  await editor().getByRole('button',{name:'Thêm khoảng',exact:true}).click();await editor().waitFor({state:'hidden'});
  check((await apiCall('/api/student/availability')).body.data.slots.length===0,'Adding a draft waits for explicit save');
  await save(true);
  const stored=await apiCall('/api/student/availability');check(stored.body.data.slots.length===1 && stored.body.data.slots[0].day_of_week===7,'SQL-backed night persisted');
  await page.reload();await page.getByRole('button',{name:'Sửa khoảng 1',exact:true}).waitFor();check(await page.locator('.availability-period-time strong').textContent()==='21:00 – 03:00','Reload preserved');
  check(await page.getByRole('dialog',{name:'Đã lưu lịch rảnh.',exact:true}).count()===0,'Loading saved availability does not repeat success popup');
  await page.getByRole('button',{name:'Sửa khoảng 1',exact:true}).click();await editor().getByLabel('Bắt đầu',{exact:true}).fill('20:00');await editor().getByRole('button',{name:'Cập nhật khoảng',exact:true}).click();await editor().waitFor({state:'hidden'});await save();
  check((await apiCall('/api/student/availability')).body.data.slots[0].start_time==='20:00','Edit persists the selected interval');
  await page.getByRole('button',{name:'Sửa khoảng 1',exact:true}).click();await editor().getByLabel('Bắt đầu',{exact:true}).fill('21:00');await editor().getByRole('button',{name:'Cập nhật khoảng',exact:true}).click();await editor().waitFor({state:'hidden'});await save();
  await page.getByRole('button',{name:'Thêm khoảng rảnh Thứ Hai',exact:true}).click();await editor().getByLabel('Bắt đầu',{exact:true}).fill('02:00');await editor().getByLabel('Kết thúc',{exact:true}).fill('04:00');await editor().getByRole('button',{name:'Thêm khoảng',exact:true}).click();
  await editor().getByRole('alert').filter({hasText:'chồng lấn'}).waitFor();check((await apiCall('/api/student/availability')).body.data.slots.length===1,'Client week-boundary overlap preserves saved schedule');
  await editor().getByLabel('Kết thúc',{exact:true}).fill('02:00');await editor().getByRole('button',{name:'Thêm khoảng',exact:true}).click();await editor().getByRole('alert').filter({hasText:'khác nhau'}).waitFor();check(true,'Equal start and end rejected');
  await page.keyboard.press('Escape');await editor().waitFor({state:'hidden'});check(await page.locator('.availability-period').count()===1,'Escape discards dialog draft');
  if(inspect)await inspect(page,'availability-desktop');
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.getByRole('heading',{name:'Khớp 50% · 1/2 ca',exact:true}).waitFor();
  const recommendationData=(await apiCall('/api/student/job-recommendations?category_id='+f.category.category_id)).body;
  check(JSON.stringify(await page.locator('.recommendation-job-summary h3 a').evaluateAll(links=>links.map(a=>a.getAttribute('href').split('/').at(-1))))===JSON.stringify(recommendationData.data.map(item=>item.job.job_id)),'Cards preserve actual server ranking');
  check(await page.locator('.recommendation-item progress').first().getAttribute('value')===String(recommendationData.data[0].match_percent),'Match progress uses actual API percentage');
  const cardMetadata=await page.locator('.recommendation-item').evaluateAll(cards=>cards.map(card=>({created:card.querySelector('time').getAttribute('datetime'),posted:card.querySelector('time').textContent,category:card.querySelector('.recommendation-category>span').textContent,percent:card.querySelector('.recommendation-match-heading strong').textContent,count:card.querySelector('.recommendation-match-count').getAttribute('aria-label')})));
  check(cardMetadata.every((card,index)=>card.created===recommendationData.data[index].job.created_at && card.category===recommendationData.data[index].job.category.name && /^(Đăng|Vừa đăng)/.test(card.posted)),'Recommendations display actual posting time and industry from API');
  check(cardMetadata.every((card,index)=>card.percent===recommendationData.data[index].match_percent+'%' && card.count===`Khớp ${recommendationData.data[index].match_percent}% · ${recommendationData.data[index].matched_slots_count}/${recommendationData.data[index].total_slots_count} ca`),'Adding card metadata preserves every match percentage and matched slot count');
  const filterToggle=page.getByRole('button',{name:'Bộ lọc',exact:true});await filterToggle.click();
  check(await filterToggle.getAttribute('aria-expanded')==='false' && await page.locator('#recommendation-filters').isHidden(),'Filter panel collapses');
  await filterToggle.click();check(await page.getByLabel('Ngành nghề',{exact:true}).inputValue()===f.category.category_id,'Opening filter preserves selected category');
  const firstMatch=page.locator('.recommendation-item').first();await firstMatch.locator('.recommendation-shifts summary').focus();await page.keyboard.press('Enter');
  check(await firstMatch.locator('.recommendation-shifts').getAttribute('open')!==null && await firstMatch.locator('.slot-list li').count()===recommendationData.data[0].matched_slots_count,'Matched shifts expand by keyboard using actual matched slots');await firstMatch.locator('.recommendation-shifts summary').click();
  // Historical API filters remain valid, but selectors offer active categories only.
  await f.db.query('UPDATE job_categories SET is_active=false WHERE category_id=$1',[f.category.category_id]);
  await page.reload();
  await page.waitForFunction(()=>!new URL(location.href).searchParams.has('category_id'));
  check(await page.getByLabel('Ngành nghề',{exact:true}).locator(`option[value="${f.category.category_id}"]`).count()===0 && await page.getByLabel('Ngành nghề',{exact:true}).inputValue()==='','Inactive category is hidden and removed from recommendation URL');
  check((await apiCall('/api/student/job-recommendations?category_id='+f.category.category_id)).status===200,'Historical API category filtering remains available');
  await f.db.query('UPDATE job_categories SET is_active=true WHERE category_id=$1',[f.category.category_id]);
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);
  await page.getByLabel('Ngành nghề',{exact:true}).locator(`option[value="${f.category.category_id}"]`).waitFor({state:'attached'});
  await page.getByRole('heading',{name:'Khớp 50% · 1/2 ca',exact:true}).waitFor();
  check(await page.getByLabel('Tỉnh/thành phố',{exact:true}).isHidden() && await page.locator('.filter-disclosure').count()===0,'Recommendations share collapsed location filter without unsupported salary or schedule');
  await page.locator('.location-trigger').click();await page.getByLabel('Tỉnh/thành phố',{exact:true}).selectOption(f.location.province_code);
  const checkbox=page.getByRole('checkbox',{name:'Toàn tỉnh/thành',exact:true});
  check(await checkbox.evaluate(el=>Math.round(el.getBoundingClientRect().width))===18,'Location checkbox keeps compact width');
  await checkbox.uncheck();
  const wards=page.getByLabel('Phường/xã/đặc khu (chọn nhiều)',{exact:true});
  await wards.locator(`option[value="${f.location.ward_code}"]`).waitFor({state:'attached'});await wards.selectOption(f.location.ward_code);
  await page.getByRole('button',{name:'Thêm khu vực',exact:true}).click();
  const filtered=page.waitForResponse(r=>r.url().includes('/api/student/job-recommendations?') && r.url().includes('locations='));
  await page.getByRole('button',{name:'Áp dụng bộ lọc',exact:true}).click();await (await filtered).finished();await page.waitForURL(/locations=/);
  check(await page.locator('#recommendation-filters').isHidden() && await filterToggle.getAttribute('aria-expanded')==='false','Applying recommendations collapses the full filter');
  await page.waitForFunction(()=>{const r=document.querySelector('.job-results-target').getBoundingClientRect();return r.top>=0 && r.top<innerHeight/2;});check(await page.locator('.job-results-target').evaluate(el=>el===document.activeElement),'Applying recommendations scrolls and focuses the result list');
  await filterToggle.click();check(await page.getByLabel('Ngành nghề',{exact:true}).inputValue()===f.category.category_id && await page.locator('.location-groups li').count()===1,'Reopening applied recommendation filters preserves selections');
  await page.getByRole('heading',{name:'Khớp 50% · 1/2 ca',exact:true}).waitFor();
  const filters=new URL(page.url()).searchParams;
  check(filters.get('category_id')===f.category.category_id && JSON.parse(filters.get('locations'))[0].ward_codes[0]===f.location.ward_code,'Category and grouped ward filters apply together');
  check(await page.getByRole('link',{name:'D07B ANY 50%',exact:true}).isVisible(),'ANY 50%');check(await page.getByRole('link',{name:'D07B ALL',exact:true}).count()===0,'ALL omitted');check(await page.getByRole('link',{name:'D07B Ca đêm 100%',exact:true}).isVisible(),'Night recommendation');
  check(await page.getByRole('link',{name:'D07B ONE_TIME',exact:true}).isVisible(),'ONE_TIME recommendation');
  await filterToggle.click();
  const appliedChips=page.getByRole('list',{name:'Điều kiện đang lọc',exact:true});
  await appliedChips.getByRole('button',{name:'Bỏ lọc: Ngành: '+f.category.name,exact:true}).waitFor();
  check(await appliedChips.locator('li').count()===2,'Recommendations show category and selected ward chips when collapsed');
  if(inspect)await inspect(page,'recommendation-filter-chips');
  const removeCategory=page.waitForResponse(r=>r.url().includes('/api/student/job-recommendations?') && !new URL(r.url()).searchParams.has('category_id'));
  await appliedChips.getByRole('button',{name:'Bỏ lọc: Ngành: '+f.category.name,exact:true}).click();
  check((await removeCategory).status()===200 && new URL(page.url()).searchParams.has('locations'),'Removing recommendation category keeps location and refetches actual API');
  check(await page.locator('#recommendation-filters').isHidden() && new URL(page.url()).searchParams.get('page')==='1','Removing recommendation chip stays collapsed and resets page');
  // Removing category broadens the real result set; the fixture may leave page 1.
  await filterToggle.click();await page.getByLabel('Ngành nghề',{exact:true}).selectOption(f.category.category_id);
  const restoredCategory=page.waitForResponse(r=>r.url().includes('/api/student/job-recommendations?') && new URL(r.url()).searchParams.get('category_id')===f.category.category_id);
  await page.getByRole('button',{name:'Áp dụng bộ lọc',exact:true}).click();await (await restoredCategory).finished();
  check(new URL(page.url()).searchParams.has('locations'),'Restoring category after chip removal keeps selected region');
  await page.getByRole('heading',{name:'Khớp 50% · 1/2 ca',exact:true}).waitFor();
  await page.getByRole('link',{name:'Xem chi tiết D07B ANY 50%',exact:true}).click();await page.waitForURL(base+'/jobs/'+f.ids.any);await page.getByRole('heading',{name:'D07B ANY 50%',exact:true}).waitFor();passed++;
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id+'&size=1');await page.getByRole('button',{name:'Trang sau',exact:true}).waitFor();await page.getByRole('button',{name:'Trang sau',exact:true}).click();await page.waitForURL(/page=2/);await page.waitForFunction(()=>document.querySelector('.pagination')?.innerText.includes('Trang 2 /'));check(await page.locator('.recommendation-item').count()===1,'Pagination');
  await page.getByRole('button',{name:'Bỏ toàn bộ bộ lọc',exact:true}).click();await page.waitForURL(base+'/student/recommendations');passed++;
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.locator('.recommendation-item').first().waitFor();
  await page.setViewportSize({width:390,height:844});check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile recommendations no overflow');if(inspect)await inspect(page,'recommendations-mobile');
  await page.goto(base+'/student/availability');await page.getByRole('button',{name:'Sửa khoảng 1',exact:true}).waitFor();check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile weekly list no overflow');
  await page.getByRole('button',{name:'Sửa khoảng 1',exact:true}).click();check(await editor().evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;}),'Mobile editor fits viewport');await editor().getByRole('button',{name:'Hủy',exact:true}).click();await editor().waitFor({state:'hidden'});
  if(inspect)await inspect(page,'availability-mobile');
  for(let day=1;day<=6;day++)for(const [start,end] of [['03:00','04:00'],['08:00','09:00'],['16:00','17:00']])await addSlot(day,start,end);
  for(const [start,end] of [['08:00','09:00'],['16:00','17:00']])await addSlot(7,start,end);
  check(await page.getByRole('button',{name:'Thêm lịch rảnh',exact:true}).isDisabled() && await page.locator('.availability-day-add').evaluateAll(buttons=>buttons.every(b=>b.disabled)),'All add controls enforce cap 21');
  await save();check((await apiCall('/api/student/availability')).body.data.slots.length===21,'21 valid intervals persist through real API');
  await page.getByRole('button',{name:'Xóa khoảng 1',exact:true}).click();await save();check((await apiCall('/api/student/availability')).body.data.slots.length===20 && await page.getByRole('button',{name:'Thêm lịch rảnh',exact:true}).isEnabled(),'Deleting an interval persists and restores add');
  await page.getByRole('button',{name:'Xóa tất cả khoảng',exact:true}).click();await save();check((await apiCall('/api/student/availability')).body.data.slots.length===0,'Clear persisted');
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.getByText('Chưa có gợi ý.',{exact:false}).waitFor();passed++;
  await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await page.goto(base+'/student/availability');await page.waitForURL(/\/login/);await login(f.b);await page.waitForURL(base+'/student/availability');await page.getByText('Chưa có khoảng rảnh',{exact:true}).waitFor();passed++;
  await addSlot(1,'07:00','11:00');await save();
  await page.goto(base+'/student/recommendations?category_id='+f.category.category_id);await page.getByRole('link',{name:'D07B Ca ban ngày',exact:true}).waitFor();check(await page.getByRole('link',{name:'D07B Ca đêm 100%',exact:true}).count()===0,'A/B different results');
  // Query validation is exercised through the actual HTTP response, no interception.
  await page.goto(base+'/student/recommendations?student_id='+f.a.user_id);await page.getByRole('alert').filter({hasText:'không hợp lệ'}).waitFor();passed++;
  await page.goto(base+'/student/recommendations?locations='+encodeURIComponent('[{}]'));await page.getByRole('alert').filter({hasText:'không hợp lệ'}).waitFor();check(errors.length===0,'Malformed URL does not crash');
  await page.goto(base+'/student');await page.getByRole('link',{name:'Lịch rảnh hằng tuần →',exact:true}).waitFor();passed++;
  check(errors.length===0,'No browser runtime errors');
  return {passed,failed:0,mockedApi:0};
}
