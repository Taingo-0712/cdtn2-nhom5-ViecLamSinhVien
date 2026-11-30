'use strict';
const { ApiError } = require('../middleware/errorHandler');
const { registerInput } = require('../validators/registerValidator');
const { validateLogo } = require('../services/logoStorageService');
const { registrationService } = require('../services/registrationService');
function registrationController(options) {
  const service = registrationService(options);
  return {
    async register(req,res) {
      let body = req.body;
      if (req.is('multipart/form-data')) {
        if (!body || Object.keys(body).length !== 1 || typeof body.profile !== 'string' || !req.file) throw new ApiError(400,'INVALID_MULTIPART','Cần profile JSON và một file logo.');
        try { body = JSON.parse(body.profile); } catch { throw new ApiError(400,'INVALID_MULTIPART','Profile JSON không hợp lệ.'); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400,'INVALID_MULTIPART','Profile cần là một object JSON.');
        if (body.role === 'STUDENT') throw new ApiError(400,'INVALID_MULTIPART','Sinh viên đăng ký bằng JSON.');
      }
      const input = registerInput(body);
      if (req.file) validateLogo(req.file);
      res.status(201).json({ data:await service.register(input,req.file) });
    },
    async industries(req,res) { res.json({data:await service.industries()}); },
    async logo(req,res) {
      const {buffer,type} = await service.logo(req.params.user_id,req.auth);
      res.set('Cache-Control','private, no-store').set('Content-Type',type).set('X-Content-Type-Options','nosniff').send(buffer);
    },
  };
}
module.exports = { registrationController };
