'use strict';

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const db = require('../config/db');

const router = express.Router();
const qrRoles = ['hospital_operator', 'csc_operator', 'agency_operator', 'admin'];

router.use(requireAuth);
router.use(requireRole(...qrRoles, 'auditor'));
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});


router.get('/dashboard', async (req, res, next) => {
  try {
    const staffId = req.user.sub;
    const [verifications] = await db.execute(
      'SELECT COUNT(*) AS total FROM qr_verifications WHERE operator_id = ? AND verified_at >= CURRENT_DATE',
      [staffId]
    );
    const ownEvents = ['hospital_operator', 'csc_operator', 'agency_operator'].includes(req.user.role);
    const [recentAuditEvents] = await db.execute(
      `SELECT id, event_type, auth_method, created_at FROM audit_log
       ${ownEvents ? 'WHERE user_id = ?' : ''}
       ORDER BY created_at DESC, id DESC LIMIT 10`,
      ownEvents ? [staffId] : []
    );
    return res.json({ stats: { qrVerificationsToday: Number(verifications[0].total), recentAuditEvents } });
  } catch (err) {
    return next(err);
  }
});

router.get('/search-beneficiary', requireRole(...qrRoles), async (req, res, next) => {
  try {
    const query = typeof req.query.query === 'string' ? req.query.query.trim() : '';
    if (query.length < 2 || query.length > 100) {
      return res.status(400).json({ error: 'Enter 2–100 characters of the beneficiary name.' });
    }

    const pattern = `%${query.replace(/[!%_]/g, '!$&')}%`;
    const [results] = await db.execute(
      `SELECT u.id, u.full_name, u.state_code, u.status FROM users u
       WHERE u.role = 'beneficiary' AND u.status = 'active' AND LOWER(u.full_name) LIKE LOWER(?) ESCAPE '!'
         AND EXISTS (
           SELECT 1 FROM qr_verifications qv
           JOIN qr_tokens qt ON qt.id = qv.qr_token_id
           WHERE qv.operator_id = ? AND qv.verified_at >= CURRENT_DATE AND qt.user_id = u.id
         )
       ORDER BY u.full_name, u.id LIMIT 10`,
      [pattern, req.user.sub]
    );
    return res.json({ results });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
