'use strict';
const { jobCategoryRepository } = require('../repositories/jobCategoryRepository');
const { adminService } = require('../services/adminService');
const { categoryId,categoryQuery,categoryInput } = require('../validators/jobCategoryValidator');
function jobCategoryController(options={}) {
  const service = adminService(options);
  const params = req=>new URL(req.originalUrl,'http://localhost').searchParams;
  return {
    async list(req,res) { res.json({data:await jobCategoryRepository(options.db).list(categoryQuery(params(req)))}); },
    async listAdmin(req,res) { res.json(await service.listCategories(categoryQuery(params(req),true))); },
    async create(req,res) { res.status(201).json({data:await service.saveCategory(req.authClaims,null,categoryInput(req.body))}); },
    async update(req,res) { res.json({data:await service.saveCategory(req.authClaims,categoryId(req.params.category_id),categoryInput(req.body,true))}); },
  };
}
module.exports = { jobCategoryController };
