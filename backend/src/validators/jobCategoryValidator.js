'use strict';
const { ApiError } = require('../middleware/errorHandler');
const { validId } = require('./registerValidator');
function categoryId(value) {
  if (!validId(value)) throw new ApiError(400,'INVALID_ID','Mã danh mục không hợp lệ.');
  return value;
}
function categoryQuery(params,admin=false) {
  const query = {}, invalid = () => { throw new ApiError(400,'INVALID_QUERY','Bộ lọc danh mục không hợp lệ.'); };
  for (const [key,value] of params) {
    if (!(admin ? ['is_active','page','size'] : ['scope']).includes(key) || Object.hasOwn(query,key) || /[\x00-\x1f\x7f]/.test(value)) invalid();
    query[key] = value.trim();
  }
  if (!admin) {
    if (query.scope !== undefined && !['selection','filter'].includes(query.scope)) invalid();
    return {scope:query.scope ?? 'selection'};
  }
  if (query.is_active !== undefined) {
    if (!['true','false'].includes(query.is_active)) invalid();
    query.is_active = query.is_active === 'true';
  }
  for (const [key,fallback,max] of [['page',1,Number.MAX_SAFE_INTEGER],['size',20,100]]) {
    if (query[key] !== undefined && (!/^[1-9]\d*$/.test(query[key]) || !Number.isSafeInteger(Number(query[key])) || Number(query[key])>max)) invalid();
    query[key] = Number(query[key] ?? fallback);
  }
  if (!Number.isSafeInteger((query.page-1)*query.size)) invalid();
  return query;
}
function categoryInput(body,patch=false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400,'VALIDATION_ERROR','Cần một object JSON.');
  const keys = Object.keys(body), result = {};
  if (patch && !keys.length) throw new ApiError(400,'EMPTY_PATCH','Chưa có thay đổi.');
  if (keys.some(key=>!(patch?['name','is_active']:['name']).includes(key))) throw new ApiError(400,'FIELD_NOT_ALLOWED','Có trường không được phép.');
  const details = [];
  if (!patch || Object.hasOwn(body,'name')) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.includes('\u0000') || [...body.name.trim()].length>100) details.push({field:'name',reason:'Nhập tên từ 1 đến 100 ký tự.'});
    else result.name = body.name.trim();
  }
  if (Object.hasOwn(body,'is_active')) {
    if (typeof body.is_active !== 'boolean') details.push({field:'is_active',reason:'Trạng thái phải là boolean.'});
    else result.is_active = body.is_active;
  }
  if (details.length) throw new ApiError(400,'VALIDATION_ERROR','Danh mục không hợp lệ.',details);
  return result;
}
module.exports = { categoryId,categoryQuery,categoryInput };
