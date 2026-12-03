'use strict';
function applicationDto(row,selected_slots) {
  return {application_id:row.application_id,job_id:row.job_id,student_id:row.student_id,status:row.status,status_before_cancel:row.status_before_cancel,
    selected_slots,cv:row.cv_storage_key===null?null:{original_name:row.cv_original_name,mime_type:row.cv_mime_type,size_bytes:row.cv_size_bytes,download_url:`/api/applications/${row.application_id}/cv`},
    applied_at:new Date(row.applied_at).toISOString(),decided_at:row.decided_at?new Date(row.decided_at).toISOString():null};
}
function applicationRepository(db) {
  return {
    async employer(jobId) {return (await db.query('SELECT employer_id FROM job_posts WHERE job_id=$1',[jobId])).rows[0]?.employer_id;},
    async lockUsers(ids) {return (await db.query('SELECT user_id,role,account_status,token_version FROM users WHERE user_id=ANY($1::bigint[]) ORDER BY user_id FOR UPDATE',[ids])).rows;},
    async insert(job,student,key,file,slots,now) {
      const row=(await db.query(`INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,applied_at)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[job,student,key,file?.originalname??null,file?'application/pdf':null,file?.buffer.length??null,now])).rows[0];
      for(const slot of slots)await db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[row.application_id,slot.job_slot_id]);
      return applicationDto(row,slots);
    },
  };
}
module.exports={applicationRepository,applicationDto};
