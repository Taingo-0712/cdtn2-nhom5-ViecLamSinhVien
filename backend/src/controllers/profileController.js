'use strict';
const { ApiError } = require('../middleware/errorHandler');
const { profilePatch } = require('../validators/profileValidator');
const { validateLogo } = require('../services/logoStorageService');
const { profileService } = require('../services/profileService');
function profileController(options) {
  const service = profileService(options);
  return {
    async get(req,res) { res.json({data:await service.get(req.auth)}); },
    async update(req,res) {
      let body = req.body;
      if (req.is('multipart/form-data')) {
        if (!body || Object.keys(body).length !== 1 || typeof body.profile !== 'string' || !req.file) throw new ApiError(400,'INVALID_MULTIPART','Cần profile JSON và một file logo.');
        try { body = JSON.parse(body.profile); } catch { throw new ApiError(400,'INVALID_MULTIPART','Profile JSON không hợp lệ.'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400,'INVALID_MULTIPART','Profile cần là một object JSON.');
      }
      const patch = profilePatch(body,req.auth.role,!!req.file);
      if (req.file) validateLogo(req.file);
      res.json({data:await service.update(req.authClaims,patch,req.file)});
    },
  };
}
module.exports = { profileController };
