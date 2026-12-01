import {httpClient} from './httpClient.js';
export const createJob=input=>httpClient('/api/jobs',{method:'POST',json:input});
export const updateJob=(id,input)=>httpClient('/api/jobs/'+encodeURIComponent(id),{method:'PATCH',json:input});
export function getJobCategories({scope='selection',...options}={}) {
  return httpClient('/api/job-categories?'+new URLSearchParams({scope}),{...options,skipAuth:true});
}
export function getEmployerJobs({page=1,size=20,status,moderation_status}={},options={}) {
  const query = new URLSearchParams({page:String(page),size:String(size)});
  if (status) query.set('status',status);
  if (moderation_status) query.set('moderation_status',moderation_status);
  return httpClient('/api/employer/jobs?'+query,options);
}
export function getJobs({page=1,size=6,status,signal}={}) {
  const query=new URLSearchParams({page:String(page),size:String(size)});
  if (status) query.set('status',status);
  return httpClient(`/api/jobs?${query}`,{signal});
}
export async function getJobById(jobId,{signal}={}) {
  let serverTime,editLocked;
  const payload=await httpClient(`/api/jobs/${encodeURIComponent(jobId)}`,{signal,onResponse:response=>{serverTime=Date.parse(response.headers.get('Date'));editLocked=response.headers.get('X-Job-Edit-Locked')==='true';}});
  return {...payload,editLocked,serverTime:Number.isFinite(serverTime)?serverTime:Date.now()};
}
