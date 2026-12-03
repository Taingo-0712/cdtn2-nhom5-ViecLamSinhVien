import {httpClient} from './httpClient.js';
export const changeJobStatus=(id,input)=>httpClient('/api/jobs/'+encodeURIComponent(id)+'/status',{method:'PATCH',json:input});
export const getReviews=(id,options={})=>httpClient('/api/applications/'+encodeURIComponent(id)+'/reviews',options);
export const createReview=(id,input,options={})=>httpClient('/api/applications/'+encodeURIComponent(id)+'/reviews',{...options,method:'POST',json:input});
