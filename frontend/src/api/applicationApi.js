import {httpClient} from './httpClient.js';
export function applyToJob(jobId,ids,file) {
  const body=new FormData();body.append('selected_slot_ids',JSON.stringify(ids));
  if(file)body.append('cv',file);
  return httpClient(`/api/jobs/${encodeURIComponent(jobId)}/applications`,{method:'POST',body});
}
