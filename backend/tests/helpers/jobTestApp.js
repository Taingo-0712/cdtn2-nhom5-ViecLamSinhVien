'use strict';
const express=require('express');
const cors=require('cors');
const {ApiError,errorHandler}=require('../../src/middleware/errorHandler');
const jobRoutes=require('../../src/routes/jobRoutes');
const locationRoutes=require('../../src/routes/locationRoutes');
function jobTestApp(db) {
  const app=express();app.disable('x-powered-by');
  app.use(cors({origin:'http://localhost:5181',exposedHeaders:['Date']}));
  app.get('/health',(req,res)=>res.json({data:{status:'ok',environment:'D01_ISOLATED_FIXTURE'}}));
  app.use('/api/jobs',jobRoutes(db));app.use('/api/locations',locationRoutes({db}));
  app.use((req,res,next)=>next(new ApiError(404,'NOT_FOUND','Đường dẫn không tồn tại.')));
  app.use(errorHandler);return app;
}
module.exports={jobTestApp};
