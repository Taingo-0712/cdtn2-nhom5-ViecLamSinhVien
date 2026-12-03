'use strict';
// Shared public and employer job DTOs.
// Employer management reads are mounted separately; no legacy writes.
const iso=value=>value ? new Date(value).toISOString() : null;
const {ApiError}=require('../middleware/errorHandler');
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
    async validateLocations(groups) {
      if(!groups?.length)return;
      const {rows:[row]}=await db.query(`SELECT NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset($1::jsonb) AS g(province_code text,ward_codes jsonb)
        WHERE NOT EXISTS (SELECT 1 FROM administrative_provinces p WHERE p.province_code=g.province_code AND p.is_active)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(g.ward_codes) AS code(value)
          WHERE NOT EXISTS (SELECT 1 FROM administrative_wards w WHERE w.ward_code=code.value AND w.province_code=g.province_code AND w.is_active))
      ) AS valid`,[JSON.stringify(groups)]);
      if(!row.valid)throw new ApiError(400,'INVALID_QUERY','Địa bàn tìm kiếm không hợp lệ.');
    },
    async read(q={}) {
      // One statement keeps jobs, owner visibility, slots and stable ordering in
      // the same snapshot, including when the adapter receives a pg Pool.
      const {rows:jobs}=await db.query(`SELECT j.*,j.job_id::text,j.employer_id::text,j.category_id::text,
        j.schedule_start_date::text,j.schedule_end_date::text,e.display_name,
        CASE WHEN e.logo_storage_key IS NOT NULL THEN '/api/employers/' || e.user_id || '/logo' ELSE NULL END AS logo_url,
        c.name AS category_name,u.role AS employer_role,u.account_status,
        COALESCE((SELECT jsonb_agg(CASE WHEN j.schedule_type='ONE_TIME' THEN
          jsonb_build_object('job_slot_id',s.job_slot_id::text,'start_at',s.start_at,'end_at',s.end_at)
          ELSE jsonb_build_object('job_slot_id',s.job_slot_id::text,'day_of_week',s.day_of_week,'start_time',to_char(s.start_time,'HH24:MI'),'end_time',to_char(s.end_time,'HH24:MI')) END
          ORDER BY s.day_of_week,s.start_time,s.start_at,s.job_slot_id) FROM job_time_slots s WHERE s.job_id=j.job_id),'[]'::jsonb) AS time_slots
        FROM job_posts j JOIN employer_profiles e ON e.user_id=j.employer_id
        JOIN users u ON u.user_id=j.employer_id JOIN job_categories c USING(category_id)
        WHERE ($1::bigint IS NULL OR j.category_id=$1)
          AND ($2::text IS NULL OR j.salary_unit=$2)
          AND ($3::numeric IS NULL OR j.salary_max >= $3)
          AND ($4::numeric IS NULL OR j.salary_min <= $4)
          AND ($5::jsonb IS NULL OR $5::jsonb='[]'::jsonb OR EXISTS (
            SELECT 1 FROM jsonb_to_recordset($5::jsonb) AS g(province_code text,ward_codes jsonb)
            WHERE j.province_code=g.province_code AND (g.ward_codes='[]'::jsonb OR g.ward_codes ? j.ward_code)))
          AND ($6::text IS NULL OR (j.status=$6 AND j.moderation_status='APPROVED' AND u.role='EMPLOYER' AND u.account_status='ACTIVE'))
        ORDER BY j.created_at DESC,j.job_id DESC`,[q.category_id??null,q.salary_unit??null,q.salary_min??null,q.salary_max??null,q.locations?JSON.stringify(q.locations):null,q.page!==undefined?(q.status||'RECRUITING'):null]);
      return jobs.map(job=>({...job,time_slots:job.time_slots.map(s=>job.schedule_type==='ONE_TIME'
        ? {...s,start_at:iso(s.start_at),end_at:iso(s.end_at)} : s)}));
    },
  };
}
function ownerSummary(row) {
  return {...summary(row),moderation_reason:row.moderation_reason,moderated_at:iso(row.moderated_at),moderated_by:row.moderated_by};
}
function ownerDetail(row) {return {...detail(row),moderation_reason:row.moderation_reason,moderated_at:iso(row.moderated_at),moderated_by:row.moderated_by};}
const writeFields=['title','description','category_id','work_time','salary_min','salary_max','salary_unit','province_code','ward_code','city','location_detail','schedule_type','schedule_mode','schedule_start_date','schedule_end_date'];
function employerJobRepository(db) {
  return {
    async find(id,{lock=false}={}) {
      // One statement keeps the job, slots and history predicate in one snapshot.
      const row=(await db.query(`SELECT j.*,j.schedule_start_date::text,j.schedule_end_date::text,e.display_name,
        CASE WHEN e.logo_storage_key IS NOT NULL THEN '/api/employers/' || e.user_id || '/logo' ELSE NULL END AS logo_url,
        c.name AS category_name,u.role AS employer_role,u.account_status,
        COALESCE((SELECT jsonb_agg(CASE WHEN j.schedule_type='ONE_TIME' THEN
          jsonb_build_object('job_slot_id',s.job_slot_id::text,'start_at',s.start_at,'end_at',s.end_at)
          ELSE jsonb_build_object('job_slot_id',s.job_slot_id::text,'day_of_week',s.day_of_week,'start_time',to_char(s.start_time,'HH24:MI'),'end_time',to_char(s.end_time,'HH24:MI')) END
          ORDER BY s.day_of_week,s.start_time,s.start_at,s.job_slot_id) FROM job_time_slots s WHERE s.job_id=j.job_id),'[]'::jsonb) AS time_slots
        FROM job_posts j JOIN employer_profiles e ON e.user_id=j.employer_id
        JOIN users u ON u.user_id=j.employer_id JOIN job_categories c USING(category_id)
        WHERE j.job_id=$1 ${lock?'FOR UPDATE OF j':''}`,[id])).rows[0];
      if(row && row.schedule_type==='ONE_TIME')row.time_slots=row.time_slots.map(s=>({...s,start_at:iso(s.start_at),end_at:iso(s.end_at)}));
      return row;
    },
    async hasApplications(id,student) {
      return (await db.query('SELECT 1 FROM applications WHERE job_id=$1 AND ($2::bigint IS NULL OR student_id=$2) LIMIT 1',[id,student??null])).rowCount>0;
    },
    async insert(owner,input) {
      const {rows:[row]}=await db.query(`INSERT INTO job_posts(employer_id,${writeFields.join(',')}) VALUES($1,${writeFields.map((_,i)=>'$'+(i+2)).join(',')}) RETURNING job_id`,[owner,...writeFields.map(k=>input[k]??null)]);
      return row.job_id;
    },
    async update(id,input) {
      await db.query(`UPDATE job_posts SET ${writeFields.map((k,i)=>k+'=$'+(i+2)).join(',')},updated_at=clock_timestamp(),
        moderation_status='PENDING',moderation_reason=NULL,moderated_by=NULL,moderated_at=NULL WHERE job_id=$1`,[id,...writeFields.map(k=>input[k]??null)]);
    },
    async replaceSlots(id,input) {
      await db.query('DELETE FROM job_time_slots WHERE job_id=$1',[id]);
      for(const slot of input.time_slots) {
        await db.query(`INSERT INTO job_time_slots(job_id,day_of_week,start_time,end_time,start_at,end_at) VALUES($1,$2,$3,$4,$5,$6)`,
          [id,slot.day_of_week??null,slot.start_time??null,slot.end_time??null,slot.start_at??null,slot.end_at??null]);
      }
    },
    async list(owner,{status,moderation_status,page,size}) {
      // One statement gives items and total the same PostgreSQL snapshot.
      const {rows} = await db.query(`WITH filtered AS (
        SELECT j.*,j.schedule_start_date::text AS start_date_text,j.schedule_end_date::text AS end_date_text,
          e.display_name,CASE WHEN e.logo_storage_key IS NOT NULL THEN '/api/employers/' || e.user_id || '/logo' ELSE NULL END AS logo_url,
          c.name AS category_name
        FROM job_posts j JOIN employer_profiles e ON e.user_id=j.employer_id JOIN job_categories c USING(category_id)
        WHERE j.employer_id=$1 AND ($2::text IS NULL OR j.status=$2) AND ($3::text IS NULL OR j.moderation_status=$3)
      ) SELECT items.*,totals.total_elements FROM (SELECT count(*) AS total_elements FROM filtered) totals
        LEFT JOIN LATERAL (SELECT * FROM filtered ORDER BY created_at DESC,job_id DESC LIMIT $4 OFFSET $5) items ON true
        ORDER BY items.created_at DESC,items.job_id DESC`,[owner,status ?? null,moderation_status ?? null,size,(page-1)*size]);
      const total = Number(rows[0].total_elements);
      return {data:rows.filter(row=>row.job_id!==null).map(row=>ownerSummary({...row,schedule_start_date:row.start_date_text,schedule_end_date:row.end_date_text})),meta:{page,size,total_elements:total,total_pages:Math.ceil(total/size)}};
    },
    async lockProfile(owner) { return (await db.query('SELECT user_id FROM employer_profiles WHERE user_id=$1 FOR UPDATE',[owner])).rows[0]; },
    async lockLocation(province,ward) {
      return (await db.query(`SELECT p.name AS city FROM administrative_provinces p JOIN administrative_wards w USING(province_code)
        WHERE p.province_code=$1 AND w.ward_code=$2 AND p.is_active AND w.is_active FOR SHARE OF p,w`,[province,ward])).rows[0];
    },
  };
}
module.exports={jobRepository,summary,detail,ownerSummary,ownerDetail,employerJobRepository};
