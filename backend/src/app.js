'use strict';
const express = require('express');
const cors = require('cors');
const path = require('node:path');
const { checkDatabase } = require('./config/db');
const { ApiError, errorHandler } = require('./middleware/errorHandler');

function createApp({ probe = checkDatabase, locationDb, authDb, jwtSecret, corsOrigin, logoStorage, cvStorage, demoAutoApproveAdminId = null, frontendDir = process.env.SERVE_FRONTEND === 'true' ? path.resolve(__dirname, '../../frontend/dist') : null } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: corsOrigin || process.env.CORS_ORIGIN || 'http://localhost:5173',exposedHeaders:['Date','X-Job-Edit-Locked'] }));
  app.get('/health', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      await probe();
      res.json({ data: { status: 'ok', database: 'connected' } });
    } catch {
      next(new ApiError(503, 'DATABASE_UNAVAILABLE', 'Chưa kết nối được cơ sở dữ liệu.'));
    }
  });
  app.use('/api/locations', require('./routes/locationRoutes')({ db: locationDb }));
  app.use('/api/auth', require('./routes/authRoutes')({ db: authDb, secret: jwtSecret }));
  app.use('/api', require('./routes/registrationRoutes').registrationRoutes({ db:authDb, secret:jwtSecret, storage:logoStorage }));
  app.use('/api', require('./routes/profileRoutes').profileRoutes({ db:authDb, secret:jwtSecret, storage:logoStorage }));
  app.use('/api/admin', require('./routes/adminRoutes').adminRoutes({ db:authDb, secret:jwtSecret }));
  app.use('/api/job-categories', require('./routes/jobCategoryRoutes').jobCategoryRoutes({ db:authDb }));
  app.use('/api/student', require('./routes/availabilityRoutes').availabilityRoutes({db:authDb,secret:jwtSecret}));
  app.use('/api', require('./routes/applicationRoutes').applicationRoutes({db:authDb,secret:jwtSecret,cvStorage}));
  app.use('/api', require('./routes/workflowRoutes').workflowRoutes({db:authDb,secret:jwtSecret}));
  app.use('/api', require('./routes/jobRoutes').employerJobRoutes({ db:authDb, secret:jwtSecret, demoAutoApproveAdminId }));
  app.use('/api/jobs', require('./routes/jobRoutes')(authDb,{db:authDb,secret:jwtSecret}));
  if (frontendDir) {
    app.use(express.static(frontendDir, { index: false, dotfiles: 'deny' }));
    app.get('/{*page}', (req, res, next) => {
      // Unknown API routes and missing assets must retain their HTTP errors.
      const pagePath = '/' + (req.params.page || []).join('/');
      if (pagePath === '/api' || pagePath.startsWith('/api/') || path.extname(pagePath) || pagePath.split('/').some(part => part.startsWith('.'))) return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(frontendDir, 'index.html'), error => { if (error) next(error); });
    });
  }
  app.use((req, res, next) => next(new ApiError(404, 'NOT_FOUND', 'Đường dẫn không tồn tại.')));
  app.use(errorHandler);
  return app;
}
module.exports = { createApp };
