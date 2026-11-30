'use strict';
const { Router } = require('express');
const { locationController } = require('../controllers/locationController');
function locationRoutes(options) {
  const router = Router();
  const controller = locationController(options);
  router.get('/provinces', controller.provinces);
  router.get('/wards', controller.wards);
  return router;
}
module.exports = locationRoutes;
