'use strict';
const { loginInput } = require('../validators/loginValidator');
const { authService } = require('../services/authService');
function authController(options) {
  const auth = authService(options);
  return async (req, res, next) => {
    try { res.json({ data: await auth.login(loginInput(req.body)) }); } catch (error) { next(error); }
  };
}
module.exports = { authController };
