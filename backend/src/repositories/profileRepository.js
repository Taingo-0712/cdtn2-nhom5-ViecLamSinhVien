'use strict';
const { studentFields, employerFields } = require('../validators/profileValidator');
function profileRepository(db, role) {
  const employer = role === 'EMPLOYER', table = employer ? 'employer_profiles' : 'student_profiles';
  const fields = employer ? [...employerFields,'logo_storage_key'] : studentFields;
  return {
    async find(id, lock = false) {
      return (await db.query(`SELECT user_id,${fields.join(',')},updated_at FROM ${table} WHERE user_id=$1${lock ? ' FOR UPDATE' : ''}`,[id])).rows[0];
    },
    async update(id, patch) {
      const keys = Object.keys(patch).filter(key=>fields.includes(key));
      return (await db.query(`UPDATE ${table} SET ${keys.map((key,i)=>`${key}=$${i+2}`).concat('updated_at=clock_timestamp()').join(',')} WHERE user_id=$1 RETURNING user_id,${fields.join(',')},updated_at`,[id,...keys.map(key=>patch[key])])).rows[0];
    },
    async logoReferenced(key) { return (await db.query('SELECT 1 FROM employer_profiles WHERE logo_storage_key=$1 LIMIT 1',[key])).rowCount > 0; },
  };
}
function profileDto(profile, email) {
  const { logo_storage_key, ...data } = profile;
  if (Object.hasOwn(profile,'logo_storage_key')) data.logo_url = logo_storage_key ? `/api/employers/${profile.user_id}/logo` : null;
  return {...data,email};
}
module.exports = { profileRepository, profileDto };
