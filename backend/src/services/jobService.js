'use strict';
const {ApiError}=require('../middleware/errorHandler');
const {summary,detail}=require('../repositories/jobRepository');
const {eligibleForList,canReadPublicDetail,hasFutureSlot}=require('./jobVisibility');
const {validateSchedule,matchesSchedule}=require('./scheduleRules');
const keywordText=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('vi').replace(/đ/g,'d');
function jobService(repository) {
  return {
    async list(q) {
      await repository.validateLocations(q.locations);
      const jobs=await repository.read(q);
      const now=new Date();
      // Fold Vietnamese case/diacritics without changing the displayed content.
      const keyword=q.keyword===undefined?undefined:keywordText(q.keyword),city=q.city?.toLocaleLowerCase('vi');
      const all=jobs.filter(job=>eligibleForList(job,q.status,now) &&
        (!keyword || keywordText(job.title).includes(keyword) || keywordText(job.description).includes(keyword)) &&
        (!city || job.city.toLocaleLowerCase('vi')===city) && matchesSchedule(job,q));
      return {data:all.slice((q.page-1)*q.size,q.page*q.size).map(summary),meta:{page:q.page,size:q.size,total_elements:all.length,total_pages:Math.ceil(all.length/q.size)}};
    },
    async detail(id) {
      const job=(await repository.read()).find(job=>job.job_id===id);
      if (!job || !canReadPublicDetail(job)) throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      return {data:detail(job)};
    },
  };
}
function employerJobService({db,demoAutoApproveAdminId=null} = {}) {
  const {getPool} = require('../config/db');
  const {employerJobRepository} = require('../repositories/jobRepository');
  const {jobCategoryRepository} = require('../repositories/jobCategoryRepository');
  const {recheckAuthAfterLock,assertCurrentUser} = require('./authService');
  const {userRepository} = require('../repositories/userRepository');
  const {adminRepository} = require('../repositories/adminRepository');
  const {ownerDetail}=require('../repositories/jobRepository');
  const {jobInput,scheduleFields}=require('../validators/jobInputValidator');
  const pool = () => db || getPool();
  async function write(claims,input,id) {
    const client=await pool().connect();
    try {
      await client.query('BEGIN');
      let auth;
      const autoApprove = !id && demoAutoApproveAdminId !== null;
      if (autoApprove) {
        // Same user-lock order as manual moderation and account locking.
        const ids=[...new Set([claims.sub,demoAutoApproveAdminId])].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1),users=new Map();
        for(const userId of ids)users.set(userId,await userRepository(client).lockById(userId));
        auth=assertCurrentUser(users.get(claims.sub),claims);
        const moderator=users.get(demoAutoApproveAdminId);
        if(moderator?.role!=='ADMIN' || moderator.account_status!=='ACTIVE')throw new ApiError(503,'DEMO_MODERATOR_UNAVAILABLE','Chưa thể tự duyệt tin. Vui lòng thử lại sau.');
      } else auth=await recheckAuthAfterLock(client,claims);
      if(auth.role!=='EMPLOYER')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ nhà tuyển dụng được sửa hoặc tạo tin.');
      const repo=employerJobRepository(client);
      if(!await repo.lockProfile(auth.user_id))throw new ApiError(500,'PROFILE_INCONSISTENT','Tài khoản chưa có hồ sơ nhà tuyển dụng.');
      const previous=id?await repo.find(id):null;
      if(id && !previous)throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      if(previous && previous.employer_id!==auth.user_id)throw new ApiError(403,'RESOURCE_FORBIDDEN','Tin thuộc nhà tuyển dụng khác.');
      // All employer writers hold the profile before reading the category/job.
      const categoryId=input.category_id??previous?.category_id;
      const category=await jobCategoryRepository(client).lock(categoryId);
      if(!category)throw new ApiError(400,'CATEGORY_NOT_FOUND','Ngành nghề không tồn tại.');
      if((!previous || categoryId!==previous.category_id) && !category.is_active)throw new ApiError(400,'CATEGORY_INACTIVE','Ngành nghề đã ngừng sử dụng.',[{field:'category_id',reason:'Chọn ngành nghề đang hoạt động.'}]);
      const job=id?await repo.find(id,{lock:true}):null;
      if(id && !job)throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      if(job && job.employer_id!==auth.user_id)throw new ApiError(403,'RESOURCE_FORBIDDEN','Tin thuộc nhà tuyển dụng khác.');
      if(job && job.status!=='RECRUITING')throw new ApiError(409,'JOB_NOT_EDITABLE','Tin không còn đang tuyển.');
      const changesSchedule=scheduleFields.some(k=>Object.hasOwn(input,k));
      if(job && await repo.hasApplications(id))throw new ApiError(409,changesSchedule?'SCHEDULE_LOCKED':'MODERATION_EDIT_NOT_ALLOWED','Tin đã có đơn ứng tuyển, không thể sửa nội dung hoặc lịch ca.');
      const merged={...job,...input};
      // Validate the final salary pair, not just fields present in the PATCH.
      jobInput({salary_min:merged.salary_min,salary_max:merged.salary_max},{partial:true});
      if(!job || Object.hasOwn(input,'province_code') || Object.hasOwn(input,'city')) {
        const location=await repo.lockLocation(merged.province_code,merged.ward_code);
        if(!location || input.city!==undefined && input.city!==location.city)throw new ApiError(400,'INVALID_LOCATION','Địa bàn không hợp lệ.',[{field:'ward_code',reason:'Chọn phường/xã đang hoạt động thuộc tỉnh đã chọn.'}]);
        merged.city=location.city;
      }
      if(!job || changesSchedule) {
        // Client-supplied slot IDs are rejected; only stored DTO IDs are removed.
        const clean={...merged,time_slots:Object.hasOwn(input,'time_slots')?input.time_slots:merged.time_slots?.map(({job_slot_id,...s})=>s)};
        Object.assign(merged,validateSchedule(clean,{requireFuture:true}));
      }
      const jobId=id??await repo.insert(auth.user_id,merged);
      if(job)await repo.update(jobId,merged);
      if(!job || Object.hasOwn(input,'time_slots'))await repo.replaceSlots(jobId,merged);
      if(autoApprove) {
        if(!hasFutureSlot(await repo.find(jobId)))throw new ApiError(409,'JOB_NOT_MODERATABLE','Tin không còn ca làm việc có thể ứng tuyển.');
        await adminRepository(client).moderateJob(jobId,demoAutoApproveAdminId,{moderation_status:'APPROVED'});
      }
      const result=ownerDetail(await repo.find(jobId));
      await client.query('COMMIT');return {data:result};
    } catch(error) {await client.query('ROLLBACK');throw error;}
    finally {client.release();}
  }
  return {
    async list(auth,query) { return employerJobRepository(pool()).list(auth.user_id,query); },
    create(claims,input) {return write(claims,input);},
    update(claims,id,input) {return write(claims,input,id);},
    async detail(auth,id) {
      const repo=employerJobRepository(pool()),job=await repo.find(id);
      if(!job)throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      if(auth?.role==='EMPLOYER' && auth.user_id===job.employer_id)return {data:ownerDetail(job),editLocked:job.status!=='RECRUITING' || await repo.hasApplications(id)};
      if(auth?.role==='STUDENT' && await repo.hasApplications(id,auth.user_id))return {data:detail(job)};
      if(canReadPublicDetail(job))return {data:detail(job)};
      throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
    },
  };
}
module.exports={jobService,employerJobService};
