'use strict';

const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getRoleDashboard } = require('../controllers/rolesController');

const router = express.Router();
router.get('/dashboard', requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  return getRoleDashboard(req, res, next);
});

module.exports = router;
