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
module.exports={jobStatusInput};
