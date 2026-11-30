'use strict';
function registrationRepository(db) {
  return {
    async insertUser(input, hash) {
      return (await db.query(`INSERT INTO users(email,password_hash,role,account_status,token_version)
        VALUES($1,$2,$3,'ACTIVE',0) RETURNING user_id,email,role,created_at,account_status`, [input.email,hash,input.role])).rows[0];
    },
    async insertProfile(user, input, logoKey) {
      let row;
      if (user.role === 'STUDENT') {
        row = (await db.query(`INSERT INTO student_profiles(user_id,full_name,phone,introduction)
          VALUES($1,$2,$3,$4) RETURNING *`, [user.user_id,input.full_name,input.phone,input.introduction])).rows[0];
      } else {
        const fields = ['display_name','contact_name','phone','introduction','business_type','tax_code','industry_id','province_code','ward_code','address_detail','website_url'];
        row = (await db.query(`INSERT INTO employer_profiles(user_id,${fields.join(',')},logo_storage_key)
          VALUES(${Array.from({length:fields.length+2},(_,i)=>'$'+(i+1)).join(',')}) RETURNING *`, [user.user_id,...fields.map(f=>input[f]),logoKey])).rows[0];
        delete row.logo_storage_key;
        row.logo_url = logoKey ? `/api/employers/${user.user_id}/logo` : null;
      }
      return { ...row, email:user.email };
    },
    async checkIndustry(id) {
      return (await db.query('SELECT category_id FROM job_categories WHERE category_id=$1 AND is_active FOR SHARE',[id])).rowCount > 0;
    },
    async checkLocation(province, ward) {
      return (await db.query(`SELECT w.ward_code FROM administrative_provinces p JOIN administrative_wards w USING(province_code)
        WHERE p.province_code=$1 AND w.ward_code=$2 AND p.is_active AND w.is_active FOR SHARE OF p,w`,[province,ward])).rowCount > 0;
    },
    async industries() { return (await db.query('SELECT category_id AS industry_id,name FROM job_categories WHERE is_active ORDER BY name,category_id')).rows; },
    async logoOwner(id) {
      return (await db.query(`SELECT e.logo_storage_key,u.role AS employer_role,u.account_status,
        EXISTS(SELECT 1 FROM job_posts j WHERE j.employer_id=e.user_id AND to_jsonb(j)->>'moderation_status'='APPROVED') AS has_approved_job
        FROM employer_profiles e JOIN users u USING(user_id) WHERE e.user_id=$1`,[id])).rows[0];
    },
  };
}
module.exports = { registrationRepository };
