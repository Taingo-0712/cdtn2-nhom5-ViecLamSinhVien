'use strict';
const { getPool } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { userRepository } = require('../repositories/userRepository');
const { adminRepository } = require('../repositories/adminRepository');
const { assertCurrentUser } = require('./authService');
function adminService({db} = {}) {
  return {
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
