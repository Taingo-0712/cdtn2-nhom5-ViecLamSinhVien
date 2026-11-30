'use strict';
const { locationService, validateLocationQuery } = require('../services/locationService');
const { locationRepository } = require('../repositories/locationRepository');

function locationController({ db } = {}) {
  return {
    async provinces(req, res) {
      validateLocationQuery(req, false);
      res.json({ data: await locationService(locationRepository(db)).provinces() });
    },
    async wards(req, res) {
      const code = validateLocationQuery(req, true);
      res.json({ data: await locationService(locationRepository(db)).wards(code) });
    },
  };
}
module.exports = { locationController };
