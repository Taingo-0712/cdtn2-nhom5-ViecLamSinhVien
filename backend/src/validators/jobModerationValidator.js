'use strict';
const { ApiError } = require('../middleware/errorHandler');
function moderationQuery(params) {
  const query = {};
  const invalid = () => { throw new ApiError(400,'INVALID_QUERY','Bộ lọc kiểm duyệt không hợp lệ.'); };
  for (const [key,value] of params) {
    if (!['moderation_status','scope','status','page','size'].includes(key) || Object.hasOwn(query,key) || /[\x00-\x1f\x7f]/.test(value)) invalid();
    query[key] = value.trim();
  }
  if (query.scope !== undefined && (query.scope !== 'all' || query.moderation_status !== undefined)) invalid();
  if (query.moderation_status !== undefined && !['PENDING','APPROVED','REJECTED'].includes(query.moderation_status)) invalid();
  if (query.status !== undefined && !['RECRUITING','FILLED','COMPLETED','EXPIRED','CANCELLED'].includes(query.status)) invalid();
  for (const [key,fallback,max] of [['page',1,Number.MAX_SAFE_INTEGER],['size',20,100]]) {
    if (query[key] !== undefined && (!/^[1-9]\d*$/.test(query[key]) || !Number.isSafeInteger(Number(query[key])) || Number(query[key]) > max)) invalid();
    query[key] = Number(query[key] ?? fallback);
  }
  if (!Number.isSafeInteger((query.page-1)*query.size)) invalid();
  if (!query.scope && query.moderation_status === undefined) query.moderation_status = 'PENDING';
  return query;
}
function moderationInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400,'VALIDATION_ERROR','Cần một object JSON.');
  if (!Object.keys(body).length) throw new ApiError(400,'EMPTY_PATCH','Chưa có quyết định kiểm duyệt.');
  if (Object.keys(body).some(key=>!['moderation_status','moderation_reason'].includes(key))) throw new ApiError(400,'FIELD_NOT_ALLOWED','Có trường không được phép.');
  if (!['APPROVED','REJECTED'].includes(body.moderation_status)) throw new ApiError(400,'VALIDATION_ERROR','Chọn duyệt hoặc từ chối.',[{field:'moderation_status',reason:'Chọn APPROVED hoặc REJECTED.'}]);
  if (body.moderation_status === 'APPROVED') {
    if (body.moderation_reason !== undefined && body.moderation_reason !== null) throw new ApiError(400,'VALIDATION_ERROR','Duyệt tin không nhận lý do từ chối.',[{field:'moderation_reason',reason:'Bỏ lý do hoặc gửi null khi duyệt.'}]);
    return {moderation_status:'APPROVED',moderation_reason:null};
  }
  if (typeof body.moderation_reason !== 'string' || !body.moderation_reason.trim() || body.moderation_reason.trim().length > 1000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.moderation_reason)) throw new ApiError(400,'VALIDATION_ERROR','Nhập lý do từ chối từ 1 đến 1.000 ký tự.',[{field:'moderation_reason',reason:'Nhập lý do từ chối từ 1 đến 1.000 ký tự.'}]);
  return {moderation_status:'REJECTED',moderation_reason:body.moderation_reason.trim()};
}
module.exports = { moderationQuery,moderationInput };
