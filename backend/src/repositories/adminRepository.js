'use strict';
const { getPool } = require('../config/db');
const statusFields = 'user_id,role,account_status,locked_at,locked_by,lock_reason,unlocked_at,unlocked_by';
function adminRepository(db) {
  const query = (sql,values) => (db || getPool()).query(sql,values);
  return {
    async dashboardCounts() {
      // Independent base-table counts cannot multiply jobs by slots/applications.
      const {rows:[row]} = await query(`SELECT
        (SELECT count(*) FROM users WHERE role='STUDENT') AS total_students,
        (SELECT count(*) FROM users WHERE role='EMPLOYER') AS total_employers,
        (SELECT count(*) FROM job_posts WHERE moderation_status='PENDING') AS pending_jobs,
        (SELECT count(*) FROM applications) AS total_applications`);
      return Object.fromEntries(Object.entries(row).map(([key,value])=>[key,Number(value)]));
    },
    async listJobs({moderation_status,status,page,size}) {
      const { ownerSummary } = require('./jobRepository');
      const {rows} = await query(`WITH filtered AS (
        SELECT j.*,j.schedule_start_date::text AS start_date_text,j.schedule_end_date::text AS end_date_text,
          e.display_name,CASE WHEN e.logo_storage_key IS NOT NULL THEN '/api/employers/' || e.user_id || '/logo' ELSE NULL END AS logo_url,
          c.name AS category_name
        FROM job_posts j JOIN employer_profiles e ON e.user_id=j.employer_id JOIN job_categories c USING(category_id)
        WHERE ($1::text IS NULL OR j.moderation_status=$1) AND ($2::text IS NULL OR j.status=$2)
      ) SELECT items.*,totals.total_elements FROM (SELECT count(*) AS total_elements FROM filtered) totals
        LEFT JOIN LATERAL (SELECT * FROM filtered ORDER BY created_at DESC,job_id DESC LIMIT $3 OFFSET $4) items ON true
        ORDER BY items.created_at DESC,items.job_id DESC`,[moderation_status ?? null,status ?? null,size,(page-1)*size]);
      const total = Number(rows[0].total_elements);
      return {data:rows.filter(row=>row.job_id!==null).map(row=>ownerSummary({...row,schedule_start_date:row.start_date_text,schedule_end_date:row.end_date_text})),meta:{page,size,total_elements:total,total_pages:Math.ceil(total/size)}};
    },
    async moderateJob(id,actorId,{moderation_status,moderation_reason}) {
      return (await query(`UPDATE job_posts SET moderation_status=$2,moderation_reason=$3,
        moderated_by=$4,moderated_at=clock_timestamp(),updated_at=clock_timestamp()
        WHERE job_id=$1 RETURNING job_id,moderation_status,moderation_reason,moderated_at,moderated_by,status`,
      [id,moderation_status,moderation_reason,actorId])).rows[0];
    },
    async listUsers({role,account_status,page,size}) {
      // Count and page share one PostgreSQL snapshot, including an empty page.
      const {rows} = await query(`WITH filtered AS (
        SELECT u.user_id,CASE WHEN u.role='STUDENT' THEN s.full_name ELSE e.display_name END AS display_name,
          u.email,u.role,u.created_at,u.account_status
        FROM users u
        LEFT JOIN student_profiles s ON s.user_id=u.user_id AND u.role='STUDENT'
        LEFT JOIN employer_profiles e ON e.user_id=u.user_id AND u.role='EMPLOYER'
        WHERE u.role IN ('STUDENT','EMPLOYER') AND ($1::text IS NULL OR u.role=$1)
          AND ($2::text IS NULL OR u.account_status=$2)
      ) SELECT items.*,totals.total_elements FROM (SELECT count(*) AS total_elements FROM filtered) totals
        LEFT JOIN LATERAL (SELECT * FROM filtered ORDER BY created_at DESC,user_id DESC LIMIT $3 OFFSET $4) items ON true
        ORDER BY items.created_at DESC,items.user_id DESC`,[role ?? null,account_status ?? null,size,(page-1)*size]);
      const total = Number(rows[0].total_elements);
      return {data:rows.filter(row=>row.user_id !== null).map(({total_elements,...item})=>item),meta:{page,size,total_elements:total,total_pages:Math.ceil(total/size)}};
    },
    async setUserStatus(id,actorId,{account_status,lock_reason}) {
      const sql = account_status === 'LOCKED'
        ? `UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason=$3,token_version=token_version+1 WHERE user_id=$1 RETURNING ${statusFields}`
        : `UPDATE users SET account_status='ACTIVE',unlocked_at=clock_timestamp(),unlocked_by=$2 WHERE user_id=$1 RETURNING ${statusFields}`;
      return (await query(sql,account_status === 'LOCKED' ? [id,actorId,lock_reason] : [id,actorId])).rows[0];
    },
  };
}
module.exports = { adminRepository };
