'use strict';
const {Router,json}=require('express');
const {ApiError}=require('../middleware/errorHandler');
const {requireAuth}=require('../middleware/requireAuth');
const {requireRole}=require('../middleware/requireRole');
const {noQuery}=require('./registrationRoutes');
const {workflowController}=require('../controllers/workflowController');
function workflowRoutes(options) {
  const router=Router(),controller=workflowController(options);
  router.get('/notifications',requireAuth(options),(req,res,next)=>{
    res.set('Cache-Control','private, no-store');next();
  },requireRole('STUDENT'),(req,res,next)=>{
    if(req.headers['transfer-encoding'] || req.headers['content-length'] && req.headers['content-length']!=='0')
      throw new ApiError(400,'INVALID_QUERY','GET không nhận body.');
    next();
  },controller.notifications);
  router.get('/applications/:applicationId/reviews',requireAuth(options),noQuery,controller.reviews);
  router.post('/applications/:applicationId/reviews',requireAuth(options),noQuery,(req,res,next)=>{
    if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.');
    next();
  },json({limit:'32kb'}),controller.createReview);
  router.patch('/jobs/:jobId/status',requireAuth(options),requireRole('EMPLOYER'),noQuery,(req,res,next)=>{
    if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.');
    next();
  },json({limit:'16kb'}),controller.changeStatus);
  return router;
}
module.exports={workflowRoutes};
