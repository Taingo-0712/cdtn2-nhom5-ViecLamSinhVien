'use strict';
const {openRegistrationFixture,SECRET}=require('./registrationFixture');
const {createApp}=require('../../src/app');
async function openJobSearchFixture() {
  const pool=await openRegistrationFixture(),db=await pool.connect();
  try {
    await db.query('BEGIN');
    for(const table of ['users','employer_profiles','job_categories','job_posts','job_time_slots','applications'])
      await db.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
    await db.query(`CREATE TEMP TABLE administrative_provinces(province_code text PRIMARY KEY,name text,is_active boolean,source_version text) ON COMMIT DROP;
      CREATE TEMP TABLE administrative_wards(ward_code text PRIMARY KEY,province_code text,name text,is_active boolean,source_version text) ON COMMIT DROP;
      INSERT INTO administrative_provinces VALUES ('D07_A','Tỉnh fixture A',true,'TEST_ONLY'),('D07_B','Tỉnh fixture B',true,'TEST_ONLY'),('D07_OFF','Tỉnh ngừng fixture',false,'TEST_ONLY');
      INSERT INTO administrative_wards VALUES ('D07_A1','D07_A','Phường fixture A1',true,'TEST_ONLY'),('D07_A2','D07_A','Phường fixture A2',true,'TEST_ONLY'),('D07_B1','D07_B','Phường fixture B1',true,'TEST_ONLY'),('D07_B2','D07_B','Phường fixture B2',true,'TEST_ONLY'),('D07_B_OFF','D07_B','Phường ngừng fixture',false,'TEST_ONLY');
      INSERT INTO users(user_id,email,password_hash,role) VALUES (101,'owner-search@example.invalid','FIXTURE','EMPLOYER'),(102,'locked-search@example.invalid','FIXTURE','EMPLOYER'),(103,'student-search@example.invalid','FIXTURE','STUDENT'),(104,'admin-search@example.invalid','FIXTURE','ADMIN');
      UPDATE users SET account_status='LOCKED',token_version=1,locked_at=now(),locked_by=104,lock_reason='TEST_ONLY' WHERE user_id=102;
      INSERT INTO employer_profiles(user_id,display_name) VALUES(101,'NTD fixture tìm kiếm'),(102,'NTD fixture khóa'),(103,'Fixture sai vai trò');
      INSERT INTO job_categories(category_id,name,is_active) VALUES(201,'Ngành fixture A',true),(202,'Ngành fixture cũ',false)`);
    for(let i=1;i<=17;i++) {
      const id=String(700+i),legacy=[4,5].includes(i),once=[2,11].includes(i);
      const status=({10:'FILLED',15:'COMPLETED',16:'EXPIRED',17:'CANCELLED'})[i]||'RECRUITING';
      const moderation=i===7?'PENDING':i===8?'REJECTED':'APPROVED';
      const province=[2,6].includes(i)?'D07_B':i===5?null:'D07_A';
      const ward=({2:'D07_B1',3:'D07_A2',6:'D07_B2'})[i]||([4,5].includes(i)?null:'D07_A1');
      await db.query(`INSERT INTO job_posts(job_id,employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail,status,schedule_type,schedule_mode,schedule_start_date,schedule_end_date,province_code,ward_code,moderation_status,moderated_at,moderated_by,moderation_reason,created_at,completed_at,cancelled_at,cancel_reason)
        VALUES($1,$2,$3,$4,$5,'Không suy lịch từ TEXT',$6,$7,$8,$9,'Địa điểm fixture',$10,$11,'ANY',$12,$13,$14,$15,$16,$17,$18,$19,'2020-01-01T00:00Z',$20,$21,$22)`,
        [id,i===9?102:i===12?103:101,i===2?202:201,i===1?'Alpha pha chế':'Cơ hội fixture '+i,i===2?'Nội dung ALPHA':i===3?'Tỷ lệ 100% và dấu _':'Mô tả fixture',i===3?'50.00':'25.00',i===3?'60.00':'35.00',i===6?'DAY':'HOUR',province==='D07_B'?'Tỉnh fixture B':'Tỉnh fixture A',status,legacy?null:once?'ONE_TIME':'WEEKLY',legacy||once?null:i===13?'2000-01-01':'2099-01-01',i===13?'2000-01-07':null,province,ward,moderation,moderation==='PENDING'?null:'2020-01-02T00:00Z',moderation==='PENDING'?null:104,moderation==='REJECTED'?'INTERNAL_REASON':null,i===15?'2020-01-03T00:00Z':null,i===17?'2020-01-03T00:00Z':null,i===17?'Lý do fixture':null]);
      if(once)await db.query(`INSERT INTO job_time_slots(job_slot_id,job_id,start_at,end_at) VALUES($1,$2,$3,$4)`,[i*10,id,i===11?'2000-01-01T22:00+07':'2099-01-01T22:00+07',i===11?'2000-01-02T02:00+07':'2099-01-02T02:00+07']);
      else if(!legacy && i!==14) {
        const slots=i===1?[[7,'22:00','02:00'],[3,'08:00','12:00']]:i===3?[[7,'08:00','12:00'],[3,'22:00','02:00']]:[[1,'08:00','12:00']];
        for(let n=0;n<slots.length;n++)await db.query('INSERT INTO job_time_slots(job_slot_id,job_id,day_of_week,start_time,end_time) VALUES($1,$2,$3,$4,$5)',[i*10+n,id,...slots[n]]);
      }
    }
    // Browser catalogs and results can arrive together; one transaction owns
    // all temporary data, so serialize requests on this connection.
    const execute=db.query.bind(db);let pending=Promise.resolve();
    db.query=(...args)=>{const result=pending.then(()=>execute(...args));pending=result.catch(()=>{});return result;};
    const app=createApp({authDb:db,locationDb:db,jwtSecret:SECRET,probe:async()=>{},corsOrigin:'http://localhost:5185'});
    return {db,app,async close(){try{await db.query('ROLLBACK');}finally{db.release();await pool.end();}}};
  } catch(error) {await db.query('ROLLBACK');db.release();await pool.end();throw error;}
}
module.exports={openJobSearchFixture};
