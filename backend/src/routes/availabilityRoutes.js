'use strict';
const express=require('express');
const {requireAuth}=require('../middleware/requireAuth');
const {requireRole}=require('../middleware/requireRole');
const {ApiError}=require('../middleware/errorHandler');
const {noQuery}=require('./registrationRoutes');
function availabilityRoutes(options) {
  const router=express.Router();
  const controller=require('../controllers/availabilityController').availabilityController(require('../services/availabilityService').availabilityService(options));
  router.use(requireAuth(options),requireRole('STUDENT'));
  const noBody=(req,res,next)=>req.headers['transfer-encoding'] || Number(req.headers['content-length']||0)>0?next(new ApiError(400,'INVALID_QUERY','GET không nhận body.')):next();
  router.get('/availability',noQuery,noBody,controller.get);
  router.put('/availability',noQuery,(req,res,next)=>req.is('application/json')?next():next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.')),express.json({limit:'32kb'}),controller.replace);
  router.get('/job-recommendations',noBody,controller.recommendations);
  return router;
}
module.exports={availabilityRoutes};
