'use strict';
const { adminService } = require('../services/adminService');
const { adminUserId,adminUserQuery,adminUserStatus } = require('../validators/adminUserValidator');
function adminController(options) {
  const service = adminService(options);
  return {
    async listUsers(req,res) { res.json(await service.listUsers(adminUserQuery(new URL(req.originalUrl,'http://localhost').searchParams))); },
    async changeUserStatus(req,res) { res.json({data:await service.changeUserStatus(req.authClaims,adminUserId(req.params.user_id),adminUserStatus(req.body))}); },
  };
}
module.exports = { adminController };
