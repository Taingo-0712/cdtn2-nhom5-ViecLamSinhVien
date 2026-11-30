'use strict';
const express = require('express');
const cors = require('cors');
const { checkDatabase } = require('./config/db');
const { ApiError, errorHandler } = require('./middleware/errorHandler');

function createApp({ probe = checkDatabase, locationDb } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173' }));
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
  // D01 foundation: jobRoutes is intentionally NOT mounted here. Only the
  // isolated test app mounts it. Open public reads after D02/D07A/D15B/D07
  // integrate auth, schema, visibility and complete query semantics.
  app.use((req, res, next) => next(new ApiError(404, 'NOT_FOUND', 'Đường dẫn không tồn tại.')));
  app.use(errorHandler);
  return app;
}
module.exports = { createApp };
