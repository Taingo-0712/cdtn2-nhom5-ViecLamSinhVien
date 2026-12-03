'use strict';
const { getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { userRepository } = require('../repositories/userRepository');
const { adminRepository } = require('../repositories/adminRepository');
const { assertCurrentUser } = require('./authService');
const { jobCategoryRepository } = require('../repositories/jobCategoryRepository');
const { employerJobRepository,ownerDetail,jobRepository } = require('../repositories/jobRepository');
const { hasFutureSlot,eligibleForList } = require('./jobVisibility');
function adminService({db} = {}) {
  return {
    async dashboard(claims) {
      const client = await (db || getPool()).connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const actor = assertCurrentUser(await userRepository(client).findById(claims.sub),claims);
        if (actor.role !== 'ADMIN') throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ quản trị viên được xem Dashboard.');
        const now = (await client.query('SELECT transaction_timestamp() AS now')).rows[0].now;
        const counts = await adminRepository(client).dashboardCounts();
        // Read the same candidates and apply the same time predicate as API-09.
        // All reads use one snapshot, even when moderation/locking commits midway.
        const jobs = await jobRepository(client).read({page:1});
        const recruiting_jobs = jobs.filter(job=>eligibleForList(job,'RECRUITING',now)).length;
        await client.query('COMMIT');
        return {...counts,recruiting_jobs};
      } catch (error) { await client.query('ROLLBACK');throw error; }
      finally { client.release(); }
    },
    listJobs: query => adminRepository(db).listJobs(query),
    async jobDetail(id) {
      const job = await employerJobRepository(db || getPool()).find(id);
      if (!job) throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
      return ownerDetail(job);
    },
    async moderateJob(claims,id,input) {
      const client = await (db || getPool()).connect();
      try {
        await client.query('BEGIN');
        // Resolve the immutable owner before locking users in ascending ID order.
        const repo = employerJobRepository(client), previous = await repo.find(id);
        const ids = [...new Set([claims.sub,...(previous?[previous.employer_id]:[])])].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1);
        const users = new Map();
        for (const userId of ids) users.set(userId,await userRepository(client).lockById(userId));
        const actor = assertCurrentUser(users.get(claims.sub),claims);
        if (actor.role !== 'ADMIN') throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ quản trị viên được kiểm duyệt tin.');
        if (!previous) throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
        await repo.lockProfile(previous.employer_id);
        const job = await repo.find(id,{lock:true});
        if (!job) throw new ApiError(404,'JOB_NOT_FOUND','Không tìm thấy tin tuyển dụng.');
        if (job.moderation_status !== 'PENDING') throw new ApiError(409,'MODERATION_ALREADY_DECIDED','Tin đã có quyết định kiểm duyệt.');
        const owner = users.get(job.employer_id);
        // Wall-clock time is evaluated after all waits, never transaction-start now().
        if (input.moderation_status === 'APPROVED' && (!owner || owner.role !== 'EMPLOYER' || owner.account_status !== 'ACTIVE' || job.employer_id !== previous.employer_id || job.status !== 'RECRUITING' || !hasFutureSlot(job))) throw new ApiError(409,'JOB_NOT_MODERATABLE','Tin không còn đủ điều kiện nhận đơn để duyệt.');
        const result = await adminRepository(client).moderateJob(id,actor.user_id,input);
        await client.query('COMMIT');
        return result;
      } catch (error) { await client.query('ROLLBACK');throw error; }
      finally { client.release(); }
    },
    listCategories: query => jobCategoryRepository(db).listAdmin(query),
    async saveCategory(claims,id,input) {
      const client = await (db || getPool()).connect();
      try {
        await client.query('BEGIN');
        const actor = assertCurrentUser(await userRepository(client).lockById(claims.sub),claims);
        if (actor.role !== 'ADMIN') throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ quản trị viên được thao tác.');
        const categories = jobCategoryRepository(client);
        if (id && !await categories.lock(id)) throw new ApiError(404,'CATEGORY_NOT_FOUND','Danh mục không tồn tại.');
        const result = id ? await categories.update(id,input) : await categories.create(input);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        // The unique index arbitrates concurrent creates/renames, including inactive names.
        if (error.code === '23505' && ['uq_job_categories_normalized_name','job_categories_name_key'].includes(error.constraint)) throw new ApiError(409,'CATEGORY_ALREADY_EXISTS','Tên danh mục đã tồn tại.',[{field:'name',reason:'Chọn tên khác, kể cả danh mục đã ngừng dùng.'}]);
        throw error;
      } finally { client.release(); }
    },
    listUsers: query => adminRepository(db).listUsers(query),
    async changeUserStatus(claims,id,patch) {
      const client = await (db || getPool()).connect();
      try {
        await client.query('BEGIN');
        const users = new Map();
        const ids = [...new Set([claims.sub,id])].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1);
        for (const userId of ids) users.set(userId,await userRepository(client).lockById(userId));
        const actor = assertCurrentUser(users.get(claims.sub),claims);
        if (actor.role !== 'ADMIN') throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ quản trị viên được thao tác.');
        const target = users.get(id);
        if (!target) throw new ApiError(404,'USER_NOT_FOUND','Tài khoản không tồn tại.');
        if (!['STUDENT','EMPLOYER'].includes(target.role)) throw new ApiError(403,'ROLE_FORBIDDEN','Chỉ được khóa hoặc mở khóa sinh viên, nhà tuyển dụng.');
        if (target.account_status === patch.account_status) throw new ApiError(409,'INVALID_ACCOUNT_TRANSITION','Tài khoản đã ở trạng thái này.');
        const result = await adminRepository(client).setUserStatus(id,actor.user_id,patch);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    },
  };
}
module.exports = { adminService };
