'use strict';
const { getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { profileRepository, profileDto } = require('../repositories/profileRepository');
const { registrationRepository } = require('../repositories/registrationRepository');
const { userRepository } = require('../repositories/userRepository');
const { recheckAuthAfterLock } = require('./authService');
const { logoStorageService } = require('./logoStorageService');
function profileService({db, storage = logoStorageService()} = {}) {
  const pool = () => db || getPool();
  // Failed compensation is retried on the next write; never remove a referenced file.
  const pendingCleanup = new Set();
  async function cleanup() {
    for (const key of pendingCleanup) {
      try {
        if (!await profileRepository(pool(),'EMPLOYER').logoReferenced(key)) await storage.remove(key);
        pendingCleanup.delete(key);
      } catch { console.error('LOGO_CLEANUP_PENDING'); }
    }
  }
  const inconsistent = () => new ApiError(500,'PROFILE_INCONSISTENT','Tài khoản chưa có hồ sơ tương ứng.');
  return {
    async get(auth) {
      const profile = await profileRepository(pool(),auth.role).find(auth.user_id);
      if (!profile) throw inconsistent();
      const user = await userRepository(pool()).findById(auth.user_id);
      return profileDto(profile,user.email);
    },
    async update(claims, patch, file) {
      const client = await pool().connect();
      let newKey, oldKey, result, committed = false;
      try {
        await client.query('BEGIN');
        const auth = await recheckAuthAfterLock(client,claims);
        const repo = profileRepository(client,auth.role), current = await repo.find(auth.user_id,true);
        if (!current) throw inconsistent();
        if (auth.role === 'EMPLOYER') {
          const validation = registrationRepository(client);
          if (patch.industry_id !== undefined && patch.industry_id !== current.industry_id && !await validation.checkIndustry(patch.industry_id)) throw new ApiError(400,'INDUSTRY_NOT_FOUND','Lĩnh vực không tồn tại hoặc đã ngừng sử dụng.',[{field:'industry_id',reason:'Chọn lĩnh vực đang hoạt động.'}]);
          if (patch.province_code !== undefined && (patch.province_code !== current.province_code || patch.ward_code !== current.ward_code) && !await validation.checkLocation(patch.province_code,patch.ward_code)) throw new ApiError(400,'INVALID_LOCATION','Địa bàn không hợp lệ.',[{field:'ward_code',reason:'Chọn phường/xã đang hoạt động thuộc tỉnh đã chọn.'}]);
          if (file) { newKey = await storage.save(file); oldKey = current.logo_storage_key; }
        }
        const profile = await repo.update(auth.user_id,newKey ? {...patch,logo_storage_key:newKey} : patch);
        const user = await userRepository(client).findById(auth.user_id);
        result = profileDto(profile,user.email);
        await client.query('COMMIT'); committed = true;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
        if (committed && oldKey) pendingCleanup.add(oldKey);
        if (!committed && newKey) pendingCleanup.add(newKey);
        await cleanup();
      }
      return result;
    },
  };
}
module.exports = { profileService };
