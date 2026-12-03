import {httpClient} from './httpClient.js';
export function getStudentApplications(filters,options) {
  const query=new URLSearchParams();
  for(const [key,value] of Object.entries(filters))if(value!=='')query.set(key,value);
  return httpClient(`/api/student/applications?${query}`,options);
}
export function getJobApplications(jobId,filters,options) {
  const query=new URLSearchParams();
  for(const [key,value] of Object.entries(filters))if(value!=='')query.set(key,value);
  return httpClient(`/api/jobs/${encodeURIComponent(jobId)}/applications?${query}`,options);
}
export function getApplication(id,options) {return httpClient(`/api/applications/${encodeURIComponent(id)}`,options);}
export function getApplicationCv(id,options) {return httpClient(`/api/applications/${encodeURIComponent(id)}/cv`,{...options,responseType:'blob'});}
export function decideApplication(id,json,options) {return httpClient(`/api/applications/${encodeURIComponent(id)}/status`,{...options,method:'PATCH',json});}
export function applyToJob(jobId,ids,file) {
  const body=new FormData();body.append('selected_slot_ids',JSON.stringify(ids));
  if(file)body.append('cv',file);
  return httpClient(`/api/jobs/${encodeURIComponent(jobId)}/applications`,{method:'POST',body});
}
