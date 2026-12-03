'use strict';
const {workflowService}=require('../services/workflowService');
const {jobStatusInput}=require('../validators/workflowValidator');
const {jobId}=require('../validators/jobQueryValidator');
function workflowController(options) {
  const service=workflowService(options);
  return {async changeStatus(req,res) {
    res.set('Cache-Control','private, no-store');
    res.json(await service.changeStatus(req.authClaims,jobId(req.params.jobId),jobStatusInput(req.body)));
  }};
}
module.exports={workflowController};
