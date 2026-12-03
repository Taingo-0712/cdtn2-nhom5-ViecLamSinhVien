'use strict';
const {ApiError}=require('../middleware/errorHandler');
const {jobQuery}=require('../validators/jobQueryValidator');
const {validateAvailability}=require('../services/scheduleRules');
function availabilityController(service) {
  return {
    async get(req,res,next) {try {res.json(await service.get(req.auth));}catch(error){next(error);}},
    async replace(req,res,next) {try {res.json(await service.replace(req.authClaims,validateAvailability(req.body)));}catch(error){next(error);}},
    async recommendations(req,res,next) {
      try {
        const params=new URL(req.originalUrl,'http://internal').searchParams;
        for(const key of params.keys())if(!['page','size','city','category_id','locations'].includes(key))throw new ApiError(400,'INVALID_QUERY','Điều kiện gợi ý không hợp lệ.');
        res.json(await service.recommendations(req.auth,jobQuery(params)));
      } catch(error){next(error);}
    },
  };
}
module.exports={availabilityController};
