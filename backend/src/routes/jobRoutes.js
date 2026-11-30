'use strict';
const {Router}=require('express');
const {jobController}=require('../controllers/jobController');
const {jobService}=require('../services/jobService');
const {jobRepository}=require('../repositories/jobRepository');
// Only test harness mounts this router in D01; app.js intentionally does not.
module.exports=function jobRoutes(db) {
  const router=Router();
  const controller=jobController(jobService(jobRepository(db)));
  router.get('/',controller.list); router.get('/:jobId',controller.detail);
  return router;
};
