'use strict';
const { ApiError } = require('../middleware/errorHandler');
const { locationRepository } = require('../repositories/locationRepository');

function invalidQuery() {
  return new ApiError(400, 'INVALID_QUERY', 'Tham số địa bàn không hợp lệ.');
}

function validateLocationQuery(req, needsProvince) {
  const query = new URL(req.originalUrl, 'http://localhost').searchParams;
  const keys = [...query.keys()];
  if (req.headers['transfer-encoding'] || Number(req.headers['content-length'] || 0) > 0 ||
      keys.some(key => key !== (needsProvince ? 'province_code' : '')) ||
      (!needsProvince && keys.length) || (needsProvince && keys.length !== 1)) throw invalidQuery();
  if (!needsProvince) return undefined;
  const code = query.get('province_code').trim();
  if (!code || code.length > 16 || /[\u0000-\u001f\u007f]/u.test(code)) throw invalidQuery();
  return code;
}

function locationService(repository = locationRepository()) {
  return {
    provinces: () => repository.provinces(),
    async wards(code) {
      const wards = await repository.wards(code);
      if (wards === null) throw invalidQuery();
      return wards;
    },
  };
}
module.exports = { locationService, validateLocationQuery };
