const KEY = 'student-jobs-v4-session';
let current = null;
const listeners = new Set();
const roles = ['STUDENT', 'EMPLOYER', 'ADMIN'];
// Client checks control UX only. Every protected backend request verifies JWT
// signature and reloads the current account from PostgreSQL.
function validSession(value) {
  try {
    if (!value || typeof value.access_token !== 'string' || value.user?.account_status !== 'ACTIVE' || !roles.includes(value.user?.role)) return false;
    const claims = JSON.parse(atob(value.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return claims.sub === value.user.user_id && claims.role === value.user.role && Number.isInteger(claims.exp) &&
      claims.exp * 1000 > Date.now() && claims.exp * 1000 <= Date.now() + 3600 * 1000;
  } catch { return false; }
}
try {
  const saved = JSON.parse(sessionStorage.getItem(KEY));
  if (validSession(saved)) current = saved;
  else sessionStorage.removeItem(KEY);
} catch { /* A disabled browser store still permits an in-memory session. */ }
export function getSession() { return current; }
export function subscribeSession(listener) { listeners.add(listener); return () => listeners.delete(listener); }
export function setSession(value) {
  current = validSession(value) ? { access_token: value.access_token, user: value.user } : null;
  try { if (current) sessionStorage.setItem(KEY, JSON.stringify(current)); else sessionStorage.removeItem(KEY); } catch { /* Memory fallback. */ }
  for (const listener of listeners) listener();
}
export function clearSessionForToken(token) { if (current?.access_token === token) setSession(null); }
export function tokenExpiresAt(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000; } catch { return 0; }
}
