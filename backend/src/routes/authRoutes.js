'use strict';
const express = require('express');
const { ApiError } = require('../middleware/errorHandler');
const { authController } = require('../controllers/authController');
module.exports = function authRoutes(options) {
  const router = express.Router();
  router.post('/login', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (new URL(req.originalUrl, 'http://localhost').search) return next(new ApiError(400, 'INVALID_QUERY', 'Đăng nhập không nhận tham số truy vấn.'));
    if (!req.is('application/json')) return next(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Yêu cầu application/json.'));
    next();
  }, express.json({ limit: '16kb' }), authController(options));
  return router;
};
