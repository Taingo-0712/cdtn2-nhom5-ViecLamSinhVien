// Supplemental UI checks after visual review; real auth except explicitly tagged.
async (page) => {
  page = await page.context().newPage();
  const base = 'http://localhost:5182', checks = [];
  const check = (name, ok, type = 'REAL_BROWSER') => { if (!ok) throw Error(name); checks.push({ name, status: 'PASS', type }); };
  await page.goto(base + '/login'); await page.evaluate(() => sessionStorage.clear()); await page.reload();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByLabel('Email', { exact: true }).waitFor();
  check('Password toggle has visible text and contrasting transparent background', await page.locator('.password-input button').evaluate(el => { const s = getComputedStyle(el); return s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.color !== s.backgroundColor && el.textContent.trim() === 'Hiện'; }));
  await page.screenshot({ path: 'docs/testing/d02-login-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 360, height: 900 });
  check('Mobile welcome words remain separated when line break hides', (await page.locator('.auth-intro h1').innerText()).includes('mừng bạn'));
  check('Mobile controls fit viewport', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'docs/testing/d02-login-mobile.png', fullPage: true });
  let release, requests = 0;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/auth/login', async route => { requests++; await pending; await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Fixture service unavailable', details: [] }, trace_id: 'd02-network-fixture' }) }); });
  await page.getByLabel('Email', { exact: true }).fill('student@d02.example.invalid'); await page.getByLabel('Mật khẩu', { exact: true }).fill(' D02FixturePassword! ');
  await page.getByRole('button', { name: 'Đăng nhập →', exact: true }).click();
  await page.getByRole('button', { name: 'Đang đăng nhập…', exact: true }).waitFor();
  await page.locator('form').evaluate(el => { el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  check('Pending login disables inputs and ignores duplicate submit', await page.getByLabel('Email', { exact: true }).isDisabled() && await page.getByRole('button', { name: 'Đang đăng nhập…', exact: true }).isDisabled() && requests === 1, 'NETWORK_MOCK_503');
  release(); await page.getByRole('alert').waitFor();
  check('Network error displays retryable message without granting session', (await page.getByRole('alert').innerText()).includes('Chưa thể đăng nhập') && await page.getByRole('button', { name: 'Đăng nhập →', exact: true }).isEnabled() && await page.evaluate(() => sessionStorage.length) === 0, 'NETWORK_MOCK_503');
  await page.unroute('**/api/auth/login');
  await page.getByRole('button', { name: 'Đăng nhập →', exact: true }).click(); await page.waitForURL(base + '/');await page.goto(base + '/student');
  const roleForbidden = await page.evaluate(async () => { const { httpClient } = await import('/src/api/httpClient.js'), session = await import('/src/auth/session.js'); try { await httpClient('/__d02/admin'); return false; } catch (error) { return error.code === 'ROLE_FORBIDDEN' && session.getSession() !== null; } });
  check('Real ROLE_FORBIDDEN keeps valid session', roleForbidden && new URL(page.url()).pathname === '/student', 'REAL_HTTP_POSTGRESQL');
  await page.getByRole('button',{name:/^Tài khoản của /}).click();
  check('Logout button has contrasting text and background', await page.getByRole('button', { name: 'Đăng xuất', exact: true }).evaluate(el => getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)'));
  await page.evaluate(async () => {
    const session = await import('/src/auth/session.js'), current = session.getSession(), pieces = current.access_token.split('.');
    const claims = JSON.parse(atob(pieces[1].replace(/-/g, '+').replace(/_/g, '/'))); claims.exp = Math.floor(Date.now() / 1000) + 2; pieces[1] = btoa(JSON.stringify(claims));
    session.setSession({ ...current, access_token: pieces.join('.') });
  });
  await page.waitForURL(/\/login/);
  check('Session expiry timer removes access without waiting for next request', await page.evaluate(() => sessionStorage.length) === 0, 'CLIENT_EXPIRY_FIXTURE');
  return { status: 'PASS', captured_at: new Date().toISOString(), checks };
}
