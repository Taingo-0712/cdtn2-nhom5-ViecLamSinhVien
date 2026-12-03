'use strict';
const {Router,json}=require('express');
const {ApiError}=require('../middleware/errorHandler');
const {requireAuth}=require('../middleware/requireAuth');
const {requireRole}=require('../middleware/requireRole');
const {noQuery}=require('./registrationRoutes');
const {workflowController}=require('../controllers/workflowController');
function workflowRoutes(options) {
  const router=Router(),controller=workflowController(options);
  router.patch('/jobs/:jobId/status',requireAuth(options),requireRole('EMPLOYER'),noQuery,(req,res,next)=>{
    if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.');
    next();
  },json({limit:'16kb'}),controller.changeStatus);
  return router;
}
module.exports={workflowRoutes};
