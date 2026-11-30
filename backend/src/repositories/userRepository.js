'use strict';
const { getPool } = require('../config/db');
const fields = 'user_id,email,password_hash,role,created_at,account_status,token_version';
function userRepository(db) {
  const query = (sql, values) => (db || getPool()).query(sql, values);
  return {
    async findByEmail(email) {
      return (await query(`SELECT ${fields} FROM users WHERE email=$1`, [email])).rows[0];
    },
    async findById(id) {
      return (await query(`SELECT ${fields} FROM users WHERE user_id=$1`, [id])).rows[0];
    },
    // The caller owns the transaction. D15 and future writes must lock users
    // in ascending ID order, then recheck claims before locking other resources.
    async lockById(id) {
      if (!db) throw new Error('lockById requires the caller transaction client.');
      return (await query(`SELECT ${fields} FROM users WHERE user_id=$1 FOR UPDATE`, [id])).rows[0];
    },
  };
}
module.exports = { userRepository };
