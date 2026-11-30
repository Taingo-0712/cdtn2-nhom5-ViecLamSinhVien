'use strict';
const { ApiError } = require('./errorHandler');
const { verifyToken, invalidToken } = require('../config/jwt');
const { authService } = require('../services/authService');
function requireAuth({ db, secret } = {}) {
  const auth = authService({ db, secret });
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      const header = req.get('Authorization');
      if (!header) throw new ApiError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập.');
      const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header);
      if (!match) throw invalidToken();
      const claims = verifyToken(match[1], secret);
      req.auth = await auth.authenticate(claims);
      req.authClaims = claims;
      next();
    } catch (error) { next(error); }
  };
}
module.exports = { requireAuth };
