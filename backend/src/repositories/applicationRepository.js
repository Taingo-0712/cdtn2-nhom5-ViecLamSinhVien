'use strict';
function applicationDto(row,selected_slots) {
  return {application_id:row.application_id,job_id:row.job_id,student_id:row.student_id,status:row.status,status_before_cancel:row.status_before_cancel,
    selected_slots,cv:row.cv_storage_key===null?null:{original_name:row.cv_original_name,mime_type:row.cv_mime_type,size_bytes:row.cv_size_bytes,download_url:`/api/applications/${row.application_id}/cv`},
    applied_at:new Date(row.applied_at).toISOString(),decided_at:row.decided_at?new Date(row.decided_at).toISOString():null};
}
function applicationRepository(db) {
  const readSql=`SELECT a.*,p.full_name,j.title,j.status AS job_status,j.employer_id,
    j.schedule_type,j.schedule_start_date::text,j.schedule_end_date::text,j.cancelled_at,j.cancel_reason,
    COALESCE((SELECT jsonb_agg(CASE WHEN j.schedule_type='ONE_TIME' THEN
      jsonb_build_object('job_slot_id',s.job_slot_id::text,'start_at',s.start_at,'end_at',s.end_at)
      ELSE jsonb_build_object('job_slot_id',s.job_slot_id::text,'day_of_week',s.day_of_week,'start_time',to_char(s.start_time,'HH24:MI'),'end_time',to_char(s.end_time,'HH24:MI')) END
      ORDER BY s.day_of_week,s.start_time,s.start_at,s.job_slot_id)
      FROM application_selected_slots x JOIN job_time_slots s USING(job_slot_id)
      WHERE x.application_id=a.application_id AND s.job_id=a.job_id),'[]'::jsonb) AS selected_slots
    FROM applications a JOIN job_posts j USING(job_id) JOIN student_profiles p ON p.user_id=a.student_id`;
  return {
    async currentUser(id) {return (await db.query('SELECT user_id,role,account_status,token_version FROM users WHERE user_id=$1',[id])).rows[0];},
    async find(id) {return (await db.query(readSql+' WHERE a.application_id=$1',[id])).rows[0];},
    async listStudent(id,q) {
      const total=Number((await db.query('SELECT count(*) FROM applications WHERE student_id=$1 AND ($2::text IS NULL OR status=$2)',[id,q.status??null])).rows[0].count);
      const rows=(await db.query(readSql+' WHERE a.student_id=$1 AND ($2::text IS NULL OR a.status=$2) ORDER BY a.applied_at DESC,a.application_id DESC LIMIT $3 OFFSET $4',[id,q.status??null,q.size,(q.page-1)*q.size])).rows;
      return {rows,meta:{page:q.page,size:q.size,total_elements:total,total_pages:Math.ceil(total/q.size)}};
    },
    async list(id,q) {
      const total=Number((await db.query('SELECT count(*) FROM applications WHERE job_id=$1 AND ($2::text IS NULL OR status=$2)',[id,q.status??null])).rows[0].count);
      const rows=(await db.query(readSql+' WHERE a.job_id=$1 AND ($2::text IS NULL OR a.status=$2) ORDER BY a.applied_at DESC,a.application_id DESC LIMIT $3 OFFSET $4',[id,q.status??null,q.size,(q.page-1)*q.size])).rows;
      return {rows,meta:{page:q.page,size:q.size,total_elements:total,total_pages:Math.ceil(total/q.size)}};
    },
    async employer(jobId) {return (await db.query('SELECT employer_id FROM job_posts WHERE job_id=$1',[jobId])).rows[0]?.employer_id;},
    // Block status/version changes while allowing the worker's notification FK
    // KEY SHARE check; FOR UPDATE here would invert worker job -> user locks.
    async lockUsers(ids) {return (await db.query('SELECT user_id,role,account_status,token_version FROM users WHERE user_id=ANY($1::bigint[]) ORDER BY user_id FOR NO KEY UPDATE',[ids])).rows;},
    async lock(id) {return (await db.query('SELECT * FROM applications WHERE application_id=$1 FOR UPDATE',[id])).rows[0];},
    async decide(row,status,now) {
      await db.query('UPDATE applications SET status=$2,decided_at=$3 WHERE application_id=$1',[row.application_id,status,status==='JOB_EXPIRED'?null:now]);
      const message=status==='APPROVED'?'Đơn ứng tuyển của bạn đã được duyệt.':status==='REJECTED'?'Đơn ứng tuyển của bạn đã bị từ chối.':'Đơn ứng tuyển đã hết hạn vì không còn ca làm tương lai.';
      await db.query('INSERT INTO notifications(application_id,recipient_id,message,created_at) VALUES($1,$2,$3,$4)',[row.application_id,row.student_id,message,now]);
    },
    async insert(job,student,key,file,slots,now) {
      const row=(await db.query(`INSERT INTO applications(job_id,student_id,cv_storage_key,cv_original_name,cv_mime_type,cv_size_bytes,applied_at)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[job,student,key,file?.originalname??null,file?'application/pdf':null,file?.buffer.length??null,now])).rows[0];
      for(const slot of slots)await db.query('INSERT INTO application_selected_slots(application_id,job_slot_id) VALUES($1,$2)',[row.application_id,slot.job_slot_id]);
      return applicationDto(row,slots);
    },
  };
}
module.exports={applicationRepository,applicationDto};
