'use strict';
// D01 foundation adapter. Not imported by the production app/server.
// SQL fragments/DTO adapted from the read-only legacy repository; no legacy writes.
const iso=value=>value ? new Date(value).toISOString() : null;
function summary(row) {
  return {
    job_id:row.job_id, employer:{user_id:row.employer_id,display_name:row.display_name,logo_url:row.logo_url},
    category:{category_id:row.category_id,name:row.category_name}, title:row.title,work_time:row.work_time,
    salary_min:row.salary_min,salary_max:row.salary_max,salary_unit:row.salary_unit,currency:'VND',
    city:row.city,location_detail:row.location_detail,status:row.status,schedule_type:row.schedule_type,
    schedule_start_date:row.schedule_start_date,schedule_end_date:row.schedule_end_date,
    completed_at:iso(row.completed_at),cancelled_at:iso(row.cancelled_at),created_at:iso(row.created_at),updated_at:iso(row.updated_at),
    province_code:row.province_code,ward_code:row.ward_code,moderation_status:row.moderation_status,
  };
}
function detail(row) { return {...summary(row),description:row.description,schedule_mode:row.schedule_mode,time_slots:row.time_slots,cancel_reason:row.status==='CANCELLED'?row.cancel_reason:null}; }
function jobRepository(db) {
  return {
    async read() {
      // Repeatable snapshot for jobs+slots; callers own a single pg client/transaction.
      const {rows:jobs}=await db.query(`SELECT j.*,j.job_id::text,j.employer_id::text,j.category_id::text,
        j.schedule_start_date::text,j.schedule_end_date::text,e.display_name,e.logo_url,
        c.name AS category_name,u.role AS employer_role,u.account_status
        FROM job_posts j JOIN employer_profiles e ON e.user_id=j.employer_id
        JOIN users u ON u.user_id=j.employer_id JOIN job_categories c USING(category_id)
        ORDER BY j.created_at DESC,j.job_id DESC`);
      const {rows:slots}=await db.query(`SELECT job_id::text,job_slot_id::text,day_of_week,
        to_char(start_time,'HH24:MI') AS start_time,to_char(end_time,'HH24:MI') AS end_time,start_at,end_at
        FROM job_time_slots ORDER BY day_of_week,start_time,start_at,job_slot_id`);
      return jobs.map(job=>({...job,time_slots:slots.filter(s=>s.job_id===job.job_id).map(s=>job.schedule_type==='ONE_TIME'
        ? {job_slot_id:s.job_slot_id,start_at:iso(s.start_at),end_at:iso(s.end_at)}
        : {job_slot_id:s.job_slot_id,day_of_week:s.day_of_week,start_time:s.start_time,end_time:s.end_time})}));
    },
  };
}
module.exports={jobRepository,summary,detail};
