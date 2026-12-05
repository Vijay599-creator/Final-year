/**
 * PM-JAY Secure Platform — Beneficiary Protected Routes
 */
'use strict';

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const db = require('../config/db');

const router = express.Router();

router.use(requireAuth);
router.use(requireRole('beneficiary'));
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Beneficiary Profile & Coverage Info
router.get('/profile', async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      `SELECT id, role, full_name, email, phone, abha_id, state_code, status, created_at
       FROM users WHERE id = ?`,
      [req.user.sub]
    );

    if (!rows[0]) {
      return res.status(404).json({ error: 'Beneficiary not found.' });
    }

    return res.json({ profile: rows[0], coverage: null });
  } catch (err) {
    return next(err);
  }
});

// Live claims require an authorized provider integration.
router.get('/claims', (req, res) => res.json({ claims: [], availability: 'not_connected' }));

module.exports = router;
