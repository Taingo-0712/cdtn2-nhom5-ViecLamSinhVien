'use strict';
const { getPool } = require('../config/db');

function locationRepository(db = getPool()) {
  return {
    async provinces() {
      const { rows } = await db.query(`SELECT province_code,name,source_version
        FROM administrative_provinces WHERE is_active ORDER BY name,province_code`);
      return rows;
    },
    async wards(provinceCode) {
      // One statement gives parent validity and its children the same snapshot.
      const { rows } = await db.query(`SELECT p.province_code AS parent_code,
        w.ward_code,w.province_code,w.name,w.source_version
        FROM administrative_provinces p LEFT JOIN administrative_wards w
          ON w.province_code=p.province_code AND w.is_active
        WHERE p.province_code=$1 AND p.is_active ORDER BY w.name,w.ward_code`, [provinceCode]);
      if (!rows.length) return null;
      return rows.filter(row => row.ward_code !== null).map(({ parent_code, ...ward }) => ward);
    },
  };
}
module.exports = { locationRepository };
