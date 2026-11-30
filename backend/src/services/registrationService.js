'use strict';
const { getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { registrationRepository } = require('../repositories/registrationRepository');
const { hashPassword } = require('./authService');
const { logoStorageService } = require('./logoStorageService');
const { canReadPublicDetail } = require('./jobVisibility');
function registrationService({ db, storage = logoStorageService() } = {}) {
  const pool = () => db || getPool();
  return {
    async register(input, file) {
      const hash = await hashPassword(input.password);
      const client = await pool().connect();
      let key, committed = false;
      try {
        await client.query('BEGIN');
        const repo = registrationRepository(client);
        // A new, uncommitted user has no contenders. Category lock follows user.
        const user = await repo.insertUser(input,hash);
        if (input.role === 'EMPLOYER') {
          if (!await repo.checkIndustry(input.industry_id)) throw new ApiError(400,'INDUSTRY_NOT_FOUND','Lĩnh vực không tồn tại hoặc đã ngừng sử dụng.',[{field:'industry_id',reason:'Chọn lĩnh vực đang hoạt động.'}]);
          if (!await repo.checkLocation(input.province_code,input.ward_code)) throw new ApiError(400,'INVALID_LOCATION','Địa bàn không hợp lệ.',[{field:'ward_code',reason:'Chọn phường/xã đang hoạt động thuộc tỉnh đã chọn.'}]);
          if (file) key = await storage.save(file);
        }
        const profile = await repo.insertProfile(user,input,key || null);
        await client.query('COMMIT'); committed = true;
        return { user,profile };
      } catch (error) {
        await client.query('ROLLBACK');
        if (error.code === '23505' && error.constraint === 'users_email_key') throw new ApiError(409,'EMAIL_ALREADY_EXISTS','Email đã được đăng ký.',[{field:'email',reason:'Email đã tồn tại.'}]);
        throw error;
      } finally {
        client.release();
        if (key && !committed) await storage.remove(key).catch(() => console.error('LOGO_CLEANUP_FAILED'));
      }
    },
    async industries() { return registrationRepository(pool()).industries(); },
    async logo(id, auth) {
      const owner = await registrationRepository(pool()).logoOwner(id);
      const publicAllowed = owner && owner.has_approved_job && canReadPublicDetail({ ...owner, moderation_status:'APPROVED' });
      const privateAllowed = auth && (auth.role === 'ADMIN' || (auth.role === 'EMPLOYER' && auth.user_id === id && owner?.account_status === 'ACTIVE' && owner.employer_role === 'EMPLOYER'));
      if (!owner?.logo_storage_key || (!publicAllowed && !privateAllowed)) throw new ApiError(404,'LOGO_NOT_FOUND','Không tìm thấy logo.');
      return storage.read(owner.logo_storage_key);
    },
  };
}
module.exports = { registrationService };
