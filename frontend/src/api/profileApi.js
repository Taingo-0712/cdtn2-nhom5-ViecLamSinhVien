import { httpClient } from './httpClient.js';
export function getProfile(role, options = {}) { return httpClient(`/api/${role.toLowerCase()}/profile`,options); }
export function updateProfile(role, profile, logo) {
  if (!logo) return httpClient(`/api/${role.toLowerCase()}/profile`,{method:'PATCH',json:profile});
  const body = new FormData(); body.append('profile',JSON.stringify(profile)); body.append('logo',logo);
  return httpClient(`/api/${role.toLowerCase()}/profile`,{method:'PATCH',body});
}
export function getProfileLogo(url, options = {}) { return httpClient(url,{...options,responseType:'blob'}); }
