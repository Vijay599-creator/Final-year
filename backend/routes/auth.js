/**
 * PM-JAY Secure Platform — Auth Routes
 */
'use strict';

const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { authLoginLimiter, otpRequestLimiter } = require('../middleware/rateLimiter');
const { requireAuth } = require('../middleware/auth');
const normalizeIndianMobile = require('../services/indianMobile');

const router = express.Router();
const mobile = () => body('phone').customSanitizer(normalizeIndianMobile)
  .notEmpty().withMessage('Enter a valid 10-digit Indian mobile number.');

// ----------------------------------------------------------------
// User registration (open endpoint — no auth required)
// ----------------------------------------------------------------
router.post(
  '/register',
  authLoginLimiter,
  [
    body('fullName')
      .trim()
      .notEmpty().withMessage('Full name is required.')
      .isLength({ min: 2, max: 255 }).withMessage('Full name must be 2–255 characters.'),
    body('role')
      .optional()
      .isIn(['BENEFICIARY', 'beneficiary'])
      .withMessage('Public registration is available for beneficiary accounts.'),
    body('phone').optional({ checkFalsy: true }).matches(/^[6-9]\d{9}$/)
      .withMessage('Enter a valid 10-digit Indian mobile number.'),
    body('email')
      .optional({ checkFalsy: true })
      .isEmail().withMessage('Enter a valid email address.'),
    body('password')
      .optional({ checkFalsy: true })
      .isStrongPassword({ minLength: 8, minUppercase: 1, minNumbers: 1, minSymbols: 1 })
      .withMessage('Password must be ≥ 8 chars with uppercase, number, and special character.'),
    body('abhaId').optional({ checkFalsy: true }).trim(),
    body('stateCode').optional({ checkFalsy: true }).trim(),
  ],
  authController.register
);

// Operator login with username/email and password
router.post(
  '/login',
  authLoginLimiter,
  [
    body('identifier').trim().notEmpty().withMessage('Identifier is required'),
    body('password').isString().isLength({ min: 1, max: 1024 }).withMessage('Password is required'),
  ],
  authController.operatorLogin
);

// Beneficiary password login
router.post(
  '/beneficiary/password',
  authLoginLimiter,
  [mobile(), body('password').isString().isLength({ min: 1, max: 1024 })],
  authController.beneficiaryPasswordLogin
);

// Beneficiary OTP request
router.post(
  '/otp/request',
  otpRequestLimiter,
  [
    mobile(),
  ],
  authController.requestOtp
);

// Beneficiary OTP verify
router.post(
  '/otp/verify',
  authLoginLimiter,
  [
    mobile(),
    body('otp')
      .trim()
      .isString()
      .matches(/^\d{6}$/)
      .withMessage('OTP must be a 6-digit number'),
  ],
  authController.verifyOtp
);

// Refresh access token using HttpOnly cookie
router.post('/refresh', authController.refreshToken);

// Get current session info (session persistence check)
router.get('/session', requireAuth, authController.getSession);

// Logout / revoke session
router.post('/logout', requireAuth, authController.logout);

module.exports = router;
