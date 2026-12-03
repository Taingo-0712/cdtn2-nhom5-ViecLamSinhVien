'use strict';
const {ApiError}=require('../middleware/errorHandler');
function jobStatusInput(body) {
  if(!body || typeof body!=='object' || Array.isArray(body) ||
    Object.keys(body).some(key=>!['status','cancel_reason'].includes(key)) ||
    !['FILLED','COMPLETED','CANCELLED'].includes(body.status) ||
    (body.cancel_reason!==undefined && body.cancel_reason!==null && typeof body.cancel_reason!=='string') ||
    (body.status!=='CANCELLED' && Object.hasOwn(body,'cancel_reason')))
    throw new ApiError(400,'VALIDATION_ERROR','Chỉ nhận status FILLED, COMPLETED hoặc CANCELLED và lý do khi hủy.');
  const reason=body.cancel_reason?.trim()||null;
  if(reason && [...reason].length>1000)throw new ApiError(400,'VALIDATION_ERROR','Lý do hủy tối đa 1000 ký tự.');
  return {status:body.status,cancel_reason:reason};
}
function reviewInput(body) {
  if(!body || typeof body!=='object' || Array.isArray(body) ||
    Object.keys(body).some(key=>!['rating','comment'].includes(key)) ||
    !Number.isInteger(body.rating) || body.rating<1 || body.rating>5 ||
    (body.comment!==undefined && body.comment!==null && (typeof body.comment!=='string' || [...body.comment].length>2000 || body.comment.includes('\u0000'))))
    throw new ApiError(400,'VALIDATION_ERROR','Chọn điểm nguyên từ 1 đến 5; nhận xét tối đa 2000 ký tự.');
  return {rating:body.rating,comment:body.comment??null};
}
function notificationQuery(params) {
  const q={},invalid=()=>{throw new ApiError(400,'INVALID_QUERY','Chỉ nhận page nguyên dương và size từ 1 đến 100.');};
  for(const [key,value] of params) {
    if(!['page','size'].includes(key) || Object.hasOwn(q,key) || /[\x00-\x1f\x7f]/.test(value))invalid();
    q[key]=value.trim();
  }
  for(const [key,fallback,max] of [['page',1,Number.MAX_SAFE_INTEGER],['size',20,100]]) {
    if(q[key]!==undefined && (!/^[1-9]\d*$/.test(q[key]) || !Number.isSafeInteger(Number(q[key])) || Number(q[key])>max))invalid();
    q[key]=Number(q[key]??fallback);
  }
  if(!Number.isSafeInteger((q.page-1)*q.size))invalid();
  return q;
}
module.exports={jobStatusInput,reviewInput,notificationQuery};
