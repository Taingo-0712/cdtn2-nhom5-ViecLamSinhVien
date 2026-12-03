'use strict';
const {getPool}=require('../config/db');
const {ApiError}=require('../middleware/errorHandler');
const {assertCurrentUser}=require('./authService');
const {applicationRepository}=require('../repositories/applicationRepository');
const {employerJobRepository}=require('../repositories/jobRepository');
const {workflowRepository}=require('../repositories/workflowRepository');
const {futureSlots}=require('./jobVisibility');
const {lifecycleBounds,vietnamDate}=require('./scheduleRules');
const databaseClock=async client=>(await client.query('SELECT clock_timestamp() AS now')).rows[0].now;
const invalid=message=>new ApiError(409,'INVALID_JOB_TRANSITION',message||'Không thể chuyển trạng thái tin theo yêu cầu.');
const reviewDto=row=>({...row,created_at:new Date(row.created_at).toISOString()});
function reviewParty(row,auth) {
  if(!row)throw new ApiError(404,'APPLICATION_NOT_FOUND','Không tìm thấy đơn ứng tuyển.');
  if(auth.role==='STUDENT' && auth.user_id===row.student_id)return row.employer_id;
  if(auth.role==='EMPLOYER' && auth.user_id===row.employer_id)return row.student_id;
  throw new ApiError(403,'RESOURCE_FORBIDDEN','Chỉ sinh viên của đơn và chủ tin được truy cập đánh giá.');
}
function workflowService({db,clock=databaseClock}={}) {
  const pool=()=>db||getPool();
  async function transaction(work) {
    for(let attempt=0;;attempt++) {
      const client=await pool().connect();
      try {
        await client.query('BEGIN');
        const result=await work(client);await client.query('COMMIT');return result;
      } catch(error) {
        await client.query('ROLLBACK').catch(()=>{});
        if(!['40P01','40001'].includes(error.code) || attempt>=2)throw error;
      } finally {client.release();}
    }
  }
  async function settle(client,job,rows,now) {
    if(job.status!=='RECRUITING' || !job.schedule_type || !job.time_slots.length)return;
    const repo=workflowRepository(client),applications=applicationRepository(client);
    const selections=await repo.selectedSlots(job.job_id);
    const {lastEnd}=lifecycleBounds(job),ended=lastEnd && now>=lastEnd;
    for(const row of rows) {
      if(row.status!=='PENDING')continue;
      const ids=new Set(selections.filter(s=>s.application_id===row.application_id).map(s=>s.job_slot_id));
      const selected=job.time_slots.filter(s=>ids.has(s.job_slot_id));
      // Before the job ends, missing historical selections have no guessed
      // deadline. At the known final end, every remaining PENDING is expired.
      if(!ended && (!selected.length || futureSlots({...job,time_slots:selected},now).length))continue;
      await applications.decide(row,'JOB_EXPIRED',now);row.status='JOB_EXPIRED';
    }
    if(ended) {
      const status=rows.some(row=>row.status==='APPROVED')?'FILLED':'EXPIRED';
      await repo.status(job.job_id,status,now);
      // Expiring PENDING rows already received their event above. Only approved
      // students are additionally affected by the automatic close of their job.
      for(const row of rows.filter(row=>row.status==='APPROVED'))
        await repo.notify(row,`Tin “${job.title}” đã kết thúc tuyển dụng (FILLED). Công việc chưa được xác nhận hoàn thành.`,now);
    }
  }
  return {
    async notifications(claims,q) {
      const client=await pool().connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const auth=assertCurrentUser(await applicationRepository(client).currentUser(claims.sub),claims);
        if(auth.role!=='STUDENT')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ sinh viên được xem thông báo của mình.');
        const result=await workflowRepository(client).notifications(auth.user_id,q);
        await client.query('COMMIT');return result;
      } catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
      finally {client.release();}
    },
    async reviews(claims,id) {
      const client=await pool().connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const repo=workflowRepository(client),applications=applicationRepository(client);
        const auth=assertCurrentUser(await applications.currentUser(claims.sub),claims);
        reviewParty(await repo.reviewContext(id),auth);
        const data=(await repo.reviews(id)).map(reviewDto);
        await client.query('COMMIT');return {data};
      } catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
      finally {client.release();}
    },
    async createReview(claims,id,input) {
      try {return await transaction(async client=>{
        const repo=workflowRepository(client),applications=applicationRepository(client),jobs=employerJobRepository(client);
        const initial=await repo.reviewContext(id);
        if(!initial)throw new ApiError(404,'APPLICATION_NOT_FOUND','Không tìm thấy đơn ứng tuyển.');
        const users=await applications.lockUsers([claims.sub,initial.student_id,initial.employer_id]);
        const auth=assertCurrentUser(users.find(u=>u.user_id===claims.sub),claims);
        reviewParty(initial,auth);
        await jobs.lockProfile(initial.employer_id);
        await repo.lockJob(initial.job_id);
        await applications.lock(id);
        // Re-read the relation and both statuses after all locks. Completion,
        // cancellation and account locking cannot race the eligibility check.
        const row=await repo.reviewContext(id),reviewee=reviewParty(row,auth);
        if(row.job_id!==initial.job_id || row.student_id!==initial.student_id || row.employer_id!==initial.employer_id)
          throw new ApiError(403,'RESOURCE_FORBIDDEN','Quan hệ đơn đã thay đổi. Vui lòng tải lại.');
        if(row.status!=='APPROVED' || row.job_status!=='COMPLETED')
          throw new ApiError(409,'REVIEW_NOT_ALLOWED','Chỉ đánh giá khi tin đã hoàn thành và đơn được duyệt.');
        return {data:reviewDto(await repo.createReview(id,auth.user_id,reviewee,input))};
      });} catch(error) {
        if(error.code==='23505' && error.constraint==='uq_reviews_application_reviewer')
          throw new ApiError(409,'REVIEW_ALREADY_EXISTS','Bạn đã đánh giá đơn này. Mỗi bên chỉ được đánh giá một lần.');
        throw error;
      }
    },
    async changeStatus(claims,id,input) {
      const result=await transaction(async client=>{
        const repo=workflowRepository(client),applications=applicationRepository(client),jobs=employerJobRepository(client);
        const users=await applications.lockUsers([claims.sub]);
        const auth=assertCurrentUser(users[0],claims);
        if(auth.role!=='EMPLOYER')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ nhà tuyển dụng được thay đổi trạng thái tin.');
        await jobs.lockProfile(auth.user_id);
        await repo.lockJob(id);
        const job=await jobs.find(id);
        if(!job)throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
        if(job.employer_id!==auth.user_id)throw new ApiError(403,'RESOURCE_FORBIDDEN','Bạn không sở hữu tin tuyển dụng này.');
        const rows=await repo.lockApplications(id),now=new Date(await clock(client));
        const {firstStart,lastEnd}=lifecycleBounds(job);
        // A delayed worker cannot let a manual operation bypass the real end.
        // Commit the automatic catch-up and ask the caller to reload its state.
        if(input.status!=='CANCELLED' && job.status==='RECRUITING' && lastEnd && now>=lastEnd) {
          await settle(client,job,rows,now);
          return {expired:true};
        }
        if(input.status==='FILLED') {
          if(job.status!=='RECRUITING')throw invalid();
          if(rows.some(row=>row.status==='PENDING'))throw new ApiError(409,'PENDING_APPLICATIONS_EXIST','Còn đơn chờ xét duyệt. Hãy xử lý từng đơn trước khi đóng tuyển.');
          if(!rows.some(row=>row.status==='APPROVED'))throw new ApiError(409,'NO_APPROVED_APPLICATION','Cần ít nhất một đơn đã được duyệt để đóng tuyển.');
        } else if(input.status==='COMPLETED') {
          if(job.status!=='FILLED')throw invalid('Chỉ xác nhận hoàn thành sau khi tin đã đóng tuyển.');
        } else {
          if(!['RECRUITING','FILLED'].includes(job.status))throw invalid();
          if(!firstStart)throw new ApiError(409,'JOB_CANCEL_WINDOW_UNDETERMINED','Tin không có lịch cấu trúc để xác định ngày ca đầu.');
          if(vietnamDate(now)>=vietnamDate(firstStart))throw new ApiError(409,'JOB_CANCEL_WINDOW_CLOSED','Chỉ được hủy trước ngày bắt đầu ca đầu tiên theo giờ Việt Nam.');
          if(rows.length && !input.cancel_reason)throw new ApiError(409,'CANCEL_REASON_REQUIRED','Tin đã có ứng viên. Vui lòng nhập lý do hủy.');
          for(const row of rows) {
            await repo.cancel(row);
            await repo.notify(row,`Nhà tuyển dụng đã hủy tin “${job.title}”. Lý do: ${input.cancel_reason}`,now);
          }
        }
        return {data:await repo.status(id,input.status,now,input.cancel_reason??null)};
      });
      if(result.expired)throw invalid('Tin đã hết lịch và được tự động cập nhật. Vui lòng tải lại.');
      const iso=value=>value?new Date(value).toISOString():null;
      return {data:{...result.data,completed_at:iso(result.data.completed_at),cancelled_at:iso(result.data.cancelled_at),updated_at:iso(result.data.updated_at)}};
    },
    reconcile(id) {return transaction(async client=>{
      const repo=workflowRepository(client);await repo.lockJob(id);
      const job=await employerJobRepository(client).find(id);
      if(!job || job.status!=='RECRUITING')return;
      const rows=await repo.lockApplications(id),now=new Date(await clock(client));
      await settle(client,job,rows,now);
    });},
    async sweep({shouldStop=()=>false}={}) {
      let after='0';const errors=[];
      while(!shouldStop()) {
        const batch=await workflowRepository(pool()).candidates(after,100);
        if(!batch.length)break;
        for(const {job_id:id} of batch) {
          if(shouldStop())break;
          try {await this.reconcile(id);}catch(error){errors.push(error);}
          after=id;
        }
      }
      if(errors.length)throw new AggregateError(errors,'LIFECYCLE_SWEEP_FAILED');
    },
  };
}
module.exports={workflowService};
