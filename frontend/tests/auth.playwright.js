// Run using Edge Playwright MCP browser_run_code_unsafe(filename).
async (page) => {
  page = await page.context().newPage();
  const base = 'http://localhost:5182', checks = [], errors = [], loginRequests = [], applications = [];
  const check = (name, pass, type = 'REAL_HTTP_POSTGRESQL') => { if (!pass) throw Error(name + ' at ' + page.url()); checks.push({ name, status: 'PASS', type }); };
  const onError = error => errors.push(error.message);
  const onRequest = request => { const u = new URL(request.url()); if (u.pathname === '/api/auth/login') loginRequests.push(request); if (request.method() === 'POST' && u.pathname.includes('applications')) applications.push(u.pathname); };
  page.on('pageerror', onError); page.on('request', onRequest);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.clearDeviceMetricsOverride');
  await page.unrouteAll({ behavior: 'wait' }); await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/login'); await page.evaluate(() => sessionStorage.clear()); await page.reload();
  await page.getByRole('heading', { name: 'Đăng nhập', exact: true }).waitFor();
  check('Guest sees one login form without role selector and a registration link', await page.locator('form').count() === 1 && await page.locator('select').count() === 0 && await page.locator('a[href="/register"]').count() === 1);
  await page.screenshot({ path: 'docs/testing/d02-login-desktop.png', fullPage: true });
  await page.getByLabel('Email', { exact: true }).fill('student@d02.example.invalid');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Hiện mật khẩu', exact: true }).click();
  check('Password reveal is explicit and reversible', await page.locator('#login-password').getAttribute('type') === 'text');
  await page.getByRole('button', { name: 'Ẩn mật khẩu', exact: true }).click();
  check('Password hidden again', await page.locator('#login-password').getAttribute('type') === 'password');
  await page.getByRole('button', { name: 'Đăng nhập →', exact: true }).click();
  await page.getByRole('alert').waitFor();
  check('Wrong credentials show generic message, stay on login without session', (await page.getByRole('alert').innerText()).includes('Email hoặc mật khẩu không đúng') && new URL(page.url()).pathname === '/login' && await page.evaluate(() => sessionStorage.getItem('student-jobs-v4-session')) === null);
  async function signIn(role, returnTo = '?return_to=' + encodeURIComponent('/' + role)) {
    await page.goto(base + '/login' + returnTo); await page.getByLabel('Email', { exact: true }).fill(role + '@d02.example.invalid');
    await page.getByLabel('Mật khẩu', { exact: true }).fill(' D02FixturePassword! ');
    await page.getByRole('button', { name: 'Đăng nhập →', exact: true }).click();
  }
  async function signOut() { await page.getByRole('button',{name:/^Tài khoản của /}).click();await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click(); await page.locator('.header-auth a[href="/login"], #login-title').first().waitFor(); }
  for (const role of ['student', 'employer', 'admin']) {
    const defaultPath=role==='admin'?'/admin/dashboard':role==='employer'?'/employer/jobs':'/';
    await signIn(role, ''); await page.waitForURL(base + defaultPath);
    check('Direct login destination for ' + role, new URL(page.url()).pathname === defaultPath);
    await page.reload(); await page.getByRole('button',{name:/^Tài khoản của /}).waitFor();
    check('Reload preserves tab session for ' + role, new URL(page.url()).pathname === defaultPath);
    await page.goto(base + (role === 'student' ? '/admin' : '/student')); await page.waitForURL(base + '/' + role);
    check('Wrong role route redirects ' + role + ' to own landing', await page.getByRole('heading', { name: 'Đăng nhập thành công', exact: true }).isVisible());
    await signOut();
    check('Logout clears session for ' + role, await page.evaluate(() => sessionStorage.getItem('student-jobs-v4-session')) === null);
  }
  await page.goto(base + '/admin'); await page.waitForURL(/\/login\?return_to=/);
  check('Guest protected route requires login and preserves internal path', new URL(page.url()).searchParams.get('return_to') === '/admin');
  await signIn('student', '?return_to=%2Fadmin'); await page.waitForURL(base + '/');
  check('Student cannot use Admin return-to', new URL(page.url()).pathname === '/'); await signOut();
  for (const route of ['https://evil.invalid/path', '//evil.invalid', '/%2f%2fevil.invalid', '/login', '/jobs/01']) {
    await signIn('student', '?return_to=' + encodeURIComponent(route)); await page.waitForURL(base + '/');
    check('Reject unsafe return-to ' + route, new URL(page.url()).origin === base && new URL(page.url()).pathname === '/'); await signOut();
  }
  await page.goto(base + '/jobs/301'); await page.getByRole('link', { name: 'Đăng nhập để ứng tuyển →', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Đăng nhập để ứng tuyển →', exact: true }).click();
  check('Guest apply preserves exact job ID', new URL(page.url()).pathname === '/login' && new URL(page.url()).searchParams.get('return_to') === '/jobs/301');
  const detailResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/jobs/301' && !!response.request().headers()['authorization']);
  await page.getByLabel('Email', { exact: true }).fill('student@d02.example.invalid'); await page.getByLabel('Mật khẩu', { exact: true }).fill(' D02FixturePassword! '); await page.getByRole('button', { name: 'Đăng nhập →', exact: true }).click();
  await page.waitForURL(base + '/jobs/301'); const detail = await detailResponse; await page.getByRole('heading', { name: 'Nhân viên pha chế bán thời gian', exact: true }).waitFor();
  check('Student returns to exact job and re-fetches API-10 with verified Bearer', detail.status() === 200);
  check('Returning never submits CV/application or opens an application form', applications.length === 0 && await page.locator('input[type="file"]').count() === 0);
  await signOut();
  await signIn('employer', '?return_to=%2Fjobs%2F301'); await page.waitForURL(base + '/employer/jobs');
  check('Employer apply return-to goes to job management', new URL(page.url()).pathname === '/employer/jobs'); await signOut();
  // A public visibility change is simulated only in the browser transport.
  await page.route('**/api/jobs/301', route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'JOB_NOT_FOUND', message: 'Tin không còn công khai.', details: [] }, trace_id: 'd02-browser-fixture' }) }));
  await signIn('student', '?return_to=%2Fjobs%2F301'); await page.waitForURL(base + '/jobs/301');
  await page.getByRole('heading', { name: 'Không tìm thấy tin tuyển dụng', exact: true }).waitFor();
  check('Job changed visibility after login shows 404 and no application', applications.length === 0 && await page.locator('input[type="file"]').count() === 0, 'NETWORK_MOCK_404');
  await page.unroute('**/api/jobs/301'); await signOut();
  await signIn('student'); await page.waitForURL(base + '/student');
  const expired = await page.evaluate(async () => {
    const session = await import('/src/auth/session.js'), { httpClient } = await import('/src/api/httpClient.js');
    const value = session.getSession(), pieces = value.access_token.split('.');
    pieces[2] = (pieces[2][0] === 'a' ? 'b' : 'a') + pieces[2].slice(1);
    session.setSession({ ...value, access_token: pieces.join('.') });
    try { await httpClient('/__d02/student'); return false; } catch (error) { return error.status === 401 && error.code === 'INVALID_TOKEN' && session.getSession() === null; }
  });
  await page.waitForURL(/\/login/); check('Real invalid-signature 401 clears session and protected page', expired);
  await signIn('student'); await page.waitForURL(base + '/student');
  await page.route('**/__d02/student', route => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'ACCOUNT_LOCKED', message: 'Tài khoản đã bị khóa.', details: [] }, trace_id: 'd02-browser-fixture' }) }));
  const locked = await page.evaluate(async () => { const { httpClient } = await import('/src/api/httpClient.js'); try { await httpClient('/__d02/student'); return false; } catch (error) { return error.status === 403 && error.code === 'ACCOUNT_LOCKED'; } });
  await page.waitForURL(/\/login/); check('ACCOUNT_LOCKED response clears session and protected page', locked && await page.evaluate(() => sessionStorage.getItem('student-jobs-v4-session')) === null, 'NETWORK_MOCK_403');
  await page.unroute('**/__d02/student');
  await signIn('student'); await page.waitForURL(base + '/student');
  await page.evaluate(() => { const key = 'student-jobs-v4-session', value = JSON.parse(sessionStorage.getItem(key)), pieces = value.access_token.split('.'); const claims = JSON.parse(atob(pieces[1].replace(/-/g, '+').replace(/_/g, '/'))); claims.exp = 1; pieces[1] = btoa(JSON.stringify(claims)); value.access_token = pieces.join('.'); sessionStorage.setItem(key, JSON.stringify(value)); });
  await page.reload(); await page.waitForURL(/\/login/);
  check('Expired persisted session is discarded on reload', await page.evaluate(() => sessionStorage.getItem('student-jobs-v4-session')) === null, 'CLIENT_EXPIRY_FIXTURE');
  check('Login requests contain only email/password', loginRequests.every(request => Object.keys(request.postDataJSON()).sort().join(',') === 'email,password'));
  for (const width of [360, 390, 768, 1440]) {
    await page.goto(base + '/login'); await page.setViewportSize({ width, height: 900 }); await page.getByLabel('Email', { exact: true }).waitFor();
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('input,form button')].every(element => { const r = element.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }));
    check('Login responsive no overflow at ' + width, fits, 'REAL_BROWSER_LAYOUT');
    if (width === 360) await page.screenshot({ path: 'docs/testing/d02-login-mobile.png', fullPage: true });
  }
  check('No JavaScript runtime errors', errors.length === 0, 'REAL_BROWSER_RUNTIME');
  page.off('pageerror', onError); page.off('request', onRequest);
  return { status: 'PASS', captured_at: new Date().toISOString(), frontend: base, backend: 'http://localhost:8092', database: 'd02_fixture + TEMP d01_fixture on 127.0.0.1:55437', checks, runtime_errors: errors, application_posts: applications.length, login_request_count: loginRequests.length, source_database: 'NOT_USED', pending_regression: ['D03 registration', 'D15 API-37 integration', 'D08/D16 real application flow'] };
}
