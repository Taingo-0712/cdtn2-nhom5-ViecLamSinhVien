async function run(page,{base,fixture:f,password},{inspect}={}) {
  const assert=(await import('node:assert/strict')).default,checks=[],errors=[];
  let clockInstalled=false;
  const check=(value,label)=>{assert(value,label);checks.push(label);};
  page.on('pageerror',e=>errors.push(e.message));
  async function login(user) {
    // Paused popup checks can leave browser time behind newly issued JWTs.
    if(clockInstalled)await page.clock.setSystemTime(new Date());
    await page.goto(base+'/login');await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập →',exact:true}).click();await page.waitForURL(base+(user.role==='ADMIN'?'/admin/dashboard':user.role==='EMPLOYER'?'/employer/jobs':'/'));
  }
  const logout=async()=>{await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();};
  const url=(role='student',id=f.reviewApps[0])=>base+`/${role}/applications/${id}/reviews`;
  const loaded=async()=>{await page.getByRole('heading',{name:'Các đánh giá',exact:true}).waitFor();await page.getByRole('heading',{name:new URL(page.url()).pathname.startsWith('/student/')?'Đánh giá nhà tuyển dụng':'Đánh giá ứng viên',exact:true}).waitFor();};
  const count=async()=>Number((await f.db.query('SELECT count(*) FROM reviews WHERE application_id=$1',[f.reviewApps[0]])).rows[0].count);
  async function formLayout(role) {
    const original=page.viewportSize();
    for(const width of [360,786,1440]) {
      await page.setViewportSize({width,height:900});
      check(await page.evaluate(()=>{const panel=document.querySelector('.review-workspace').getBoundingClientRect();return document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.review-context,.review-stars,.review-form textarea,.review-submit')].every(el=>{const r=el.getBoundingClientRect();return r.left>=panel.left && r.right<=panel.right && r.width>0;});}),role+' review form fits at '+width+'px');
      if(inspect && width===786)await inspect(await page.locator('.review-workspace').screenshot(),`D13 ${role} review form`);
    }
    await page.setViewportSize(original);
  }
  await login(f.a);await page.goto(base+`/student/applications/${f.reviewApps[0]}`);
  await page.getByRole('link',{name:'Đánh giá nhà tuyển dụng',exact:true}).click();await loaded();
  const employerName=(await f.db.query('SELECT display_name FROM employer_profiles WHERE user_id=$1',[f.owner.user_id])).rows[0].display_name;
  await page.locator('.review-person').getByRole('heading',{name:employerName,exact:true}).waitFor();check(true,'Student review shows the actual employer identity');
  await formLayout('student');
  await page.clock.install();clockInstalled=true;await page.clock.pauseAt(new Date(Date.now()+1000));
  check(await page.getByText('Chưa có đánh giá.',{exact:true}).isVisible(),'Empty GET displays no reviews');
  check(await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).isDisabled() && await count()===0,'Required stars prevent empty submission');
  await page.getByRole('radio',{name:'1 ★',exact:true}).focus();await page.keyboard.press('ArrowRight');check(await page.getByRole('radio',{name:'2 ★',exact:true}).isChecked(),'Native star radios support arrow-key selection');
  await page.getByRole('radio',{name:'5 ★',exact:true}).check();
  check(await page.locator('.review-stars .is-selected').count()===5 && await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).isEnabled(),'Selecting stars highlights the full rating and enables submit');
  await page.getByLabel('Nhận xét (không bắt buộc, tối đa 2000 ký tự)').fill('😀'.repeat(2001));
  await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByRole('alert').filter({hasText:'tối đa 2000'}).waitFor();check(await count()===0,'Oversized Unicode comment never posts');
  const payload='<img src=x onerror="window.d13Injected=true"> Phối hợp tốt 👏';
  await page.getByLabel('Nhận xét (không bắt buộc, tối đa 2000 ký tự)').fill(payload);
  const pattern='**/api/applications/*/reviews';
  await page.route(pattern,async route=>route.request().method()==='POST'?route.abort('failed'):route.continue());
  await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByRole('alert').waitFor();
  check(await page.getByLabel('Nhận xét (không bắt buộc, tối đa 2000 ký tự)').inputValue()===payload,'Network error retains comment for retry');check(await count()===0,'Failed network request writes nothing');
  await page.clock.runFor(1600);check(page.url()===url() && await page.getByRole('dialog').count()===0,'Failed student review stays on form without popup or redirect');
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
  const studentPopup=page.getByRole('dialog',{name:'Đã gửi đánh giá.',exact:true});await studentPopup.waitFor();
  check(await studentPopup.evaluate(el=>el.matches(':modal') && el.contains(document.activeElement)) && await page.getByText('Đã gửi đánh giá.',{exact:true}).count()===1,'Student success is a single modal popup with focus');
  for(const width of [360,786,1440]) {
    await page.setViewportSize({width,height:900});
    check(await studentPopup.evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.x+r.width/2-innerWidth/2)<2 && Math.abs(r.y+r.height/2-innerHeight/2)<2 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && document.documentElement.scrollWidth<=innerWidth;}),'Student review popup centered at '+width+'px');
    if(inspect && width===786)await inspect(await page.screenshot(),'D13 student success popup');
  }
  await page.clock.runFor(1499);check(page.url()===url() && await studentPopup.isVisible(),'Student popup stays until 1.5 seconds');
  await page.clock.runFor(1);await page.waitForURL(base+`/student/applications/${f.reviewApps[0]}`);await page.getByRole('heading',{name:'Chi tiết đơn ứng tuyển',exact:true}).waitFor();check(await page.getByRole('dialog').count()===0,'Student review success returns to the exact application detail at 1.5 seconds');
  await page.locator('.application-review-button[aria-busy="false"]').waitFor();
  check(await page.getByRole('link',{name:'Xem đánh giá',exact:true}).isVisible() && await page.getByRole('link',{name:'Đánh giá nhà tuyển dụng',exact:true}).count()===0,'Student review action changes to view after submission');
  await page.reload();await page.locator('.application-review-button[aria-busy="false"]').waitFor();check(await page.getByRole('link',{name:'Xem đánh giá',exact:true}).isVisible(),'Student view label survives detail reload');
  await page.getByRole('link',{name:'Xem đánh giá',exact:true}).click();await loaded();await page.clock.runFor(1600);
  check(page.url()===url() && await page.getByRole('dialog').count()===0 && await page.getByRole('form',{name:'Gửi đánh giá'}).count()===0 && await count()===1,'Reopening student review does not repeat popup, redirect or submission');
  await page.reload();await loaded();check(await page.getByText(payload,{exact:true}).isVisible(),'Reload keeps persisted review');
  await page.reload();await loaded();check(await count()===1,'Reload does not submit again');
  await page.clock.resume();
  await page.setViewportSize({width:1440,height:1000});if(inspect)await inspect(await page.screenshot({fullPage:true}),'D13 desktop student review');
  await logout();await login(f.owner);
  const uncompleted=await f.reviewScenario({jobStatus:'FILLED'});
  const rejectedJob=(await f.db.query('SELECT job_id FROM applications WHERE application_id=$1',[f.reviewRejected])).rows[0].job_id;
  const cancelledJob=(await f.db.query('SELECT job_id FROM applications WHERE application_id=$1',[f.reviewCancelled])).rows[0].job_id;
  async function candidates(job) {
    await page.goto(base+`/employer/jobs/${job}/applications`);await page.locator('.candidate-job-status').waitFor();await page.locator('.candidate-list').waitFor();
    await page.locator('.candidate-card .application-review-button[aria-busy="true"]').first().waitFor({state:'hidden'});
  }
  for(const [job,label] of [[f.ids.all,'pending application'],[uncompleted.job,'approved application on FILLED job'],[rejectedJob,'rejected application on COMPLETED job'],[cancelledJob,'cancelled job']]) {
    await candidates(job);check(await page.getByRole('link',{name:'Đánh giá ứng viên',exact:true}).count()===0,'Candidate list has no review shortcut for '+label);
  }
  await candidates(f.reviewJob);
  check(await page.getByRole('link',{name:'Đánh giá ứng viên',exact:true}).count()===2,'Completed job offers review shortcuts for both approved candidates');
  const reviewCard=id=>page.locator('.candidate-card').filter({has:page.getByRole('link',{name:`Xem chi tiết đơn #${id}`,exact:true})});
  check(await reviewCard(f.reviewApps[0]).getByRole('link',{name:'Đánh giá ứng viên',exact:true}).getAttribute('href')===`/employer/applications/${f.reviewApps[0]}/reviews`,'Candidate review shortcut targets the exact application');
  for(const width of [360,786,1440]) {
    await page.setViewportSize({width,height:900});
    check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth) && await reviewCard(f.reviewApps[0]).getByRole('link',{name:'Đánh giá ứng viên',exact:true}).evaluate(el=>el.getBoundingClientRect().height>=44),'Candidate review action fits at '+width+'px');
  }
  await reviewCard(f.reviewApps[0]).getByRole('link',{name:'Đánh giá ứng viên',exact:true}).click();await loaded();check(page.url()===url('employer'),'Candidate list opens employer review form directly');
  check(await page.getByText('Sinh viên đánh giá bạn',{exact:true}).isVisible(),'Employer sees student review');
  check(await page.locator('.review-person').getByRole('heading',{name:'Ứng viên không CV',exact:true}).isVisible(),'Employer review shows the actual candidate identity');await formLayout('employer');
  await page.clock.pauseAt(await page.evaluate(()=>new Date(Date.now()+1000).toISOString()));
  await page.getByRole('radio',{name:'4 ★',exact:true}).check();
  await page.route(pattern,async route=>route.request().method()==='POST'?route.abort('failed'):route.continue());
  await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByRole('alert').waitFor();await page.clock.runFor(1600);
  check(page.url()===url('employer') && await page.getByRole('dialog').count()===0 && await count()===1,'Failed employer review stays on form without popup or redirect');await page.unroute(pattern);
  await page.getByRole('radio',{name:'4 ★',exact:true}).check();await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();
  await page.getByText('Đã gửi đánh giá.',{exact:true}).waitFor();check(await count()===2,'Employer submits second direction without comment');
  check(await page.getByText('Không có nhận xét.',{exact:true}).isVisible(),'Optional comment displayed');
  const successPopup=page.getByRole('dialog',{name:'Đã gửi đánh giá.',exact:true});await successPopup.waitFor();
  check(await successPopup.evaluate(el=>el.matches(':modal') && el.contains(document.activeElement)) && await page.getByText('Đã gửi đánh giá.',{exact:true}).count()===1,'Employer success is a single modal popup with focus');
  for(const width of [360,786,1440]) {
    await page.setViewportSize({width,height:900});
    check(await successPopup.evaluate(el=>{const r=el.getBoundingClientRect();return Math.abs(r.x+r.width/2-innerWidth/2)<2 && Math.abs(r.y+r.height/2-innerHeight/2)<2 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && document.documentElement.scrollWidth<=innerWidth;}),'Employer review popup centered at '+width+'px');
    if(inspect && width===786)await inspect(await page.screenshot(),'D13 employer success popup');
  }
  await page.clock.runFor(1499);check(page.url()===url('employer') && await successPopup.isVisible(),'Review popup stays until 1.5 seconds');
  await page.clock.runFor(1);await page.waitForURL(base+`/employer/jobs/${f.reviewJob}/applications`);await page.locator('.candidate-list').waitFor();check(await page.getByRole('dialog').count()===0,'Review success returns to its candidate list at 1.5 seconds');
  await page.locator('.candidate-card .application-review-button[aria-busy="true"]').first().waitFor({state:'hidden'});
  check(await reviewCard(f.reviewApps[0]).getByRole('link',{name:'Xem đánh giá',exact:true}).isVisible() && await reviewCard(f.reviewApps[1]).getByRole('link',{name:'Đánh giá ứng viên',exact:true}).isVisible(),'Only the reviewed candidate changes to view');
  await candidates(f.reviewJob);check(await reviewCard(f.reviewApps[0]).getByRole('link',{name:'Xem đánh giá',exact:true}).getAttribute('href')===`/employer/applications/${f.reviewApps[0]}/reviews`,'Employer view label survives reload and keeps the exact review destination');
  await page.goto(base+`/employer/applications/${f.reviewApps[0]}`);await page.locator('.employer-application-review a[aria-busy="false"]').waitFor();check(await page.locator('.employer-application-review').getByRole('link',{name:'Xem đánh giá',exact:true}).isVisible(),'Employer detail also shows view for an existing own review');
  await candidates(f.reviewJob);await reviewCard(f.reviewApps[0]).getByRole('link',{name:'Xem đánh giá',exact:true}).click();await loaded();await page.clock.runFor(1600);
  check(page.url()===url('employer') && await page.getByRole('dialog').count()===0 && await page.getByRole('form',{name:'Gửi đánh giá'}).count()===0 && await count()===2,'Reopening submitted review does not repeat popup, redirect or submission');
  await candidates(f.reviewJob);await reviewCard(f.reviewApps[1]).getByRole('link',{name:'Đánh giá ứng viên',exact:true}).click();await loaded();await page.getByRole('radio',{name:'3 ★',exact:true}).check();await page.getByRole('button',{name:'Gửi đánh giá',exact:true}).click();await page.getByText('Đã gửi đánh giá.',{exact:true}).waitFor();
  check((await f.db.query('SELECT reviewee_id FROM reviews WHERE application_id=$1',[f.reviewApps[1]])).rows[0].reviewee_id===f.b.user_id,'Employer can rate a different student independently');
  await page.clock.runFor(1500);await page.waitForURL(base+`/employer/jobs/${f.reviewJob}/applications`);check(true,'Another candidate review returns to the same job list');await page.clock.resume();
  await logout();await login(f.b);await page.goto(base+`/student/applications/${f.reviewApps[1]}`);await page.getByRole('link',{name:'Đánh giá nhà tuyển dụng',exact:true}).waitFor();check(true,'Employer review alone does not mark the student as having reviewed');await page.goto(url());await page.getByRole('alert').waitFor();check(await page.getByRole('form').count()===0,'Unrelated student cannot read or submit review');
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
  check(await page.getByRole('form').count()===0,'Duplicate conflict hides stale form');await page.reload();await loaded();check(await page.getByText('Đánh giá ở phiên khác',{exact:true}).isVisible(),'Duplicate reload shows persisted winner');
  await page.route(pattern,route=>route.abort('failed'));await page.reload();await page.getByRole('alert').waitFor();check(await page.getByRole('button',{name:'Thử lại',exact:true}).isVisible(),'GET network error offers retry');await page.unroute(pattern);await page.getByRole('button',{name:'Thử lại',exact:true}).click();await loaded();
  await page.setViewportSize({width:360,height:800});await page.goto(url());await loaded();
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'360px review has no horizontal overflow');if(inspect)await inspect(await page.screenshot({fullPage:true}),'D13 mobile both reviews');
  check(errors.length===0,'No pageerror');return {passed:checks.length,checks};
}
