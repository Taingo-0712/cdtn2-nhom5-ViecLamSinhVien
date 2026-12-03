'use strict';
const {getPool}=require('../config/db');
const {ApiError}=require('../middleware/errorHandler');
const {assertCurrentUser}=require('./authService');
const {employerJobRepository}=require('../repositories/jobRepository');
const {applicationRepository}=require('../repositories/applicationRepository');
const {isPublicJob,futureSlots}=require('./jobVisibility');
const {cvStorageService,validateCv}=require('./cvStorageService');
function applicationService({db,cvStorage}={}) {
  const storage=cvStorage||cvStorageService();
  return {async apply(claims,id,ids,file) {
    if(file)validateCv(file);
    let client,key=null,committed=false;
    try {
      client=await (db||getPool()).connect();await client.query('BEGIN');
      const repo=applicationRepository(client),jobs=employerJobRepository(client);
      const owner=await repo.employer(id);
      if(!owner)throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      const users=await repo.lockUsers([claims.sub,owner]);
      const auth=assertCurrentUser(users.find(u=>u.user_id===claims.sub),claims);
      if(auth.role!=='STUDENT')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ sinh viên được ứng tuyển.');
      await jobs.lockProfile(owner);
      const job=await jobs.find(id,{lock:true});
      if(!job || job.employer_id!==owner || !isPublicJob(job))throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      if(job.status!=='RECRUITING')throw new ApiError(409,'JOB_NOT_RECRUITING','Tin đã ngừng nhận đơn.');
      if(await jobs.hasApplications(id,auth.user_id))throw new ApiError(409,'APPLICATION_ALREADY_EXISTS','Bạn đã ứng tuyển tin này.');
      const selected=job.time_slots.filter(s=>ids.includes(s.job_slot_id));
      if(selected.length!==ids.length || (job.time_slots.length && !ids.length) || (!job.time_slots.length && job.schedule_type!==null))throw new ApiError(400,'VALIDATION_ERROR','Chọn ít nhất một ca thuộc đúng tin tuyển dụng.');
      if(file)key=await storage.save(file);
      // clock_timestamp is read after locks and file I/O, immediately before INSERT.
      const now=(await client.query('SELECT clock_timestamp() AS now')).rows[0].now;
      const future=new Set(futureSlots(job,now).map(s=>s.job_slot_id));
      if(selected.some(s=>!future.has(s.job_slot_id)))throw new ApiError(409,'SHIFT_ALREADY_STARTED','Ca đã bắt đầu hoặc hết hiệu lực. Vui lòng chọn lại.');
      const data=await repo.insert(id,auth.user_id,key,file,selected,now);
      await client.query('COMMIT');committed=true;return {data};
    } catch(error) {
      if(client)await client.query('ROLLBACK').catch(()=>{});
      if(key && !committed)await storage.remove(key).catch(()=>console.error('CV_CLEANUP_FAILED'));
      if(error instanceof ApiError)throw error;
      if(error.code==='23505' && error.constraint==='uq_applications_student_job')throw new ApiError(409,'APPLICATION_ALREADY_EXISTS','Bạn đã ứng tuyển tin này.');
      throw new ApiError(500,'APPLICATION_SAVE_FAILED','Chưa lưu được đơn ứng tuyển. Vui lòng thử lại.');
    } finally {client?.release();}
  }};
}
module.exports={applicationService};
