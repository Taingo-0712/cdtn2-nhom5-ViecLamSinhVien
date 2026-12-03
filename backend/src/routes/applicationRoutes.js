'use strict';
const {Router,json}=require('express'),multer=require('multer');
const {ApiError}=require('../middleware/errorHandler');
const {requireAuth}=require('../middleware/requireAuth');
const {requireRole}=require('../middleware/requireRole');
const {noQuery}=require('./registrationRoutes');
const {MAX_CV_BYTES}=require('../services/cvStorageService');
const {applicationController}=require('../controllers/applicationController');
const {jobId}=require('../validators/jobQueryValidator');
function applicationBody(req,res,next) {
  if(!req.is('multipart/form-data'))return next(new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Ứng tuyển dùng multipart/form-data.'));
  const upload=multer({storage:multer.memoryStorage(),defParamCharset:'utf8',limits:{files:1,fields:2,parts:3,fileSize:MAX_CV_BYTES,fieldSize:2048,fieldNameSize:40},
    // Multer normally discards file parts with an empty filename. Such a part
    // is an invalid submission, never the same as omitting the optional CV.
    streamHandler(request,busboy) {busboy.on('file',(name,stream,info)=>{if(!info.filename)request.emptyCvPart=true;});request.pipe(busboy);},
  }).single('cv');
  upload(req,res,error=>{
    if(error)return next(error.code==='LIMIT_FILE_SIZE'?new ApiError(413,'CV_TOO_LARGE','CV tối đa 5 MiB.'):new ApiError(400,'INVALID_MULTIPART','Multipart không hợp lệ; chỉ nhận cv và selected_slot_ids.'));
    if(req.emptyCvPart || req.body.cv==='')return next(new ApiError(400,'CV_EMPTY','Bỏ phần cv khi không nộp CV; không gửi file rỗng.'));
    next();
  });
}
function applicationRoutes(options) {
  const router=Router(),controller=applicationController(options);
  const authenticate=requireAuth(options);
  const listQuery=(req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    if(req.headers['transfer-encoding'] || req.headers['content-length'] && req.headers['content-length']!=='0')throw new ApiError(400,'INVALID_QUERY','GET không nhận body.');
    next();
  };
  router.get('/student/applications',authenticate,requireRole('STUDENT'),listQuery,controller.listStudent);
  router.patch('/applications/:applicationId/status',authenticate,requireRole('EMPLOYER'),noQuery,(req,res,next)=>{
    if(!req.is('application/json'))throw new ApiError(415,'UNSUPPORTED_MEDIA_TYPE','Yêu cầu dùng JSON.');
    next();
  },json({limit:'4kb'}),controller.decide);
  router.get('/jobs/:jobId/applications',authenticate,requireRole('EMPLOYER'),listQuery,controller.list);
  router.get('/applications/:applicationId',authenticate,noQuery,controller.detail);
  router.get('/applications/:applicationId/cv',authenticate,noQuery,controller.cv);
  router.post('/jobs/:jobId/applications',requireAuth(options),requireRole('STUDENT'),noQuery,(req,res,next)=>{jobId(req.params.jobId);next();},applicationBody,controller.apply);
  return router;
}
module.exports={applicationRoutes};
