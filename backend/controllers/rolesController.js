'use strict';

const db = require('../config/db');

const ROLE_DASHBOARDS = Object.freeze({
  beneficiary: 'Beneficiary',
  hospital_operator: 'Hospital Operator',
  csc_operator: 'CSC Operator',
  agency_operator: 'Agency Operator',
  isa_approver: 'ISA Approver',
  sha_approver: 'SHA Approver',
  admin: 'Administrator',
  auditor: 'Auditor',
});

async function getRoleDashboard(req, res, next) {
  try {
    const { role, sub } = req.user;
    if (!Object.hasOwn(ROLE_DASHBOARDS, role)) {
      return res.status(403).json({ error: 'Workspace unavailable for this role.' });
    }
    const [recentActivity] = await db.execute(
      `SELECT id, event_type, auth_method, created_at FROM audit_log
       WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 10`,
      [sub]
    );
    return res.json({ roleTitle: ROLE_DASHBOARDS[role], recentActivity });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getRoleDashboard, ROLE_DASHBOARDS };
