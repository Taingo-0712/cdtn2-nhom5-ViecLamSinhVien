'use strict';
const jwt = require('jsonwebtoken');
const { ApiError } = require('../middleware/errorHandler');
const ROLES = ['STUDENT', 'EMPLOYER', 'ADMIN'];
const EXPIRES_IN = 3600;

function jwtConfig(secret = process.env.JWT_SECRET) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32 || secret.trim() !== secret) {
    throw new Error('JWT_SECRET phải được cấu hình riêng, tối thiểu 32 byte.');
  }
  return secret;
}
function invalidToken() { return new ApiError(401, 'INVALID_TOKEN', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'); }
function signToken(user, secret) {
  return jwt.sign({ role: user.role, token_version: user.token_version }, jwtConfig(secret), {
    algorithm: 'HS256', subject: user.user_id, expiresIn: EXPIRES_IN,
  });
}
function verifyToken(token, secret) {
  const key = jwtConfig(secret);
  let claims;
  try { claims = jwt.verify(token, key, { algorithms: ['HS256'] }); } catch { throw invalidToken(); }
  if (!claims || typeof claims !== 'object' || typeof claims.sub !== 'string' ||
      !/^[1-9]\d{0,18}$/.test(claims.sub) || BigInt(claims.sub) > 9223372036854775807n ||
      !ROLES.includes(claims.role) || !Number.isInteger(claims.token_version) || claims.token_version < 0 ||
      !Number.isInteger(claims.iat) || !Number.isInteger(claims.exp) ||
      claims.iat > Math.floor(Date.now() / 1000) || claims.exp - claims.iat !== EXPIRES_IN) throw invalidToken();
  return claims;
}
module.exports = { jwtConfig, signToken, verifyToken, invalidToken, ROLES, EXPIRES_IN };
