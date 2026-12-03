'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
test('D02 FE return-to allowlist: đúng role/ID; chặn redirect ngoài, encoded, traversal và route chưa có', async () => {
  const { safeReturnTo, loginDestination } = await import('../../frontend/src/auth/returnTo.js');
  assert.equal(safeReturnTo('/jobs/301', 'STUDENT'), '/jobs/301');
  assert.equal(safeReturnTo('/?keyword=abc&evil=1', 'STUDENT'), '/?keyword=abc');
  for (const role of ['STUDENT', 'EMPLOYER', 'ADMIN']) {
    const defaultPath = role === 'ADMIN' ? '/admin/dashboard' : role === 'EMPLOYER' ? '/employer/jobs' : '/';
    assert.equal(loginDestination(null, role), defaultPath);
    assert.equal(loginDestination('', role), defaultPath);
    assert.equal(loginDestination('/' + role.toLowerCase(), role), '/' + role.toLowerCase());
    assert.equal(loginDestination('//evil.invalid', role), defaultPath);
  }
  for (const value of ['https://evil.invalid', '//evil.invalid', '/\\evil.invalid', '/%2f%2fevil.invalid', '/jobs/01', '/jobs/0', '/jobs/9223372036854775808', '/jobs/301?return_url=https://evil.invalid', '/login', '/register', '/admin', '/jobs/301#apply', '/jobs/../admin', '\n/admin']) assert.equal(safeReturnTo(value, 'STUDENT'), null, value);
  assert.equal(loginDestination('/jobs/301', 'EMPLOYER'), '/employer/jobs');
  for(const path of ['/jobs/301','/jobs/301/apply','/student/applications','/student/availability','/student/recommendations','/student/recommendations?category_id=12&size=5'])assert.equal(loginDestination(path,'STUDENT'),path);
  for(const path of ['/admin','/employer/jobs/new','https://evil.invalid','/jobs/01'])assert.equal(loginDestination(path,'STUDENT'),'/');
  for (const path of ['/employer','/employer/jobs','/employer/jobs/new','/employer/profile','/employer/jobs/301/edit','/employer/jobs/301/applications','/employer/applications/401','/employer/applications/401/reviews']) assert.equal(loginDestination(path,'EMPLOYER'),path);
  assert.equal(loginDestination('/jobs/301', 'ADMIN'), '/admin/dashboard');
  for (const path of ['/admin','/admin/dashboard','/admin/users','/admin/jobs','/admin/job-categories']) assert.equal(loginDestination(path,'ADMIN'),path);
  assert.equal(safeReturnTo('/student/profile','STUDENT'),'/student/profile');
  assert.equal(safeReturnTo('/student/availability','STUDENT'),'/student/availability');
  assert.equal(safeReturnTo('/student/notifications','STUDENT'),'/student/notifications');
  for(const role of ['EMPLOYER','ADMIN'])assert.equal(safeReturnTo('/student/notifications',role),null);
  assert.equal(safeReturnTo('/student/notifications?recipient_id=1','STUDENT'),null);
  for(const url of ['/student/applications','/student/applications/401']) {
    assert.equal(safeReturnTo(url,'STUDENT'),url);
    for(const role of ['EMPLOYER','ADMIN'])assert.equal(safeReturnTo(url,role),null);
  }
  for(const url of ['/student/applications/01','/student/applications/9223372036854775808','/student/applications?student_id=1','/student/applications/401?download=true'])assert.equal(safeReturnTo(url,'STUDENT'),null);
  assert.equal(safeReturnTo('/student/recommendations?category_id=12&size=5&student_id=2','STUDENT'),'/student/recommendations?category_id=12&size=5');
  for(const role of ['EMPLOYER','ADMIN'])assert.equal(safeReturnTo('/student/recommendations',role),null);
  assert.equal(safeReturnTo('/employer/profile','EMPLOYER'),'/employer/profile');
  for(const url of ['/employer/jobs/301/applications','/employer/applications/401']) {
    assert.equal(safeReturnTo(url,'EMPLOYER'),url);
    for(const role of ['STUDENT','ADMIN'])assert.equal(safeReturnTo(url,role),null);
  }
  for(const url of ['/employer/jobs/01/applications','/employer/applications/9223372036854775808','/employer/applications/401?download=true'])assert.equal(safeReturnTo(url,'EMPLOYER'),null);
  assert.equal(safeReturnTo('/admin/users','ADMIN'),'/admin/users');
  assert.equal(safeReturnTo('/admin/dashboard','ADMIN'),'/admin/dashboard');
  for(const role of ['STUDENT','EMPLOYER'])assert.equal(safeReturnTo('/admin/dashboard',role),null);
  assert.equal(safeReturnTo('/admin/dashboard?role=ADMIN','ADMIN'),null);
  for (const role of ['STUDENT','EMPLOYER']) assert.equal(safeReturnTo('/admin/users',role),null);
  assert.equal(safeReturnTo('/admin/users?user_id=1','ADMIN'),null);
  for (const value of ['/employer/profile','/student/profile?user_id=1','/admin/profile']) assert.equal(safeReturnTo(value,'STUDENT'),null);
});
test('D16 FE return-to: review đúng role, không chuẩn hóa traversal/control thành route hợp lệ', async () => {
  const {safeReturnTo,loginDestination}=await import('../../frontend/src/auth/returnTo.js');
  for(const role of ['STUDENT','EMPLOYER']) {
    const path='/'+role.toLowerCase()+'/applications/401/reviews';
    assert.equal(safeReturnTo(path,role),path);
    for(const other of ['STUDENT','EMPLOYER','ADMIN'].filter(value=>value!==role))assert.equal(safeReturnTo(path,other),null);
    for(const bad of [path+'?user_id=1',path.replace('401','01'),path.replace('401','9223372036854775808')])assert.equal(safeReturnTo(bad,role),null);
  }
  for(const [value,role] of [['/jobs/../student','STUDENT'],['/./admin/dashboard','ADMIN'],['/employer/jobs/../profile','EMPLOYER'],['/student\t/profile','STUDENT'],['/student/profile?x=\n','STUDENT']])assert.equal(safeReturnTo(value,role),null,value);
  assert.equal(loginDestination('/jobs/401/apply','STUDENT'),'/jobs/401/apply');
});
test('D02 FE session: hết hạn/sai shape, logout, response token cũ không xóa session mới', async () => {
  const { getSession, setSession, clearSessionForToken } = await import('../../frontend/src/auth/session.js');
  const make = exp => ({ access_token: 'fixture.' + Buffer.from(JSON.stringify({ sub: '101', role: 'STUDENT', exp })).toString('base64url') + '.fixture', user: { user_id: '101', role: 'STUDENT', account_status: 'ACTIVE' } });
  setSession(make(Math.floor(Date.now() / 1000) - 1)); assert.equal(getSession(), null);
  setSession({ access_token: 'bad', user: { role: 'ADMIN' } }); assert.equal(getSession(), null);
  const first = make(Math.floor(Date.now() / 1000) + 3000), second = make(Math.floor(Date.now() / 1000) + 3500);
  setSession(first); assert.equal(getSession().user.role, 'STUDENT'); setSession(second);
  clearSessionForToken(first.access_token); assert.equal(getSession().access_token, second.access_token);
  clearSessionForToken(second.access_token); assert.equal(getSession(), null);
});
