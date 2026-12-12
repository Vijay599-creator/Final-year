'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

// The bridge helpers are pure: no database or network is touched here.
const { resolveSupabaseRole } = require('../middleware/auth');

test('beneficiary always resolves to beneficiary', () => {
  assert.equal(resolveSupabaseRole({ role: 'beneficiary', active_role: null, assigned_roles: ['beneficiary'] }), 'beneficiary');
  assert.equal(resolveSupabaseRole({ role: 'beneficiary', active_role: 'admin', assigned_roles: ['beneficiary', 'admin'] }), 'beneficiary');
});

test('staff resolves to the switched active role when assigned', () => {
  assert.equal(
    resolveSupabaseRole({ role: 'hospital', active_role: 'csc', assigned_roles: ['hospital', 'csc'] }),
    'csc'
  );
});

test('staff falls back to base role when active role is not assigned', () => {
  assert.equal(
    resolveSupabaseRole({ role: 'hospital', active_role: 'sha', assigned_roles: ['hospital', 'csc'] }),
    'hospital'
  );
  assert.equal(resolveSupabaseRole({ role: 'admin', active_role: null, assigned_roles: ['admin'] }), 'admin');
});

test('missing profile row resolves to null (fail closed)', () => {
  assert.equal(resolveSupabaseRole(null), null);
  assert.equal(resolveSupabaseRole(undefined), null);
});
