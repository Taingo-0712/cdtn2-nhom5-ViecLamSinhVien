'use strict';
const { ApiError } = require('../middleware/errorHandler');
const idPattern = /^[1-9]\d{0,18}$/;
function validId(value) { return typeof value === 'string' && idPattern.test(value) && BigInt(value) <= 9223372036854775807n; }
function registerInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'VALIDATION_ERROR', 'Dữ liệu đăng ký không hợp lệ.');
  if (body.role === 'ADMIN') throw new ApiError(403, 'ROLE_NOT_ALLOWED', 'Không cho phép đăng ký quản trị viên.');
  const employer = body.role === 'EMPLOYER';
  const profileFields = employer ? ['display_name','contact_name','phone','business_type','tax_code','industry_id','province_code','ward_code','address_detail','introduction','website_url'] : ['full_name','phone','introduction'];
  const unknown = Object.keys(body).filter(key => !['email','password','role',...profileFields].includes(key));
  if (unknown.length) throw new ApiError(400, 'FIELD_NOT_ALLOWED', 'Trường không được phép.', unknown.map(field => ({ field, reason: 'Không thuộc yêu cầu đăng ký theo vai trò.' })));
  const result = { role: body.role, password: body.password };
  const details = [];
  function text(field, max, required = false, nullable = true) {
    const value = body[field];
    if (value === undefined || (value === null && nullable)) {
      if (required) details.push({ field, reason: 'Vui lòng nhập trường này.' });
      result[field] = null; return;
    }
    if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) {
      details.push({ field, reason: `Nhập chuỗi ${required ? '1' : '0'}–${max} ký tự.` }); return;
    }
    result[field] = value.trim() || null;
  }
  text('email',254,true,false);
  result.email = result.email?.toLowerCase();
  if (!result.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) details.push({ field: 'email', reason: 'Email không hợp lệ.' });
  if (!['STUDENT','EMPLOYER'].includes(body.role)) details.push({ field: 'role', reason: 'Chọn sinh viên hoặc nhà tuyển dụng.' });
  if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) details.push({ field: 'password', reason: 'Mật khẩu cần 8–128 ký tự.' });
  text('phone',11,employer);
  if (result.phone && !/^\d{10,11}$/.test(result.phone)) details.push({ field:'phone', reason:'Số điện thoại cần 10–11 chữ số.' });
  text('introduction',5000);
  if (employer) {
    text('display_name',200,true); text('contact_name',150,true); text('address_detail',255,true);
    text('tax_code',50); text('website_url',500);
    result.business_type = typeof body.business_type === 'string' ? body.business_type.trim() : body.business_type;
    if (!['COMPANY','INDIVIDUAL_SHOP'].includes(result.business_type)) details.push({ field:'business_type',reason:'Chọn loại hình đơn vị.' });
    result.industry_id = typeof body.industry_id === 'string' ? body.industry_id.trim() : body.industry_id;
    if (!validId(result.industry_id)) details.push({ field:'industry_id',reason:'ID lĩnh vực không hợp lệ.' });
    text('province_code',16,true); text('ward_code',16,true);
    if (result.website_url) {
      try { const url = new URL(result.website_url); if (!['http:','https:'].includes(url.protocol) || !url.hostname) throw Error(); }
      catch { details.push({ field:'website_url',reason:'Nhập URL http hoặc https hợp lệ.' }); }
    }
  } else text('full_name',150,true);
  if (details.length) throw new ApiError(400,'VALIDATION_ERROR','Vui lòng kiểm tra thông tin đăng ký.',details);
  return result;
}
module.exports = { registerInput, validId };
