'use strict';
const { getPool } = require('../config/db');
const statusFields = 'user_id,role,account_status,locked_at,locked_by,lock_reason,unlocked_at,unlocked_by';
function adminRepository(db) {
  const query = (sql,values) => (db || getPool()).query(sql,values);
  return {
    async listUsers({role,account_status,page,size}) {
      // Count and page share one PostgreSQL snapshot, including an empty page.
      const {rows} = await query(`WITH filtered AS (
        SELECT u.user_id,CASE WHEN u.role='STUDENT' THEN s.full_name ELSE e.display_name END AS display_name,
          u.email,u.role,u.created_at,u.account_status
        FROM users u
        LEFT JOIN student_profiles s ON s.user_id=u.user_id AND u.role='STUDENT'
        LEFT JOIN employer_profiles e ON e.user_id=u.user_id AND u.role='EMPLOYER'
        WHERE u.role IN ('STUDENT','EMPLOYER') AND ($1::text IS NULL OR u.role=$1)
          AND ($2::text IS NULL OR u.account_status=$2)
      ) SELECT items.*,totals.total_elements FROM (SELECT count(*) AS total_elements FROM filtered) totals
        LEFT JOIN LATERAL (SELECT * FROM filtered ORDER BY created_at DESC,user_id DESC LIMIT $3 OFFSET $4) items ON true
        ORDER BY items.created_at DESC,items.user_id DESC`,[role ?? null,account_status ?? null,size,(page-1)*size]);
      const total = Number(rows[0].total_elements);
      return {data:rows.filter(row=>row.user_id !== null).map(({total_elements,...item})=>item),meta:{page,size,total_elements:total,total_pages:Math.ceil(total/size)}};
    },
    async setUserStatus(id,actorId,{account_status,lock_reason}) {
      const sql = account_status === 'LOCKED'
        ? `UPDATE users SET account_status='LOCKED',locked_at=clock_timestamp(),locked_by=$2,lock_reason=$3,token_version=token_version+1 WHERE user_id=$1 RETURNING ${statusFields}`
        : `UPDATE users SET account_status='ACTIVE',unlocked_at=clock_timestamp(),unlocked_by=$2 WHERE user_id=$1 RETURNING ${statusFields}`;
      return (await query(sql,account_status === 'LOCKED' ? [id,actorId,lock_reason] : [id,actorId])).rows[0];
    },
  };
}
module.exports = { adminRepository };
