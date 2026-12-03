'use strict';
const {ApiError}=require('../middleware/errorHandler');
const {validId}=require('./registerValidator');
function applicationInput(body={}) {
  if(Object.keys(body).some(k=>k!=='selected_slot_ids'))throw new ApiError(400,'INVALID_MULTIPART','Chỉ nhận cv và selected_slot_ids.');
  let ids=[];
  if(body.selected_slot_ids!==undefined) {
    try {if(typeof body.selected_slot_ids!=='string')throw Error();ids=JSON.parse(body.selected_slot_ids);if(!Array.isArray(ids))throw Error();}
    catch {throw new ApiError(400,'INVALID_MULTIPART','selected_slot_ids phải là JSON array.');}
  }
  if(ids.length>21 || ids.some(id=>!validId(id)) || new Set(ids).size!==ids.length)throw new ApiError(400,'VALIDATION_ERROR','Chọn ca hợp lệ, không trùng, bằng ID chuỗi.');
  return ids;
}
function applicationQuery(params) {
  const q={};
  const invalid=()=>{throw new ApiError(400,'INVALID_QUERY','Bộ lọc đơn ứng tuyển không hợp lệ.');};
  for(const [key,value] of params) {
    if(!['status','page','size'].includes(key) || Object.hasOwn(q,key) || /[\x00-\x1f\x7f]/.test(value))invalid();
    q[key]=value.trim();
  }
  if(q.status!==undefined && !['PENDING','APPROVED','REJECTED','JOB_EXPIRED','JOB_CANCELLED'].includes(q.status))invalid();
  for(const [key,fallback,max] of [['page',1,Number.MAX_SAFE_INTEGER],['size',20,100]]) {
    if(q[key]!==undefined && (!/^[1-9]\d*$/.test(q[key]) || !Number.isSafeInteger(Number(q[key])) || Number(q[key])>max))invalid();
    q[key]=Number(q[key]??fallback);
  }
  if(!Number.isSafeInteger((q.page-1)*q.size))invalid();
  return q;
}
module.exports={applicationInput,applicationQuery};
