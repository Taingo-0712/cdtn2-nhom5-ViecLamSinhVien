'use strict';
const {applicationService}=require('../services/applicationService');
const {applicationInput,applicationQuery,applicationDecision}=require('../validators/applicationValidator');
const {jobId}=require('../validators/jobQueryValidator');
function applicationController(options) {
  const service=applicationService(options);
  return {
    async listStudent(req,res) {res.json(await service.listStudent(req.authClaims,applicationQuery(new URL(req.originalUrl,'http://localhost').searchParams)));},
    async decide(req,res) {res.json(await service.decide(req.authClaims,jobId(req.params.applicationId),applicationDecision(req.body)));},
    async list(req,res) {res.json(await service.list(req.authClaims,jobId(req.params.jobId),applicationQuery(new URL(req.originalUrl,'http://localhost').searchParams)));},
    async detail(req,res) {res.json(await service.detail(req.authClaims,jobId(req.params.applicationId)));},
    async cv(req,res) {
      const buffer=await service.cv(req.authClaims,jobId(req.params.applicationId));
      res.set({'Content-Type':'application/pdf','Content-Disposition':'inline; filename="cv.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}).send(buffer);
    },
    async apply(req,res) {
    const result=await service.apply(req.authClaims,jobId(req.params.jobId),applicationInput(req.body),req.file);
    res.location(`/api/applications/${result.data.application_id}`).status(201).json(result);
  }};
}
module.exports={applicationController};
