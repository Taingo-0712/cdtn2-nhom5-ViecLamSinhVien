'use strict';
const {getPool}=require('../config/db');
const {ApiError}=require('../middleware/errorHandler');
const {assertCurrentUser}=require('./authService');
const {employerJobRepository}=require('../repositories/jobRepository');
const {applicationRepository,applicationDto}=require('../repositories/applicationRepository');
const {isPublicJob,futureSlots}=require('./jobVisibility');
const {cvStorageService,validateCv}=require('./cvStorageService');
// A weekly slot can have both past occurrences and another future occurrence.
function startedSlots(job,slots,now) {
  if(job.schedule_type==='ONE_TIME')return slots.filter(s=>new Date(s.start_at)<=now);
  if(job.schedule_type!=='WEEKLY' || !job.schedule_start_date)return [];
  return slots.filter(s=>{
    const first=new Date(job.schedule_start_date+'T00:00:00Z');
    first.setUTCDate(first.getUTCDate()+(s.day_of_week-(first.getUTCDay()||7)+7)%7);
    const date=first.toISOString().slice(0,10);
    return (!job.schedule_end_date || date<=job.schedule_end_date) && new Date(date+'T'+s.start_time+':00+07:00')<=now;
  });
}
function applicationService({db,cvStorage}={}) {
  const storage=cvStorage||cvStorageService();
  // Count, page, ownership and schedule share a read-only database snapshot.
  async function read(claims,work) {
    const client=await (db||getPool()).connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const repo=applicationRepository(client),auth=assertCurrentUser(await repo.currentUser(claims.sub),claims);
      const result=await work(repo,auth);await client.query('COMMIT');return result;
    } catch(error) {await client.query('ROLLBACK').catch(()=>{});throw error;}
    finally {client.release();}
  }
  async function owned(repo,auth,id) {
    const row=await repo.find(id);
    if(!row)throw new ApiError(404,'APPLICATION_NOT_FOUND','Không tìm thấy đơn ứng tuyển.');
    if(!(auth.role==='STUDENT' && row.student_id===auth.user_id || auth.role==='EMPLOYER' && row.employer_id===auth.user_id))
      throw new ApiError(403,'RESOURCE_FORBIDDEN','Bạn không có quyền xem đơn ứng tuyển này.');
    return row;
  }
  function dto(row,detail=false,includeStudent=true) {
    const slots=row.selected_slots.map(s=>s.start_at?{...s,start_at:new Date(s.start_at).toISOString(),end_at:new Date(s.end_at).toISOString(),
      approval_effect:row.status!=='APPROVED'?'NOT_APPROVED':new Date(s.start_at)>new Date(row.decided_at)?'EFFECTIVE':'PASSED_BEFORE_APPROVAL'}:s);
    const result=applicationDto(row,slots);
    if(includeStudent)result.student={user_id:row.student_id,full_name:row.full_name};
    if(detail)result.job={job_id:row.job_id,title:row.title,status:row.job_status,employer_id:row.employer_id,
      schedule_type:row.schedule_type,schedule_start_date:row.schedule_start_date,schedule_end_date:row.schedule_end_date,
      cancelled_at:row.cancelled_at?new Date(row.cancelled_at).toISOString():null,cancel_reason:row.cancel_reason};
    return result;
  }
  return {
    async decide(claims,id,input) {
      const client=await (db||getPool()).connect();
      let committed=false;
      try {
        await client.query('BEGIN');
        const repo=applicationRepository(client),jobs=employerJobRepository(client);
        const initial=await repo.find(id);
        if(!initial)throw new ApiError(404,'APPLICATION_NOT_FOUND','Không tìm thấy đơn ứng tuyển.');
        const users=await repo.lockUsers([claims.sub,initial.employer_id,initial.student_id]);
        const auth=assertCurrentUser(users.find(u=>u.user_id===claims.sub),claims);
        if(auth.role!=='EMPLOYER')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ nhà tuyển dụng được quyết định đơn.');
        if(initial.employer_id!==auth.user_id)throw new ApiError(403,'RESOURCE_FORBIDDEN','Bạn không sở hữu tin tuyển dụng này.');
        await jobs.lockProfile(auth.user_id);
        const job=await jobs.find(initial.job_id,{lock:true});
        const row=await repo.lock(id);
        if(!job || job.employer_id!==auth.user_id || !row || row.job_id!==initial.job_id || row.student_id!==initial.student_id)
          throw new ApiError(403,'RESOURCE_FORBIDDEN','Quyền sở hữu đơn đã thay đổi. Vui lòng tải lại.');
        if(row.status!=='PENDING')throw new ApiError(409,row.status==='JOB_EXPIRED'?'APPLICATION_EXPIRED':'APPLICATION_ALREADY_DECIDED','Đơn không còn chờ xét duyệt.');
        if(job.status!=='RECRUITING')throw new ApiError(409,'JOB_NOT_RECRUITING','Tin không còn đang tuyển.');
        if(input.status==='APPROVED' && users.find(u=>u.user_id===row.student_id)?.account_status==='LOCKED')
          throw new ApiError(403,'ACCOUNT_LOCKED','Không thể duyệt mới sinh viên đang bị khóa.',[{field:'student_id',message:'Tài khoản sinh viên đã bị khóa.'}]);
        const current=await repo.find(id);
        const selected=job.time_slots.filter(s=>current.selected_slots.some(x=>x.job_slot_id===s.job_slot_id));
        // Read the wall clock after all locks, never the transaction start time.
        const now=(await client.query('SELECT clock_timestamp() AS now')).rows[0].now;
        if(job.schedule_type!==null && !futureSlots({...job,time_slots:selected},now).length) {
          await repo.decide(row,'JOB_EXPIRED',now);
          await client.query('COMMIT');committed=true;
          throw new ApiError(409,'APPLICATION_EXPIRED','Đơn đã hết mọi ca làm tương lai.');
        }
        const past=startedSlots(job,selected,now);
        if(input.status==='APPROVED' && past.length && !input.confirm_late_approval)
          throw new ApiError(409,'LATE_APPROVAL_CONFIRMATION_REQUIRED','Có ca đã bắt đầu. Chỉ các lần bắt đầu sau thời điểm duyệt có hiệu lực.',past.map(s=>({field:'selected_slots',message:`Ca #${s.job_slot_id} có lần đã bắt đầu trước khi duyệt.`})));
        await repo.decide(row,input.status,now);
        const data=dto(await repo.find(id),true);
        await client.query('COMMIT');committed=true;return {data};
      } catch(error) {if(!committed)await client.query('ROLLBACK').catch(()=>{});throw error;}
      finally {client.release();}
    },
    listStudent(claims,q) {return read(claims,async(repo,auth)=>{
      if(auth.role!=='STUDENT')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ sinh viên được xem danh sách đơn của mình.');
      const {rows,meta}=await repo.listStudent(auth.user_id,q);return {data:rows.map(row=>dto(row,true,false)),meta};
    });},
    list(claims,id,q) {return read(claims,async(repo,auth)=>{
      if(auth.role!=='EMPLOYER')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ nhà tuyển dụng được xem danh sách ứng viên.');
      const owner=await repo.employer(id);
      if(!owner)throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      if(owner!==auth.user_id)throw new ApiError(403,'RESOURCE_FORBIDDEN','Bạn không sở hữu tin tuyển dụng này.');
      const {rows,meta}=await repo.list(id,q);return {data:rows.map(row=>dto(row)),meta};
    });},
    detail(claims,id) {return read(claims,async(repo,auth)=>({data:dto(await owned(repo,auth,id),true)}));},
    cv(claims,id) {return read(claims,async(repo,auth)=>{
      const row=await owned(repo,auth,id);
      if(row.cv_storage_key===null)throw new ApiError(404,'CV_NOT_FOUND','Ứng viên không nộp CV');
      return storage.read(row.cv_storage_key,row.cv_size_bytes);
    });},
    async apply(claims,id,ids,file) {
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
