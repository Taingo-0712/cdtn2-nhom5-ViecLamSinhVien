import {httpClient} from './httpClient.js';
export function getJobCategories({scope='selection',...options}={}) {
  return httpClient('/api/job-categories?'+new URLSearchParams({scope}),{...options,skipAuth:true});
}
export function getJobs({page=1,size=6,status,signal}={}) {
  const query=new URLSearchParams({page:String(page),size:String(size)});
  if (status) query.set('status',status);
  return httpClient(`/api/jobs?${query}`,{signal});
}
export async function getJobById(jobId,{signal}={}) {
  let serverTime;
  const payload=await httpClient(`/api/jobs/${encodeURIComponent(jobId)}`,{signal,onResponse:response=>{serverTime=Date.parse(response.headers.get('Date'));}});
  return {...payload,serverTime:Number.isFinite(serverTime)?serverTime:Date.now()};
}
