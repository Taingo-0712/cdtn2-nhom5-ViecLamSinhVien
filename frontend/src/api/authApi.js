import { httpClient } from './httpClient.js';
export function login(credentials, options = {}) { return httpClient('/api/auth/login', { ...options, method: 'POST', json: credentials, skipAuth: true }); }
export function register(profile, logo, options = {}) {
  if (!logo) return httpClient('/api/auth/register',{...options,method:'POST',json:profile,skipAuth:true});
  const body = new FormData(); body.append('profile',JSON.stringify(profile)); body.append('logo',logo);
  return httpClient('/api/auth/register',{...options,method:'POST',body,skipAuth:true});
}
export function businessIndustries(options = {}) { return httpClient('/api/business-industries',{...options,skipAuth:true}); }
