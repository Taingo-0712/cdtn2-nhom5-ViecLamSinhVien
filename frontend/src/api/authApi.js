import { httpClient } from './httpClient.js';
export function login(credentials) { return httpClient('/api/auth/login', { method: 'POST', json: credentials, skipAuth: true }); }
export function register(profile, logo) {
  if (!logo) return httpClient('/api/auth/register',{method:'POST',json:profile,skipAuth:true});
  const body = new FormData(); body.append('profile',JSON.stringify(profile)); body.append('logo',logo);
  return httpClient('/api/auth/register',{method:'POST',body,skipAuth:true});
}
export function businessIndustries(options = {}) { return httpClient('/api/business-industries',{...options,skipAuth:true}); }
