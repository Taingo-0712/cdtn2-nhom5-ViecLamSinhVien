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
function employerJobController(options) {
  const service = require('../services/jobService').employerJobService(options);
  const {employerJobQuery,jobInput} = require('../validators/jobInputValidator');
  return {
    async list(req,res) { res.json(await service.list(req.auth,employerJobQuery(new URL(req.originalUrl,'http://localhost').searchParams))); },
    async create(req,res) { res.status(201).json(await service.create(req.authClaims,jobInput(req.body))); },
    async update(req,res) { res.json(await service.update(req.authClaims,jobId(req.params.jobId),jobInput(req.body,{partial:true}))); },
    async detail(req,res) {
      const {data,editLocked}=await service.detail(req.auth,jobId(req.params.jobId));
      if(editLocked!==undefined)res.set('X-Job-Edit-Locked',String(editLocked));
      res.json({data});
    },
  };
}
module.exports={jobController,employerJobController};
