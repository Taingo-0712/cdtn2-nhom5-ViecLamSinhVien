'use strict';
const bcrypt = require('bcryptjs');
const { createHash } = require('node:crypto');
const { ApiError } = require('../middleware/errorHandler');
const { signToken, invalidToken, EXPIRES_IN, ROLES } = require('../config/jwt');
const { userRepository } = require('../repositories/userRepository');
// A missing email still performs a bcrypt comparison; this is never a credential.
const dummyHash = bcrypt.hashSync('dummy-auth-comparison-only', 10);
// Versioned prehash preserves all 128 characters instead of bcrypt's first
// 72 bytes. Existing bcrypt credentials still use the original comparison.
const HASH_PREFIX = '$sha256-bcrypt$';
const passwordDigest = password => createHash('sha256').update(password,'utf8').digest('base64');
async function hashPassword(password) { return HASH_PREFIX + await bcrypt.hash(passwordDigest(password),12); }
function verifyPassword(password, hash) {
  return hash.startsWith(HASH_PREFIX) ? bcrypt.compare(passwordDigest(password),hash.slice(HASH_PREFIX.length)) : bcrypt.compare(password,hash);
}
function assertCurrentUser(user, claims) {
  if (!user) throw invalidToken();
  if (user.account_status === 'LOCKED') throw new ApiError(403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.');
  if (user.account_status !== 'ACTIVE' || user.role !== claims.role || user.token_version !== claims.token_version) throw invalidToken();
  return { user_id: user.user_id, role: user.role, token_version: user.token_version };
}
function userDto(user) {
  return { user_id: user.user_id, email: user.email, role: user.role, created_at: user.created_at, account_status: user.account_status };
}
function authService({ db, secret } = {}) {
  const users = userRepository(db);
  return {
    async login({ email, password }) {
      const user = await users.findByEmail(email);
      const matches = await verifyPassword(password, user?.password_hash || dummyHash);
      if (!user || !matches) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
      // Read again after bcrypt: a lock/version/credential change during compare
      // must not mint a session based on the earlier account snapshot.
      const current = await users.findById(user.user_id);
      if (!current || current.password_hash !== user.password_hash || current.email !== email) throw invalidToken();
      assertCurrentUser(current, { role: current.role, token_version: current.token_version });
      if (!ROLES.includes(current.role) || !Number.isInteger(current.token_version) || current.token_version < 0) throw invalidToken();
      return { access_token: signToken(current, secret), token_type: 'Bearer', expires_in: EXPIRES_IN, user: userDto(current) };
    },
    async authenticate(claims) { return assertCurrentUser(await users.findById(claims.sub), claims); },
  };
}
async function recheckAuthAfterLock(client, claims) {
  return assertCurrentUser(await userRepository(client).lockById(claims.sub), claims);
}
module.exports = { authService, assertCurrentUser, recheckAuthAfterLock, hashPassword };
