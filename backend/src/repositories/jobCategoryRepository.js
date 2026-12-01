'use strict';
const { getPool } = require('../config/db');
const fields = 'category_id,name,is_active';
function jobCategoryRepository(db) {
  const query = (sql,values)=>(db || getPool()).query(sql,values);
  return {
    async list({scope}) {
      return (await query(`SELECT ${fields} FROM job_categories WHERE $1::boolean OR is_active ORDER BY name,category_id`,[scope==='filter'])).rows;
    },
    async listAdmin({is_active,page,size}) {
      const {rows} = await query(`WITH filtered AS (
        SELECT ${fields} FROM job_categories WHERE $1::boolean IS NULL OR is_active=$1
      ) SELECT items.*,totals.total_elements FROM (SELECT count(*) AS total_elements FROM filtered) totals
        LEFT JOIN LATERAL (SELECT * FROM filtered ORDER BY name,category_id LIMIT $2 OFFSET $3) items ON true
        ORDER BY items.name,items.category_id`,[is_active ?? null,size,(page-1)*size]);
      const total = Number(rows[0].total_elements);
      return {data:rows.filter(row=>row.category_id!==null).map(({total_elements,...item})=>item),meta:{page,size,total_elements:total,total_pages:Math.ceil(total/size)}};
    },
    async lock(id) { return (await query(`SELECT ${fields} FROM job_categories WHERE category_id=$1 FOR UPDATE`,[id])).rows[0]; },
    async create({name}) { return (await query(`INSERT INTO job_categories(name,is_active) VALUES($1,true) RETURNING ${fields}`,[name])).rows[0]; },
    async update(id,patch) {
      return (await query(`UPDATE job_categories SET name=COALESCE($2,name),is_active=COALESCE($3,is_active) WHERE category_id=$1 RETURNING ${fields}`,[id,patch.name ?? null,patch.is_active ?? null])).rows[0];
    },
  };
}
module.exports = { jobCategoryRepository };
