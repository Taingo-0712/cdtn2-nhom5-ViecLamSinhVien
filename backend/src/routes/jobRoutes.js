'use strict';
const {Router}=require('express');
const {jobController}=require('../controllers/jobController');
const {jobService}=require('../services/jobService');
const {jobRepository}=require('../repositories/jobRepository');
const {requireAuth}=require('../middleware/requireAuth');
// Optional authentication still validates any supplied token on public reads.
module.exports=function jobRoutes(db, authOptions) {
  const router=Router();
  const repositoryDb=db || {query:(...args)=>require('../config/db').getPool().query(...args)};
  const controller=jobController(jobService(jobRepository(repositoryDb)));
  router.use((req,res,next)=>{
    if(req.headers.authorization===undefined || !authOptions) return next();
    return requireAuth(authOptions)(req,res,next);
  });
  router.get('/',controller.list); router.get('/:jobId',controller.detail);
  return router;
};
module.exports.employerJobRoutes = function employerJobRoutes(options) {
  const express = require('express');
  const {ApiError} = require('../middleware/errorHandler');
  const {requireRole} = require('../middleware/requireRole');
  const {noQuery} = require('./registrationRoutes');
  const controller = require('../controllers/jobController').employerJobController(options);
  const router = Router(), guards = [requireAuth(options),requireRole('EMPLOYER')];
  router.get('/employer/jobs',...guards,(req,res,next)=>{
    if (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length']!=='0')) return next(new ApiError(400,'INVALID_QUERY','GET không nhận body.'));
    next();
  },controller.list);
  const jsonBody=(req,res,next)=>{
    if (!req.is('application/json')) return next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.'));
    next();
  };
  router.post('/jobs',...guards,noQuery,jsonBody,express.json({limit:'128kb'}),controller.create);
  router.patch('/jobs/:jobId',...guards,noQuery,jsonBody,express.json({limit:'128kb'}),controller.update);
  router.get('/jobs/:jobId',noQuery,(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(req.headers['transfer-encoding'] || Number(req.headers['content-length']||0)>0)return next(new ApiError(400,'INVALID_QUERY','GET không nhận body.'));
    return req.headers.authorization===undefined?next():requireAuth(options)(req,res,next);
  },controller.detail);
  return router;
};
