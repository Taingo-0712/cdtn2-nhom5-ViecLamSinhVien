'use strict';
const { adminService } = require('../services/adminService');
const { adminUserId,adminUserQuery,adminUserStatus } = require('../validators/adminUserValidator');
const { jobId } = require('../validators/jobQueryValidator');
const { moderationQuery,moderationInput } = require('../validators/jobModerationValidator');
function adminController(options) {
  const service = adminService(options);
  return {
    async dashboard(req,res) { res.json({data:await service.dashboard(req.authClaims)}); },
    async listJobs(req,res) { res.json(await service.listJobs(moderationQuery(new URL(req.originalUrl,'http://localhost').searchParams))); },
    async jobDetail(req,res) { res.json({data:await service.jobDetail(jobId(req.params.job_id))}); },
    async moderateJob(req,res) { res.json({data:await service.moderateJob(req.authClaims,jobId(req.params.job_id),moderationInput(req.body))}); },
    async listUsers(req,res) { res.json(await service.listUsers(adminUserQuery(new URL(req.originalUrl,'http://localhost').searchParams))); },
    async changeUserStatus(req,res) { res.json({data:await service.changeUserStatus(req.authClaims,adminUserId(req.params.user_id),adminUserStatus(req.body))}); },
  };
}
module.exports = { adminController };
