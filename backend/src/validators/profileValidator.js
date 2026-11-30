'use strict';
const { ApiError } = require('../middleware/errorHandler');
const { validId } = require('./registerValidator');
const studentFields = ['full_name','phone','introduction'];
const employerFields = ['display_name','contact_name','phone','introduction','business_type','tax_code','industry_id','province_code','ward_code','address_detail','website_url'];
const limits = {full_name:150,display_name:200,contact_name:150,phone:11,introduction:5000,tax_code:50,province_code:16,ward_code:16,address_detail:255,website_url:500};
const nullable = ['introduction','tax_code','website_url'];
function profilePatch(body, role, hasLogo = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400,'VALIDATION_ERROR','Hồ sơ cần là một object JSON.');
  const keys = Object.keys(body), fields = role === 'STUDENT' ? studentFields : employerFields;
  if (keys.some(key => ['email','role'].includes(key))) throw new ApiError(403,'FIELD_NOT_EDITABLE','Không được sửa email hoặc vai trò.');
  const unknown = keys.filter(key => !fields.includes(key));
  if (unknown.length) throw new ApiError(400,'FIELD_NOT_ALLOWED','Trường không được phép.',unknown.map(field=>({field,reason:'Không được sửa trường này.'})));
  if (!keys.length && !hasLogo) throw new ApiError(400,'EMPTY_PATCH','Chưa có thông tin cập nhật.');
  const result = {}, details = [];
  for (const field of keys) {
    const value = body[field], optional = nullable.includes(field) || (role === 'STUDENT' && field === 'phone');
    if (value === null && optional) { result[field] = null; continue; }
    if (typeof value !== 'string') { details.push({field,reason:'Giá trị phải là chuỗi hợp lệ.'}); continue; }
    const text = value.trim(); result[field] = text || (optional ? null : text);
    if ((!text && !optional) || (limits[field] && text.length > limits[field])) details.push({field,reason:`Nhập ${optional ? 'tối đa' : 'từ 1 đến'} ${limits[field] || 20} ký tự.`});
    if (field === 'phone' && text && !/^\d{10,11}$/.test(text)) details.push({field,reason:'Số điện thoại cần 10–11 chữ số.'});
    if (field === 'industry_id' && !validId(text)) details.push({field,reason:'ID lĩnh vực không hợp lệ.'});
    if (field === 'business_type' && !['COMPANY','INDIVIDUAL_SHOP'].includes(text)) details.push({field,reason:'Chọn loại hình hợp lệ.'});
    if (field === 'website_url' && text) {
      try { const url = new URL(text); if (!['http:','https:'].includes(url.protocol) || !url.hostname) throw Error(); }
      catch { details.push({field,reason:'Nhập URL http hoặc https hợp lệ.'}); }
    }
  }
  if (role === 'EMPLOYER' && keys.includes('province_code') !== keys.includes('ward_code')) details.push({field:'ward_code',reason:'Gửi cả tỉnh/thành và phường/xã khi cập nhật địa bàn.'});
  if (details.length) throw new ApiError(400,'VALIDATION_ERROR','Vui lòng kiểm tra thông tin hồ sơ.',details);
  return result;
}
module.exports = { profilePatch, studentFields, employerFields };
