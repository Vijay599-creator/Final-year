'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

describe('Roles Controller', () => {
  test('ROLE_DASHBOARDS includes all 8 roles', () => {
    const { ROLE_DASHBOARDS } = require('../controllers/rolesController');
    const expectedRoles = [
      'beneficiary',
      'hospital_operator',
      'csc_operator',
      'agency_operator',
      'isa_approver',
      'sha_approver',
      'admin',
      'auditor',
    ];
    for (const role of expectedRoles) {
      assert.ok(ROLE_DASHBOARDS[role], `Missing role: ${role}`);
      assert.equal(typeof ROLE_DASHBOARDS[role], 'string');
      assert.ok(ROLE_DASHBOARDS[role].length > 0);
    }
  });

  test('controller exports all expected functions', () => {
    const controller = require('../controllers/rolesController');
    assert.equal(typeof controller.getRoleDashboard, 'function');
    assert.equal(typeof controller.getAllUsers, 'function');
    assert.equal(typeof controller.getUserById, 'function');
    assert.equal(typeof controller.updateUserStatus, 'function');
  });
});

describe('Role Permissions', () => {
  // Test the permission logic by checking the controller's internal function
  // We test indirectly through the exported ROLE_DASHBOARDS and function existence
  test('all roles have distinct dashboard titles', () => {
    const { ROLE_DASHBOARDS } = require('../controllers/rolesController');
    const titles = Object.values(ROLE_DASHBOARDS);
    const uniqueTitles = new Set(titles);
    assert.equal(titles.length, uniqueTitles.size, 'All role titles should be unique');
  });
});