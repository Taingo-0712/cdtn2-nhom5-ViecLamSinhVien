'use strict';
const express = require('express');
const multer = require('multer');
const { ApiError } = require('../middleware/errorHandler');
const { MAX_LOGO_BYTES } = require('../services/logoStorageService');
const { registrationController } = require('../controllers/registrationController');
const { requireAuth } = require('../middleware/requireAuth');
const { validId } = require('../validators/registerValidator');
function noQuery(req,res,next) {
  res.set('Cache-Control','private, no-store');
  if (new URL(req.originalUrl,'http://localhost').search || (req.method === 'GET' && (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length'] !== '0')))) return next(new ApiError(400,'INVALID_QUERY','Yêu cầu không nhận query hoặc GET body.'));
  next();
}
function registrationBody(req,res,next) {
  if (req.is('application/json')) return express.json({limit:'40kb'})(req,res,next);
  if (!req.is('multipart/form-data')) return next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Dùng JSON hoặc multipart với logo.'));
  multer({storage:multer.memoryStorage(),limits:{fileSize:MAX_LOGO_BYTES,files:1,fields:1,parts:3,fieldSize:40*1024}}).single('logo')(req,res,error => {
    if (!error) return next();
    next(error.code === 'LIMIT_FILE_SIZE' ? new ApiError(413,'LOGO_TOO_LARGE','Logo tối đa 2 MiB.') : new ApiError(400,'INVALID_MULTIPART','Multipart không hợp lệ; chỉ nhận profile và logo.'));
  });
}
function registrationRoutes(options) {
  const router = express.Router(), controller = registrationController(options);
  const authenticate = requireAuth(options);
  router.post('/auth/register',noQuery,registrationBody,controller.register);
  router.get('/business-industries',noQuery,controller.industries);
  router.get('/employers/:user_id/logo',noQuery,(req,res,next) => {
    if (!validId(req.params.user_id)) return next(new ApiError(400,'INVALID_ID','ID nhà tuyển dụng không hợp lệ.'));
    if (req.get('Authorization') !== undefined) return authenticate(req,res,next);
    next();
  },controller.logo);
  return router;
}
module.exports = { registrationRoutes, noQuery, registrationBody };
