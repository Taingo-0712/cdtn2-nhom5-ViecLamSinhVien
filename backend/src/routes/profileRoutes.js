'use strict';
const express = require('express');
const { ApiError } = require('../middleware/errorHandler');
const { requireAuth } = require('../middleware/requireAuth');
const { requireRole } = require('../middleware/requireRole');
const { noQuery, registrationBody } = require('./registrationRoutes');
const { profileController } = require('../controllers/profileController');
function profileRoutes(options) {
  const router = express.Router(), controller = profileController(options);
  for (const role of ['STUDENT','EMPLOYER']) {
    const path = `/${role.toLowerCase()}/profile`;
    const guards = [requireAuth(options),requireRole(role),noQuery];
    router.get(path,...guards,controller.get);
    router.patch(path,...guards,(req,res,next)=> {
      if (role === 'STUDENT' && !req.is('application/json')) return next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Hồ sơ sinh viên dùng JSON.'));
      next();
    },registrationBody,controller.update);
  }
  return router;
}
module.exports = { profileRoutes };
