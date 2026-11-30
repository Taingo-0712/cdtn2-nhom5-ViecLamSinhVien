'use strict';
const { ApiError } = require('./errorHandler');
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.auth) return next(new ApiError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập.'));
    if (!roles.includes(req.auth.role)) return next(new ApiError(403, 'ROLE_FORBIDDEN', 'Vai trò không được phép sử dụng chức năng này.'));
    next();
  };
}
module.exports = { requireRole };
