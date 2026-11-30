import { httpClient } from './httpClient.js';
export function getAdminUsers(filters,options = {}) {
  const query = new URLSearchParams();
  for (const [key,value] of Object.entries(filters)) if (value !== '') query.set(key,String(value));
  return httpClient('/api/admin/users?'+query,options);
}
export function changeUserStatus(userId,patch) {
  return httpClient(`/api/admin/users/${userId}/status`,{method:'PATCH',json:patch});
}
