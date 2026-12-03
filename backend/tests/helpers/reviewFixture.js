'use strict';
const {openLifecycleFixture}=require('./lifecycleFixture');
async function openReviewFixture() {
  const f=await openLifecycleFixture(),close=f.close;
  f.close=async()=>{try{await f.db.query('DELETE FROM reviews');}finally{await close();}};
  f.reviewScenario=async({jobStatus='COMPLETED',applicationStatus='APPROVED',student=f.a}={})=>{
    const job=await f.job('D13 đánh giá hai chiều');
    await f.db.query(`UPDATE job_posts SET status=$2::varchar,
      completed_at=CASE WHEN $2='COMPLETED' THEN now() ELSE NULL END,
      cancelled_at=CASE WHEN $2='CANCELLED' THEN now() ELSE NULL END,
      cancel_reason=CASE WHEN $2='CANCELLED' THEN 'D13 fixture' ELSE NULL END WHERE job_id=$1`,[job,jobStatus]);
    const application=(await f.db.query(`INSERT INTO applications(job_id,student_id,status,decided_at,status_before_cancel)
      VALUES($1,$2,$3,$4,$5) RETURNING *`,[job,student.user_id,applicationStatus,['APPROVED','REJECTED','JOB_CANCELLED'].includes(applicationStatus)?new Date():null,applicationStatus==='JOB_CANCELLED'?'APPROVED':null])).rows[0];
    return {job,application};
  };
  return f;
}
module.exports={openReviewFixture};
