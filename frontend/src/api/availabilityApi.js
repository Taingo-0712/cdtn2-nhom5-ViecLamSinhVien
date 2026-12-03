import {httpClient} from './httpClient.js';
export const getAvailability=options=>httpClient('/api/student/availability',options);
export const saveAvailability=(slots,options)=>httpClient('/api/student/availability',{...options,method:'PUT',json:{slots}});
export const getRecommendations=(params,options)=>httpClient('/api/student/job-recommendations?'+new URLSearchParams(params),options);
