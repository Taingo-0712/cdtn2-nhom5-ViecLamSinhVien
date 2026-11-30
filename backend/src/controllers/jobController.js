'use strict';
const {ApiError}=require('../middleware/errorHandler');
const {jobId,jobQuery}=require('../validators/jobQueryValidator');
function jobController(service) {
  const handle=action=>async(req,res,next)=>{try {
    // A supplied token must be verified even for public reads. Authenticated
    // reads retain the public visibility predicate until history/owner scopes land.
    if (req.headers.authorization !== undefined && !req.auth) throw new ApiError(401,'INVALID_TOKEN','Phiên đăng nhập không hợp lệ.');
    if (req.headers['transfer-encoding'] || Number(req.headers['content-length']||0)>0) throw new ApiError(400,'INVALID_QUERY','GET không nhận nội dung yêu cầu.');
    res.set('Cache-Control','no-store');
    res.json(await action(req));
  } catch(error) { next(error); }};
  return {
    list:handle(req=>service.list(jobQuery(new URL(req.originalUrl,'http://localhost').searchParams))),
    detail:handle(req=>{
      if (new URL(req.originalUrl,'http://localhost').search) throw new ApiError(400,'INVALID_QUERY','Chi tiết tin không nhận query.');
      return service.detail(jobId(req.params.jobId));
    }),
  };
}
module.exports={jobController};
