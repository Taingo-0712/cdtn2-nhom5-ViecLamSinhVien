'use strict';
const express = require('express');
const { ApiError } = require('../middleware/errorHandler');
const { requireAuth } = require('../middleware/requireAuth');
const { requireRole } = require('../middleware/requireRole');
const { noQuery } = require('./registrationRoutes');
const { adminController } = require('../controllers/adminController');
const { jobCategoryController } = require('../controllers/jobCategoryController');
const { categoryRead } = require('./jobCategoryRoutes');
function adminRoutes(options) {
  const router = express.Router(), controller = adminController(options);
  const guards = [requireAuth(options),requireRole('ADMIN')];
  router.get('/dashboard',...guards,noQuery,controller.dashboard);
  const categories = jobCategoryController(options);
  const categoryJson = (req,res,next)=>{
    if (!req.is('application/json')) return next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.'));
    next();
  };
  router.get('/job-categories',...guards,categoryRead,categories.listAdmin);
  router.get('/jobs',...guards,categoryRead,controller.listJobs);
  router.get('/jobs/:job_id',...guards,noQuery,categoryRead,controller.jobDetail);
  router.patch('/jobs/:job_id/moderation',...guards,noQuery,categoryJson,express.json({limit:'16kb'}),controller.moderateJob);
  router.post('/job-categories',...guards,noQuery,categoryJson,express.json({limit:'16kb'}),categories.create);
  router.patch('/job-categories/:category_id',...guards,noQuery,categoryJson,express.json({limit:'16kb'}),categories.update);
  router.get('/users',...guards,(req,res,next)=>{
    if (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length'] !== '0')) return next(new ApiError(400,'INVALID_QUERY','Danh sách không nhận GET body.'));
    next();
  },controller.listUsers);
  router.patch('/users/:user_id/status',...guards,noQuery,(req,res,next)=>{
    if (!req.is('application/json')) return next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.'));
    next();
  },express.json({limit:'16kb'}),controller.changeUserStatus);
  return router;
}
module.exports = { adminRoutes };
