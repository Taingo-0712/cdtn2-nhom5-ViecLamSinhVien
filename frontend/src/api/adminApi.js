import { httpClient } from './httpClient.js';
export function getAdminDashboard(options = {}) {
  return httpClient('/api/admin/dashboard',options);
}
export function getAdminJobs(filters,options = {}) {
  const query = new URLSearchParams();
  for (const [key,value] of Object.entries(filters)) if (value !== '') query.set(key,String(value));
  return httpClient('/api/admin/jobs?'+query,options);
}
export function getAdminJob(jobId,options = {}) {
  return httpClient(`/api/admin/jobs/${jobId}`,options);
}
export function moderateJob(jobId,patch) {
  return httpClient(`/api/admin/jobs/${jobId}/moderation`,{method:'PATCH',json:patch});
}
export function getAdminUsers(filters,options = {}) {
  const query = new URLSearchParams();
  for (const [key,value] of Object.entries(filters)) if (value !== '') query.set(key,String(value));
  return httpClient('/api/admin/users?'+query,options);
}
export function changeUserStatus(userId,patch) {
  return httpClient(`/api/admin/users/${userId}/status`,{method:'PATCH',json:patch});
}
export function getAdminCategories(filters,options = {}) {
  const query = new URLSearchParams();
  for (const [key,value] of Object.entries(filters)) if (value !== '') query.set(key,String(value));
  return httpClient('/api/admin/job-categories?'+query,options);
}
export function createCategory(name) {
  return httpClient('/api/admin/job-categories',{method:'POST',json:{name}});
}
export function updateCategory(categoryId,patch) {
  return httpClient(`/api/admin/job-categories/${categoryId}`,{method:'PATCH',json:patch});
}
