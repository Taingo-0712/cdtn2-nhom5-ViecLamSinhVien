'use strict';
const {getPool}=require('../config/db');
const {ApiError}=require('../middleware/errorHandler');
const {availabilityRepository}=require('../repositories/availabilityRepository');
const {jobRepository}=require('../repositories/jobRepository');
const {recheckAuthAfterLock}=require('./authService');
const {recommend}=require('./matchingService');
function availabilityService({db}={}) {
  const pool=()=>db||getPool();
  return {
    async get(auth) {return {data:{slots:await availabilityRepository(pool()).list(auth.user_id)}};},
    async replace(claims,slots) {
      const client=await pool().connect();
      try {
        await client.query('BEGIN');
        const auth=await recheckAuthAfterLock(client,claims);
        if(auth.role!=='STUDENT')throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ sinh viên được lưu lịch rảnh.');
        const repo=availabilityRepository(client);
        if(!await repo.lockProfile(auth.user_id))throw new ApiError(500,'PROFILE_INCONSISTENT','Tài khoản chưa có hồ sơ sinh viên.');
        await repo.replace(auth.user_id,slots);
        const result={data:{slots:await repo.list(auth.user_id)}};
        await client.query('COMMIT');return result;
      } catch(error) {await client.query('ROLLBACK');throw error;}
      finally {client.release();}
    },
    async recommendations(auth,q) {
      const client=await pool().connect();
      try {
        // Availability and visible jobs belong to the same consistent snapshot.
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const repo=jobRepository(client);
        await repo.validateLocations(q.locations);
        const slots=await availabilityRepository(client).list(auth.user_id);
        const result=recommend(slots.length?await repo.read(q):[],slots,q);
        await client.query('COMMIT');return result;
      } catch(error) {await client.query('ROLLBACK');throw error;}
      finally {client.release();}
    },
  };
}
module.exports={availabilityService};
