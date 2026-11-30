'use strict';
const { ApiError } = require('../middleware/errorHandler');
const { validId } = require('./registerValidator');
function adminUserId(value) {
  if (!validId(value)) throw new ApiError(400,'INVALID_ID','Mã tài khoản không hợp lệ.');
  return value;
}
function adminUserQuery(params) {
  const query = {};
  const invalid = () => { throw new ApiError(400,'INVALID_QUERY','Bộ lọc tài khoản không hợp lệ.'); };
  for (const [key,value] of params) {
    if (!['role','account_status','page','size'].includes(key) || Object.hasOwn(query,key) || /[\x00-\x1f\x7f]/.test(value)) invalid();
    query[key] = value.trim();
  }
  if (query.role !== undefined && !['STUDENT','EMPLOYER'].includes(query.role)) invalid();
  if (query.account_status !== undefined && !['ACTIVE','LOCKED'].includes(query.account_status)) invalid();
  for (const [key,fallback,max] of [['page',1,Number.MAX_SAFE_INTEGER],['size',20,100]]) {
    if (query[key] !== undefined && (!/^[1-9]\d*$/.test(query[key]) || !Number.isSafeInteger(Number(query[key])) || Number(query[key]) > max)) invalid();
    query[key] = Number(query[key] ?? fallback);
  }
  if (!Number.isSafeInteger((query.page-1)*query.size)) invalid();
  return query;
}
function adminUserStatus(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400,'VALIDATION_ERROR','Cần một object JSON.');
  const keys = Object.keys(body);
  if (!keys.length) throw new ApiError(400,'EMPTY_PATCH','Chưa có thay đổi.');
  if (keys.some(key => !['account_status','lock_reason'].includes(key))) throw new ApiError(400,'FIELD_NOT_ALLOWED','Có trường không được phép.');
  if (!['ACTIVE','LOCKED'].includes(body.account_status)) throw new ApiError(400,'VALIDATION_ERROR','Trạng thái không hợp lệ.',[{field:'account_status',reason:'Chọn ACTIVE hoặc LOCKED.'}]);
  if (body.account_status === 'ACTIVE') {
    if (Object.hasOwn(body,'lock_reason')) throw new ApiError(400,'VALIDATION_ERROR','Mở khóa không nhận lý do mới.',[{field:'lock_reason',reason:'Không gửi lý do khi mở khóa.'}]);
    return {account_status:'ACTIVE'};
  }
  if (typeof body.lock_reason !== 'string' || !body.lock_reason.trim() || body.lock_reason.trim().length > 1000) throw new ApiError(400,'VALIDATION_ERROR','Cần lý do khóa từ 1 đến 1.000 ký tự.',[{field:'lock_reason',reason:'Nhập lý do khóa từ 1 đến 1.000 ký tự.'}]);
  return {account_status:'LOCKED',lock_reason:body.lock_reason.trim()};
}
module.exports = { adminUserId, adminUserQuery, adminUserStatus };
