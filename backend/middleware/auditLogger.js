/**
 * PM-JAY Secure Platform — Security Audit Logger
 *
 * Writes structured audit events to:
 *   1. The audit_log database table
 *   2. Winston console/file logger
 *
 * IMPORTANT:
 *   - Never log OTPs, passwords, private keys, or credential private data
 *   - Never log full authenticatorData or clientDataJSON
 *   - IP address and user-agent are logged for forensic purposes
 */
'use strict';

const { createLogger, format, transports } = require('winston');
const inTransaction = require('../config/inTransaction');
const ledger = require('../services/blockchainAuditService');

const logger = createLogger({
  level: 'info',
  format: format.combine(
    format.timestamp(),
    format.json()
  ),
  transports: [
    new transports.Console(),
  ],
});

/**
 * Known audit event types
 */
const EVENTS = {
  LOGIN_SUCCESS:         'login_success',
  LOGIN_FAILURE:         'login_failure',
  LOGOUT:                'logout',
  OTP_REQUESTED:         'otp_requested',
  OTP_VERIFIED:          'otp_verified',
  OTP_FAILED:            'otp_failed',
  PASSKEY_REGISTERED:    'passkey_registered',
  PASSKEY_AUTH_SUCCESS:  'passkey_auth_success',
  PASSKEY_AUTH_FAILURE:  'passkey_auth_failure',
  PASSKEY_REVOKED:       'passkey_revoked',
  ACCOUNT_LOCKED:        'account_locked',
  TOKEN_REFRESHED:       'token_refreshed',
  UNAUTHORIZED_ACCESS:   'unauthorized_access',
};

/**
 * Write an audit event to DB and logger.
 *
 * @param {object} options
 * @param {string|null} options.userId
 * @param {string}      options.eventType  - One of EVENTS values
 * @param {string|null} options.authMethod - 'password'|'otp'|'passkey'
 * @param {string|null} options.ipAddress
 * @param {string|null} options.userAgent
 * @param {object|null} options.details    - Non-sensitive context only
 */
async function writeAuditEvent(event) {
  const { userId, eventType, authMethod, ipAddress, details } = event;
  logger.info('AUDIT', {
    eventType,
    userId:     userId || null,
    authMethod: authMethod || null,
    ipAddress:  ipAddress || null,
    details:    details || null,
  });

  try {
    await inTransaction((connection) => ledger.appendAuditEvent(connection, event));
  } catch (dbErr) {
    logger.error('Audit DB write failed', { code: dbErr.code, eventType });
  }
}

/**
 * Express middleware: extract IP and user-agent and attach audit helper to req.
 */
function auditMiddleware(req, res, next) {
  req.auditMeta = {
    ipAddress: req.ip || req.connection?.remoteAddress || null,
    userAgent: req.headers['user-agent'] || null,
  };
  req.audit = (eventType, options = {}) =>
    writeAuditEvent({
      eventType,
      ipAddress: req.auditMeta.ipAddress,
      userAgent: req.auditMeta.userAgent,
      ...options,
    });
  return next();
}

module.exports = { auditMiddleware, writeAuditEvent, EVENTS, logger };
