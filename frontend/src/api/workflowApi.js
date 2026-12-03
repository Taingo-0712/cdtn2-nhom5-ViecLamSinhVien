import {httpClient} from './httpClient.js';
export const changeJobStatus=(id,input)=>httpClient('/api/jobs/'+encodeURIComponent(id)+'/status',{method:'PATCH',json:input});
