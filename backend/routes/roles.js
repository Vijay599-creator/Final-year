/**
 * PM-JAY Secure Platform — Role-Based Routes
 *
 * Handles role-specific dashboards and administrative operations
 * for all 8 roles: Beneficiary, Hospital Operator, CSC Operator,
 * Agency Operator, ISA Approver, SHA Approver, Administrator, Auditor.
 */
'use strict';

const express = require('express');
const rolesController = require('../controllers/rolesController');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Get role-specific dashboard (any authenticated user)
router.get(
  '/dashboard',
  rolesController.getRoleDashboard
);

// Admin-only: list all users
router.get(
  '/users',
  requireRole('admin', 'auditor'),
  rolesController.getAllUsers
);

// Admin-only: get user by ID
router.get(
  '/users/:id',
  requireRole('admin', 'auditor'),
  rolesController.getUserById
);

// Admin-only: update user status
router.patch(
  '/users/:id/status',
  requireRole('admin'),
  rolesController.updateUserStatus
);

module.exports = router;