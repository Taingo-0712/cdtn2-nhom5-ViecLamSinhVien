'use strict';
const { Router } = require('express');
const { ApiError } = require('../middleware/errorHandler');
const { jobCategoryController } = require('../controllers/jobCategoryController');
function categoryRead(req,res,next) {
  res.set('Cache-Control','no-store');
  if (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length']!=='0')) return next(new ApiError(400,'INVALID_QUERY','Danh mục không nhận GET body.'));
  next();
}
function jobCategoryRoutes(options) {
  const router = Router();
  router.get('/',categoryRead,jobCategoryController(options).list);
  return router;
}
module.exports = { jobCategoryRoutes,categoryRead };
