'use strict';
const {workflowService}=require('../services/workflowService');
const {jobStatusInput,reviewInput,notificationQuery}=require('../validators/workflowValidator');
const {jobId}=require('../validators/jobQueryValidator');
function workflowController(options) {
  const service=workflowService(options);
  return {
    async notifications(req,res) {res.json(await service.notifications(req.authClaims,notificationQuery(new URL(req.originalUrl,'http://localhost').searchParams)));},
    async reviews(req,res) {res.json(await service.reviews(req.authClaims,jobId(req.params.applicationId)));},
    async createReview(req,res) {res.status(201).json(await service.createReview(req.authClaims,jobId(req.params.applicationId),reviewInput(req.body)));},
    async changeStatus(req,res) {
    res.set('Cache-Control','private, no-store');
    res.json(await service.changeStatus(req.authClaims,jobId(req.params.jobId),jobStatusInput(req.body)));
  }};
}
module.exports={workflowController};
