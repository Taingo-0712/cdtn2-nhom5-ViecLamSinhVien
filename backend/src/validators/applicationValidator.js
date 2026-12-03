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
module.exports={applicationInput};
