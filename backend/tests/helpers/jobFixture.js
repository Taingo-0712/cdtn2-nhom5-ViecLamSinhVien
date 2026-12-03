'use strict';
const {Client}=require('pg');
// Deliberately pinned to a disposable test cluster. No DB_URL fallback.
async function openJobFixture() {
  const client=new Client({host:'127.0.0.1',port:55437,user:'d07c_test_admin',database:'d01_fixture',options:'-c TimeZone=Asia/Ho_Chi_Minh'});
  await client.connect();
  try {
    const {rows:[env]}=await client.query("SELECT current_database() AS name,inet_server_port() AS port");
    if(env.name!=='d01_fixture' || env.port!==55437) throw Error('D01 fixtures require the isolated cluster / d01_fixture.');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    for(const table of ['users','employer_profiles','job_categories','job_posts','job_time_slots'])
      await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS) ON COMMIT DROP`);
    await client.query(`ALTER TABLE pg_temp.users ADD COLUMN IF NOT EXISTS account_status varchar(16), ADD COLUMN IF NOT EXISTS token_version integer;
      ALTER TABLE pg_temp.employer_profiles ADD COLUMN IF NOT EXISTS logo_storage_key text;
      ALTER TABLE pg_temp.job_posts ADD COLUMN IF NOT EXISTS province_code varchar(16),ADD COLUMN IF NOT EXISTS ward_code varchar(16),ADD COLUMN IF NOT EXISTS moderation_status varchar(16),
        ADD COLUMN IF NOT EXISTS moderation_reason text,ADD COLUMN IF NOT EXISTS moderated_at timestamptz,ADD COLUMN IF NOT EXISTS moderated_by bigint`);
    await client.query(`INSERT INTO pg_temp.users(user_id,email,password_hash,role,account_status,token_version) VALUES
      (101,'active@example.invalid','NOT_A_PASSWORD','EMPLOYER','ACTIVE',0),
      (102,'locked@example.invalid','NOT_A_PASSWORD','EMPLOYER','LOCKED',1),
      (103,'student@example.invalid','NOT_A_PASSWORD','STUDENT','ACTIVE',0);
      INSERT INTO pg_temp.employer_profiles(user_id,display_name,contact_name,phone,introduction) VALUES
      (101,'Nhà tuyển dụng minh họa','Fixture','0000000000','Dữ liệu kiểm thử'),
      (102,'Đơn vị bị khóa minh họa','Fixture','0000000000','Dữ liệu kiểm thử'),
      (103,'Sai vai trò minh họa','Fixture','0000000000','Dữ liệu kiểm thử');
      INSERT INTO pg_temp.job_categories(category_id,name) VALUES(201,'Dịch vụ & bán lẻ')`);
    const titles=['Nhân viên pha chế bán thời gian','Cộng tác viên hỗ trợ sự kiện','Nhân viên bán hàng cuối tuần','Trợ lý vận hành cửa hàng','Cộng tác viên chăm sóc khách hàng','Nhân viên hỗ trợ thư viện','Trợ lý nội dung sáng tạo','Hỗ trợ lớp học kỹ năng'];
    for(let i=1;i<=16;i++) {
      const id=String(300+i);
      const employer=i===12?102:i===13?103:101;
      const status=i===9?'FILLED':i===14?'CANCELLED':i===15?'COMPLETED':i===16?'EXPIRED':'RECRUITING';
      const moderation=i===10?'PENDING':i===11?'REJECTED':'APPROVED';
      const type=i===3?null:i===2 || i===8 || i===16?'ONE_TIME':'WEEKLY';
      await client.query(`INSERT INTO pg_temp.job_posts(job_id,employer_id,category_id,title,description,work_time,salary_min,salary_max,salary_unit,city,location_detail,status,schedule_type,schedule_mode,schedule_start_date,schedule_end_date,completed_at,cancelled_at,cancel_reason,created_at,updated_at,province_code,ward_code,moderation_status,moderation_reason,moderated_at,moderated_by)
        VALUES($1,$2,201,$3,$4,$5,$6,$7,'HOUR','Thành phố Hà Nội','Địa điểm minh họa, không phải địa chỉ tuyển dụng thực tế',$8,$9,'ANY',$10,NULL,$11,$12,$13,'2026-11-24T00:00:00Z','2026-11-24T00:00:00Z',NULL,NULL,$14,$15,$16,$17)`,
      [id,employer,titles[i-1]||'Tin kiểm thử '+i,'Đồng hành cùng đội ngũ trong một môi trường thân thiện.\n• Hỗ trợ các công việc hằng ngày theo hướng dẫn.\n• Giao tiếp chủ động, có trách nhiệm và tinh thần học hỏi.\n• Phù hợp với sinh viên muốn tích lũy trải nghiệm.',type===null?'Theo mô tả của nhà tuyển dụng. Không suy lịch từ văn bản.':'Ca làm việc được mô tả trong lịch bên dưới.',String(25000+i*1000)+'.00',String(35000+i*1000)+'.00',status,type,type==='WEEKLY'?'2026-01-01':null,status==='COMPLETED'?'2026-11-23T00:00:00Z':null,status==='CANCELLED'?'2026-11-23T00:00:00Z':null,status==='CANCELLED'?'Lý do hủy minh họa':null,moderation,moderation==='REJECTED'?'INTERNAL_FIXTURE_REASON':null,moderation==='PENDING'?null:'2026-11-22T00:00:00Z',moderation==='PENDING'?null:'999']);
      if(type==='WEEKLY') await client.query(`INSERT INTO pg_temp.job_time_slots(job_slot_id,job_id,day_of_week,start_time,end_time) VALUES($1,$2,7,'22:00','02:00'),($3,$2,3,'08:00','12:00')`,[i*10,id,i*10+1]);
      if(type==='ONE_TIME') {
        await client.query(`INSERT INTO pg_temp.job_time_slots(job_slot_id,job_id,start_at,end_at) VALUES($1,$2,'2000-01-01T08:00:00+07','2000-01-01T12:00:00+07')`,[i*10,id]);
        if(i!==16) await client.query(`INSERT INTO pg_temp.job_time_slots(job_slot_id,job_id,start_at,end_at) VALUES($1,$2,'2099-01-01T22:00:00+07','2099-01-02T02:00:00+07')`,[i*10+1,id]);
      }
    }
    // One transaction owns temp tables. Serialize concurrent browser requests on
    // its single pg client (locations and jobs can arrive at the same time).
    const execute=client.query.bind(client);let pending=Promise.resolve();
    client.query=(...args)=>{const result=pending.then(()=>execute(...args));pending=result.catch(()=>{});return result;};
    return client;
  } catch(error) {await client.end();throw error;}
}
async function closeJobFixture(client) {try{await client.query('ROLLBACK');}finally{await client.end();}}
module.exports={openJobFixture,closeJobFixture};
