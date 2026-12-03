'use strict';
function workflowRepository(db) {
  return {
    async notifications(recipient,q) {
      const total=Number((await db.query('SELECT count(*) FROM notifications WHERE recipient_id=$1',[recipient])).rows[0].count);
      const rows=(await db.query(`SELECT notification_id,application_id,recipient_id,message,created_at FROM notifications
        WHERE recipient_id=$1 ORDER BY created_at DESC,notification_id DESC LIMIT $2 OFFSET $3`,[recipient,q.size,(q.page-1)*q.size])).rows;
      return {data:rows.map(row=>({...row,created_at:new Date(row.created_at).toISOString()})),
        meta:{page:q.page,size:q.size,total_elements:total,total_pages:Math.ceil(total/q.size)}};
    },
    async reviewContext(id) {
      return (await db.query(`SELECT a.application_id,a.job_id,a.student_id,a.status,j.employer_id,j.status AS job_status
        FROM applications a JOIN job_posts j USING(job_id) WHERE a.application_id=$1`,[id])).rows[0];
    },
    async reviews(id) {
      return (await db.query('SELECT review_id,application_id,reviewer_id,reviewee_id,rating,comment,created_at FROM reviews WHERE application_id=$1 ORDER BY created_at,review_id',[id])).rows;
    },
    async createReview(id,reviewer,reviewee,input) {
      return (await db.query(`INSERT INTO reviews(application_id,reviewer_id,reviewee_id,rating,comment)
        VALUES($1,$2,$3,$4,$5) RETURNING review_id,application_id,reviewer_id,reviewee_id,rating,comment,created_at`,
      [id,reviewer,reviewee,input.rating,input.comment])).rows[0];
    },
    // Lock first, then read the joined job/slots with a fresh READ COMMITTED
    // snapshot. A concurrent schedule edit must not leave stale bounds.
    async lockJob(id) {await db.query('SELECT job_id FROM job_posts WHERE job_id=$1 FOR UPDATE',[id]);},
    async lockApplications(id) {
      return (await db.query('SELECT * FROM applications WHERE job_id=$1 ORDER BY application_id FOR UPDATE',[id])).rows;
    },
    async selectedSlots(id) {
      return (await db.query('SELECT application_id,job_slot_id FROM application_selected_slots WHERE application_id IN (SELECT application_id FROM applications WHERE job_id=$1)',[id])).rows;
    },
    async candidates(after,size) {
      return (await db.query(`SELECT job_id FROM job_posts j WHERE job_id>$1 AND status='RECRUITING'
        AND (schedule_type='ONE_TIME' OR schedule_type='WEEKLY' AND schedule_end_date IS NOT NULL)
        AND EXISTS(SELECT 1 FROM job_time_slots s WHERE s.job_id=j.job_id)
        ORDER BY job_id LIMIT $2`,[after,size])).rows;
    },
    async status(id,status,now,reason=null) {
      return (await db.query(`UPDATE job_posts SET status=$2::varchar,updated_at=$3::timestamptz,
        completed_at=CASE WHEN $2='COMPLETED' THEN $3::timestamptz ELSE NULL END,
        cancelled_at=CASE WHEN $2='CANCELLED' THEN $3::timestamptz ELSE NULL END,
        cancel_reason=CASE WHEN $2='CANCELLED' THEN $4 ELSE NULL END
        WHERE job_id=$1 RETURNING job_id,status,completed_at,cancelled_at,cancel_reason,updated_at`,[id,status,now,reason])).rows[0];
    },
    async cancel(row) {
      await db.query("UPDATE applications SET status_before_cancel=status,status='JOB_CANCELLED' WHERE application_id=$1",[row.application_id]);
    },
    async notify(row,message,now) {
      await db.query('INSERT INTO notifications(application_id,recipient_id,message,created_at) VALUES($1,$2,$3,$4)',[row.application_id,row.student_id,message,now]);
    },
  };
}
module.exports={workflowRepository};
