'use strict';
const {Router}=require('express');
const {jobController}=require('../controllers/jobController');
const {jobService}=require('../services/jobService');
const {jobRepository}=require('../repositories/jobRepository');
const {requireAuth}=require('../middleware/requireAuth');
// Only test harness mounts this router in D01; app.js intentionally does not.
module.exports=function jobRoutes(db, authOptions) {
  const router=Router();
  const controller=jobController(jobService(jobRepository(db)));
  router.use((req,res,next)=>{
    if(req.headers.authorization===undefined || !authOptions) return next();
    return requireAuth(authOptions)(req,res,next);
  });
  router.get('/',controller.list); router.get('/:jobId',controller.detail);
  return router;
};
