'use strict';
// Explicit demo exception: normal deployments keep manual moderation.
function demoModerationConfig(env = process.env) {
  const enabled = env.DEMO_AUTO_APPROVE_JOBS || 'false';
  if (!['true','false'].includes(enabled)) throw new Error('DEMO_AUTO_APPROVE_JOBS phải là true hoặc false.');
  if (enabled === 'false') return null;
  const id = env.DEMO_MODERATOR_USER_ID;
  if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
    throw new Error('Chế độ demo cần DEMO_MODERATOR_USER_ID là ID Admin hợp lệ.');
  }
  return id;
}
module.exports = {demoModerationConfig};
