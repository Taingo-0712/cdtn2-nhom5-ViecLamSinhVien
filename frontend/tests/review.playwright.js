async function run(page,{base,fixture:f,password},{inspect}={}) {
  const assert=(await import('node:assert/strict')).default,checks=[],errors=[];
  const check=(value,label)=>{assert(value,label);checks.push(label);};
  page.on('pageerror',e=>errors.push(e.message));
  async function login(user) {
    await page.goto(base+'/login');await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+'/'+user.role.toLowerCase());
  }
  const logout=()=>page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
  const url=(role='student',id=f.reviewApps[0])=>base+`/${role}/applications/${id}/reviews`;
  const loaded=()=>page.getByRole('heading',{name:'Các đánh giá',exact:true}).waitFor();
  const count=async()=>Number((await f.db.query('SELECT count(*) FROM reviews WHERE application_id=$1',[f.reviewApps[0]])).rows[0].count);
  await login(f.a);await page.goto(base+`/student/applications/${f.reviewApps[0]}`);
  await page.getByRole('link',{name:'Đánh giá hai chiều',exact:true}).click();await loaded();
  check(await page.getByText('Chưa có đánh giá.',{exact:true}).isVisible(),'Empty GET displays no reviews');
  await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();check(await count()===0,'Required stars prevent empty submission');
  await page.getByRole('radio',{name:'5 ★',exact:true}).check();
  await page.getByLabel('Nhận xét (không bắt buộc, tối đa 2000 ký tự)').fill('😀'.repeat(2001));
  await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByRole('alert').filter({hasText:'tối đa 2000'}).waitFor();check(await count()===0,'Oversized Unicode comment never posts');
  const payload='<img src=x onerror="window.d13Injected=true"> Phối hợp tốt 👏';
  await page.getByLabel('Nhận xét (không bắt buộc, tối đa 2000 ký tự)').fill(payload);
  const pattern='**/api/applications/*/reviews';
  await page.route(pattern,async route=>route.request().method()==='POST'?route.abort('failed'):route.continue());
  await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByRole('alert').waitFor();
  check(await page.getByLabel('Nhận xét (không bắt buộc, tối đa 2000 ký tự)').inputValue()===payload,'Network error retains comment for retry');check(await count()===0,'Failed network request writes nothing');
  await page.unroute(pattern);
  let release;const hold=new Promise(r=>release=r);let entered;const pending=new Promise(r=>entered=r);let posts=0;
  await page.route(pattern,async route=>{if(route.request().method()==='POST'){posts++;entered();await hold;}await route.continue();});
  await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await pending;
  check(await page.getByRole('button',{name:'Đang gửi…',exact:true}).isDisabled(),'Busy submit disabled');
  check(await page.getByRole('radio').first().isDisabled(),'Busy stars disabled');
  check(await page.getByLabel('Nhận xét (không bắt buộc, tối đa 2000 ký tự)').isDisabled(),'Busy comment disabled');
  release();await page.getByText('Đã gửi đánh giá.',{exact:true}).waitFor();await page.unroute(pattern);
  check(posts===1 && await count()===1,'Single in-flight POST creates one review');
  check(await page.getByRole('form',{name:'Gửi đánh giá'}).count()===0,'Own review removes submission form');
  check(await page.getByText(payload,{exact:true}).isVisible(),'Comment rendered literally');
  check(await page.evaluate(()=>!window.d13Injected && document.querySelectorAll('.review-comment img').length===0),'HTML comment cannot execute');
  await page.reload();await loaded();check(await page.getByText(payload,{exact:true}).isVisible(),'Reload keeps persisted review');
  await page.getByRole('button',{name:'Tải lại đánh giá',exact:true}).click();await loaded();check(await count()===1,'Reload does not submit again');
  await page.setViewportSize({width:1440,height:1000});if(inspect)await inspect(await page.screenshot({fullPage:true}),'D13 desktop student review');
  await logout();await login(f.owner);await page.goto(url('employer'));await loaded();
  check(await page.getByText('Sinh viên đánh giá bạn',{exact:true}).isVisible(),'Employer sees student review');
  await page.getByRole('radio',{name:'4 ★',exact:true}).check();await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();
  await page.getByText('Đã gửi đánh giá.',{exact:true}).waitFor();check(await count()===2,'Employer submits second direction without comment');
  check(await page.getByText('Không có nhận xét.',{exact:true}).isVisible(),'Optional comment displayed');
  await page.goto(url('employer',f.reviewApps[1]));await loaded();await page.getByRole('radio',{name:'3 ★',exact:true}).check();await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByText('Đã gửi đánh giá.',{exact:true}).waitFor();
  check((await f.db.query('SELECT reviewee_id FROM reviews WHERE application_id=$1',[f.reviewApps[1]])).rows[0].reviewee_id===f.b.user_id,'Employer can rate a different student independently');
  await logout();await login(f.b);await page.goto(url());await page.getByRole('alert').waitFor();check(await page.getByRole('form').count()===0,'Unrelated student cannot read or submit review');
  await logout();await login(f.a);await page.goto(url());await loaded();check(await page.getByText('Nhà tuyển dụng đánh giá bạn',{exact:true}).isVisible(),'Student sees employer direction after login');
  for(const id of [f.noCv.application_id,f.reviewRejected,f.reviewCancelled]) {
    await page.goto(base+`/student/applications/${id}`);await page.getByRole('link',{name:'Xem đánh giá',exact:true}).click();await loaded();
    check(await page.getByRole('form').count()===0,'Ineligible application '+id+' has no form');check(await page.getByText(/Chưa thể đánh giá/).isVisible(),'Ineligible reason displayed for '+id);
  }
  // A second session wins after this page has loaded. The real unique error
  // must leave the winner intact and offer a fresh GET.
  const {application:race}=await f.reviewScenario();await page.goto(url('student',race.application_id));await loaded();
  const {workflowService}=require('../src/services/workflowService');
  await workflowService({db:f.db}).createReview({sub:f.a.user_id,role:f.a.role,token_version:f.a.token_version},race.application_id,{rating:2,comment:'Đánh giá ở phiên khác'});
  await page.getByRole('radio',{name:'5 ★',exact:true}).check();await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByRole('alert').filter({hasText:'Bạn đã đánh giá'}).waitFor();
  check(await page.getByRole('form').count()===0,'Duplicate conflict hides stale form');await page.getByRole('button',{name:'Tải lại đánh giá',exact:true}).click();await loaded();check(await page.getByText('Đánh giá ở phiên khác',{exact:true}).isVisible(),'Duplicate reload shows persisted winner');
  await page.route(pattern,route=>route.abort('failed'));await page.reload();await page.getByRole('alert').waitFor();check(await page.getByRole('button',{name:'Thử lại',exact:true}).isVisible(),'GET network error offers retry');await page.unroute(pattern);await page.getByRole('button',{name:'Thử lại',exact:true}).click();await loaded();
  await page.setViewportSize({width:360,height:800});await page.goto(url());await loaded();
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'360px review has no horizontal overflow');if(inspect)await inspect(await page.screenshot({fullPage:true}),'D13 mobile both reviews');
  check(errors.length===0,'No pageerror');return {passed:checks.length,checks};
}
