import { compatibleJobSearch } from '../api/jobSearchParams.js';
export const roleHome = { STUDENT: '/student', EMPLOYER: '/employer', ADMIN: '/admin' };
export function safeReturnTo(value, role) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\x00-\x1f\x7f]/.test(value) || /[\\\s%#]/.test(value.split('?')[0])) return null;
  let url;
  try { url = new URL(value, 'https://internal.invalid'); } catch { return null; }
  if (url.origin !== 'https://internal.invalid' || url.hash || url.pathname !== value.split('?')[0]) return null;
  if (url.pathname === '/') {
    const search = compatibleJobSearch(url.search);
    return '/' + (search.size ? '?' + search : '');
  }
  if (url.pathname === roleHome[role] && !url.search) return url.pathname;
  if (role === 'STUDENT' && ['/student/availability','/student/notifications'].includes(url.pathname) && !url.search) return url.pathname;
  const studentApplication=/^\/student\/applications(?:\/([1-9]\d{0,18}))?$/.exec(url.pathname);
  if(role==='STUDENT' && studentApplication && (!studentApplication[1] || BigInt(studentApplication[1])<=9223372036854775807n) && !url.search)return url.pathname;
  if (role === 'STUDENT' && url.pathname==='/student/recommendations') {
    const clean=compatibleJobSearch(url.search);
    for(const key of [...clean.keys()])if(!['category_id','city','locations','page','size'].includes(key))clean.delete(key);
    return url.pathname+(clean.size?'?'+clean:'');
  }
  if (role === 'ADMIN' && ['/admin/dashboard','/admin/users','/admin/job-categories','/admin/jobs'].includes(url.pathname) && !url.search) return url.pathname;
  if (role === 'EMPLOYER' && ['/employer/jobs','/employer/jobs/new'].includes(url.pathname) && !url.search) return url.pathname;
  const editJob=/^\/employer\/jobs\/([1-9]\d{0,18})\/edit$/.exec(url.pathname);
  if(role==='EMPLOYER' && editJob && BigInt(editJob[1])<=9223372036854775807n && !url.search)return url.pathname;
  const applications=/^\/employer\/(?:jobs\/([1-9]\d{0,18})\/applications|applications\/([1-9]\d{0,18}))$/.exec(url.pathname);
  if(role==='EMPLOYER' && applications && BigInt(applications[1]||applications[2])<=9223372036854775807n && !url.search)return url.pathname;
  if (['STUDENT','EMPLOYER'].includes(role) && url.pathname === roleHome[role]+'/profile' && !url.search) return url.pathname;
  const review = /^\/(student|employer)\/applications\/([1-9]\d{0,18})\/reviews$/.exec(url.pathname);
  if (review && review[1].toUpperCase() === role && BigInt(review[2]) <= 9223372036854775807n && !url.search) return url.pathname;
  const job = /^\/jobs\/([1-9]\d{0,18})(?:\/apply)?$/.exec(url.pathname);
  if (role === 'STUDENT' && job && BigInt(job[1]) <= 9223372036854775807n && !url.search) return url.pathname;
  return null;
}
export function loginDestination(value, role) {
  const defaultPath = {STUDENT:'/',ADMIN:'/admin/dashboard',EMPLOYER:'/employer/jobs'}[role];
  if (!value) return defaultPath || '/';
  return safeReturnTo(value, role) || defaultPath || roleHome[role] || '/';
}
export function loginUrl(returnTo) { return '/login?' + new URLSearchParams({ return_to: returnTo }); }
