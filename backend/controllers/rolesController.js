'use strict';

const db = require('../config/db');

const ROLE_DASHBOARDS = {
  csc_operator: 'CSC Operator',
  agency_operator: 'Agency Operator',
  isa_approver: 'ISA Approver',
  sha_approver: 'SHA Approver',
  hospital_operator: 'Hospital Operator',
  admin: 'Administrator',
  auditor: 'Auditor',
  beneficiary: 'Beneficiary',
};

async function getRoleDashboard(req, res, next) {
  try {
    const role = req.user.role;
    const userId = req.user.sub;

    const [profile] = await db.execute(
      `SELECT id, role, full_name, email, phone, abha_id, state_code, status, created_at
       FROM users WHERE id = ?`,
      [userId]
    );

    if (!profile[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const dashboard = {
      user: profile[0],
      roleTitle: ROLE_DASHBOARDS[role] || role,
      permissions: getRolePermissions(role),
      stats: await getRoleStats(role, userId),
      recentActivity: await getRecentActivity(role, userId),
    };

    return res.json(dashboard);
  } catch (err) {
    return next(err);
  }
}

function getRolePermissions(role) {
  const permissions = {
    beneficiary: [
      'view_own_profile',
      'issue_qr_code',
      'revoke_own_qr',
      'manage_own_passkeys',
      'view_own_claims',
    ],
    hospital_operator: [
      'verify_beneficiary_qr',
      'search_verified_beneficiaries',
      'manage_own_passkeys',
      'enroll_recovery',
      'view_audit_events',
    ],
    csc_operator: [
      'verify_beneficiary_qr',
      'search_verified_beneficiaries',
      'assist_beneficiary_registration',
      'manage_own_passkeys',
      'view_audit_events',
    ],
    agency_operator: [
      'verify_beneficiary_qr',
      'search_verified_beneficiaries',
      'manage_agency_operations',
      'manage_own_passkeys',
      'view_audit_events',
    ],
    isa_approver: [
      'review_isa_cases',
      'approve_or_reject_isa',
      'view_audit_events',
      'manage_own_passkeys',
    ],
    sha_approver: [
      'review_sha_cases',
      'approve_or_reject_sha',
      'view_audit_events',
      'manage_own_passkeys',
    ],
    admin: [
      'verify_beneficiary_qr',
      'manage_all_users',
      'revoke_any_qr',
      'anchor_audit_events',
      'manage_own_passkeys',
      'enroll_recovery',
      'view_all_audit_events',
    ],
    auditor: [
      'verify_audit_chain',
      'view_all_audit_events',
      'manage_own_passkeys',
    ],
  };
  return permissions[role] || [];
}

async function getRoleStats(role, userId) {
  const baseStats = {
    totalVerifications: 0,
    pendingReviews: 0,
    completedReviews: 0,
  };

  try {
    switch (role) {
      case 'hospital_operator':
      case 'csc_operator':
      case 'agency_operator': {
        const [verifications] = await db.execute(
          `SELECT COUNT(*) AS total FROM qr_verifications WHERE operator_id = ? AND verified_at >= CURRENT_DATE`,
          [userId]
        );
        return {
          ...baseStats,
          qrVerificationsToday: Number(verifications[0].total),
        };
      }
      case 'isa_approver': {
        return {
          ...baseStats,
          pendingIsaReviews: 0,
          completedIsaReviews: 0,
        };
      }
      case 'sha_approver': {
        return {
          ...baseStats,
          pendingShaReviews: 0,
          completedShaReviews: 0,
        };
      }
      case 'admin': {
        const [users] = await db.execute('SELECT COUNT(*) AS total FROM users');
        const [verifications] = await db.execute(
          'SELECT COUNT(*) AS total FROM qr_verifications WHERE verified_at >= CURRENT_DATE'
        );
        return {
          ...baseStats,
          totalUsers: Number(users[0].total),
          qrVerificationsToday: Number(verifications[0].total),
        };
      }
      case 'auditor': {
        return {
          ...baseStats,
          auditEventsVerified: 0,
        };
      }
      default:
        return baseStats;
    }
  } catch (err) {
    return baseStats;
  }
}

async function getRecentActivity(role, userId) {
  try {
    const ownEvents = role === 'hospital_operator' || role === 'csc_operator' || role === 'agency_operator';
    const [events] = await db.execute(
      `SELECT id, event_type, auth_method, created_at FROM audit_log
       ${ownEvents ? 'WHERE user_id = ?' : ''}
       ORDER BY created_at DESC, id DESC LIMIT 10`,
      ownEvents ? [userId] : []
    );
    return events;
  } catch (err) {
    return [];
  }
}

async function getAllUsers(req, res, next) {
  try {
    if (!['admin', 'auditor'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden.', code: 'FORBIDDEN' });
    }

    const [users] = await db.execute(
      `SELECT id, role, full_name, email, phone, abha_id, state_code, status, created_at
       FROM users ORDER BY created_at DESC LIMIT 50`
    );
    return res.json({ users });
  } catch (err) {
    return next(err);
  }
}

async function getUserById(req, res, next) {
  try {
    if (!['admin', 'auditor'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden.', code: 'FORBIDDEN' });
    }

    const { id } = req.params;
    const [users] = await db.execute(
      `SELECT id, role, full_name, email, phone, abha_id, state_code, status, created_at
       FROM users WHERE id = ?`,
      [id]
    );

    if (!users[0]) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({ user: users[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateUserStatus(req, res, next) {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden.', code: 'FORBIDDEN' });
    }

    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.', code: 'INVALID_STATUS' });
    }

    await db.execute('UPDATE users SET status = ? WHERE id = ?', [status, id]);

    await req.audit('user_status_updated', {
      userId: req.user.sub,
      details: { targetUserId: id, newStatus: status },
    });

    return res.json({ message: 'User status updated.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getRoleDashboard,
  getAllUsers,
  getUserById,
  updateUserStatus,
  ROLE_DASHBOARDS,
};