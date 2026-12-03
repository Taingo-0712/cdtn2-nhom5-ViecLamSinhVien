'use strict';
const {applicationService}=require('../services/applicationService');
const {applicationInput}=require('../validators/applicationValidator');
const {jobId}=require('../validators/jobQueryValidator');
function applicationController(options) {
  const service=applicationService(options);
  return {async apply(req,res) {
    const result=await service.apply(req.authClaims,jobId(req.params.jobId),applicationInput(req.body),req.file);
    res.location(`/api/applications/${result.data.application_id}`).status(201).json(result);
  }};
}
module.exports={applicationController};
