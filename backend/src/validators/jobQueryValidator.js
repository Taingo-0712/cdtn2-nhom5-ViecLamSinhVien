'use strict';
const { ApiError } = require('../middleware/errorHandler');
const queryKeys = ['keyword','category_id','city','salary_min','salary_max','salary_unit','status','schedule_type','day_of_week','time_from','time_to','date_from','date_to','page','size','locations'];
function invalid() { throw new ApiError(400, 'INVALID_QUERY', 'Điều kiện tìm kiếm không hợp lệ.'); }
function jobId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,18}$/.test(value) || BigInt(value) > 9223372036854775807n)
    throw new ApiError(400, 'INVALID_ID', 'Mã tin tuyển dụng không hợp lệ.');
  return value;
}
function jobQuery(params) {
  const q = {};
  for (const [key,value] of params) {
    if (!queryKeys.includes(key) || Object.hasOwn(q,key) || /[\x00-\x1f\x7f]/.test(value)) invalid();
    q[key] = value.trim();
  }
  for (const [key,fallback,max] of [['page',1,Number.MAX_SAFE_INTEGER],['size',20,100]]) {
    if (q[key] !== undefined && (!/^[1-9]\d*$/.test(q[key]) || !Number.isSafeInteger(Number(q[key])) || Number(q[key]) > max)) invalid();
    q[key] = Number(q[key] ?? fallback);
  }
  if (!Number.isSafeInteger((q.page-1)*q.size)) invalid();
  if ((q.keyword?.length || 0)>200 || (q.city?.length || 0)>100) invalid();
  if (q.category_id !== undefined) { try { jobId(q.category_id); } catch { invalid(); } }
  for (const key of ['salary_min','salary_max']) if (q[key] !== undefined && !/^\d{1,10}(\.\d{1,2})?$/.test(q[key])) invalid();
  if ((q.salary_min !== undefined || q.salary_max !== undefined) && !q.salary_unit) invalid();
  if (q.salary_min !== undefined && q.salary_max !== undefined && Number(q.salary_min)>Number(q.salary_max)) invalid();
  for (const [key,values] of [['salary_unit',['HOUR','DAY','SHIFT','MONTH']],['status',['RECRUITING','FILLED','COMPLETED','EXPIRED','CANCELLED']],['schedule_type',['WEEKLY','ONE_TIME']]])
    if (q[key] !== undefined && !values.includes(q[key])) invalid();
  if (q.day_of_week !== undefined && !/^[1-7]$/.test(q.day_of_week)) invalid();
  for (const key of ['date_from','date_to']) if (q[key] !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(q[key]) || q[key]<'0001-01-01' || Number.isNaN(Date.parse(q[key])) || new Date(q[key]).toISOString().slice(0,10)!==q[key])) invalid();
  if (!!q.date_from !== !!q.date_to || (q.date_from && q.date_from>q.date_to)) invalid();
  for (const key of ['time_from','time_to']) if (q[key] !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(q[key])) invalid();
  if (!!q.time_from !== !!q.time_to || (q.time_from && (!q.day_of_week && !q.date_from || q.time_from===q.time_to))) invalid();
  if (q.locations !== undefined) {
    if (q.city !== undefined) invalid();
    try { q.locations=JSON.parse(q.locations); } catch { invalid(); }
    if (!Array.isArray(q.locations) || q.locations.length>34) invalid();
    const provinces=new Set(),wards=new Set();
    for (const group of q.locations) {
      if (!group || typeof group!=='object' || Object.keys(group).sort().join()!=='province_code,ward_codes' || typeof group.province_code!=='string' || !/^\S{1,16}$/.test(group.province_code) || provinces.has(group.province_code) || !Array.isArray(group.ward_codes)) invalid();
      provinces.add(group.province_code);
      for (const code of group.ward_codes) { if (typeof code!=='string' || !/^\S{1,16}$/.test(code) || wards.has(code)) invalid(); wards.add(code); }
    }
    if (wards.size>200) invalid();
  }
  return q;
}
module.exports = { jobId, jobQuery, queryKeys };
