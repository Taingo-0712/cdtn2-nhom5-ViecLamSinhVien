'use strict';
const {ApiError}=require('../middleware/errorHandler');
const {summary,detail}=require('../repositories/jobRepository');
const {eligibleForList,canReadPublicDetail}=require('./jobVisibility');
function jobService(repository) {
  return {
    async list(q) {
      // D07 will implement full query evaluation. Do not silently ignore filters.
      if (Object.keys(q).some(key=>!['page','size','status'].includes(key)))
        throw new ApiError(400,'INVALID_QUERY','Bộ lọc nâng cao chưa sẵn sàng trong bản kiểm thử nền.');
      const all=(await repository.read()).filter(job=>eligibleForList(job,q.status));
      return {data:all.slice((q.page-1)*q.size,q.page*q.size).map(summary),meta:{page:q.page,size:q.size,total_elements:all.length,total_pages:Math.ceil(all.length/q.size)}};
    },
    async detail(id) {
      const job=(await repository.read()).find(job=>job.job_id===id);
      if (!job || !canReadPublicDetail(job)) throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      return {data:detail(job)};
    },
  };
}
module.exports={jobService};
