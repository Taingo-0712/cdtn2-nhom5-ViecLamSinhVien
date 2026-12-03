'use strict';
const {openRegistrationFixture,registrationApp,SECRET}=require('./registrationFixture');
const {signToken}=require('../../src/config/jwt');
const weeklySlot=(day=7,start='22:00',end='02:00')=>({day_of_week:day,start_time:start,end_time:end});
async function openAvailabilityFixture({openDb=openRegistrationFixture}={}) {
  const db=await openDb(),prefix='d07b-'+Date.now()+'-'+process.pid;
  const users=[],jobs=[];let category;
  async function user(role) {
    const row=(await db.query("INSERT INTO users(email,password_hash,role) VALUES($1,'FIXTURE_NO_PASSWORD',$2) RETURNING *",[prefix+'-'+users.length+'@example.invalid',role])).rows[0];users.push(row);
    if(role==='STUDENT')await db.query("INSERT INTO student_profiles(user_id,full_name) VALUES($1,'D07B fixture')",[row.user_id]);
    if(role==='EMPLOYER')await db.query("INSERT INTO employer_profiles(user_id,display_name) VALUES($1,'D07B fixture')",[row.user_id]);
    return row;
  }
  async function close() {
    try {
      await db.query('DELETE FROM job_time_slots WHERE job_id=ANY($1::bigint[])',[jobs]);
      await db.query('DELETE FROM job_posts WHERE job_id=ANY($1::bigint[])',[jobs]);
      const ids=users.map(u=>u.user_id);
      await db.query('DELETE FROM student_availability_slots WHERE student_id=ANY($1::bigint[])',[ids]);
      await db.query('DELETE FROM student_profiles WHERE user_id=ANY($1::bigint[])',[ids]);
      await db.query('DELETE FROM employer_profiles WHERE user_id=ANY($1::bigint[])',[ids]);
      await db.query('DELETE FROM users WHERE user_id=ANY($1::bigint[])',[ids]);
      if(category)await db.query('DELETE FROM job_categories WHERE category_id=$1',[category.category_id]);
    } finally {await db.end();}
  }
  try {
    const a=await user('STUDENT'),b=await user('STUDENT'),owner=await user('EMPLOYER'),admin=await user('ADMIN');
    category=(await db.query('INSERT INTO job_categories(name) VALUES($1) RETURNING *',[prefix])).rows[0];
    const location=(await db.query('SELECT province_code,ward_code FROM administrative_wards WHERE is_active ORDER BY ward_code LIMIT 1')).rows[0];
    async function job(name,{type='WEEKLY',mode='ANY',slots=[weeklySlot()],moderation='APPROVED',status='RECRUITING',start='2099-01-01',end=null}={}) {
      const id=(await db.query(`INSERT INTO job_posts(employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail,
        status,schedule_type,schedule_mode,schedule_start_date,schedule_end_date,province_code,ward_code,moderation_status,moderated_by,moderated_at,moderation_reason)
        VALUES($1,$2,$3,'Mô tả fixture','Không suy lịch từ TEXT',25000,30000,'HOUR','Tỉnh D07B fixture','Fixture',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING job_id`,
        [owner.user_id,category.category_id,name,status,type,mode,type==='WEEKLY'?start:null,type==='WEEKLY'?end:null,location.province_code,location.ward_code,moderation,moderation==='PENDING'?null:admin.user_id,moderation==='PENDING'?null:new Date(),moderation==='REJECTED'?'PRIVATE_FIXTURE_REASON':null])).rows[0].job_id;
      jobs.push(id);
      for(const s of slots)await db.query('INSERT INTO job_time_slots(job_id,day_of_week,start_time,end_time,start_at,end_at) VALUES($1,$2,$3,$4,$5,$6)',[id,s.day_of_week??null,s.start_time??null,s.end_time??null,s.start_at??null,s.end_at??null]);
      return id;
    }
    const ids={};
    ids.any=await job('D07B ANY 50%',{slots:[weeklySlot(),weeklySlot(1,'08:00','10:00')]});
    ids.all=await job('D07B ALL',{mode:'ALL',slots:[weeklySlot(),weeklySlot(1,'08:00','10:00')]});
    ids.night=await job('D07B Ca đêm 100%');
    ids.monday=await job('D07B Sau nửa đêm',{slots:[weeklySlot(1,'00:00','02:00')]});
    ids.day=await job('D07B Ca ban ngày',{slots:[weeklySlot(1,'08:00','10:00')]});
    ids.pending=await job('D07B Chờ duyệt',{moderation:'PENDING'});
    ids.rejected=await job('D07B Từ chối',{moderation:'REJECTED'});
    ids.filled=await job('D07B Đóng tuyển',{status:'FILLED'});
    ids.legacy=await job('D07B Legacy',{type:null,slots:[]});
    ids.empty=await job('D07B Không ca',{slots:[]});
    ids.expired=await job('D07B Hết hiệu lực',{end:'2000-01-07',start:'2000-01-01'});
    const sunday=new Date('2099-01-01T00:00Z');sunday.setUTCDate(sunday.getUTCDate()+(7-sunday.getUTCDay())%7);
    const date=sunday.toISOString().slice(0,10),monday=new Date(sunday.getTime()+86400000).toISOString().slice(0,10);
    ids.once=await job('D07B ONE_TIME',{type:'ONE_TIME',slots:[{start_at:'2000-01-01T08:00+07',end_at:'2000-01-01T10:00+07'},{start_at:date+'T22:00+07',end_at:monday+'T02:00+07'}]});
    return {db,app:registrationApp(db),a,b,owner,admin,category,location,ids,job,close,token:u=>signToken(u,SECRET)};
  } catch(error) {await close();throw error;}
}
module.exports={openAvailabilityFixture,weeklySlot};
