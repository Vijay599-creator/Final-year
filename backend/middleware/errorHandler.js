/**
 * PM-JAY Secure Platform — Centralized Error Handler
 *
 * Security principle: never leak internal error details to clients.
 * Technical details go to the server log; clients receive generic messages.
 */
'use strict';

const { logger } = require('./auditLogger');

/**
 * Express error-handling middleware (4-argument signature required by Express).
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' });
  }

  const statusCode = err.statusCode || err.status || 500;
  const isClientError = statusCode >= 400 && statusCode < 500;

  // Always log the real error server-side
  if (statusCode >= 500) {
    logger.error('Unhandled server error', {
      message:    err.message,
      stack:      err.stack,
      path:       req.path,
      method:     req.method,
      ip:         req.ip,
    });
  } else if (!isClientError) {
    logger.warn('Request error', {
      message: err.message,
      path:    req.path,
      status:  statusCode,
    });
  }

  // Express-validator errors have this shape
  if (err.type === 'validation' && Array.isArray(err.errors)) {
    return res.status(422).json({
      error:  'Invalid request data.',
      code:   'VALIDATION_ERROR',
      fields: err.errors.map((e) => ({ field: e.path, message: e.msg })),
    });
  }

  // Client errors: surface the message (it's deliberately set by our code)
  if (isClientError && err.expose !== false) {
    return res.status(statusCode).json({
      error: err.message || 'Bad request.',
      code:  err.code    || 'CLIENT_ERROR',
    });
  }

  // 5xx — generic message; never reveal internals
  if (statusCode === 503) {
    return res.status(503).json({ error: 'This service is temporarily unavailable.', code: 'SERVICE_UNAVAILABLE' });
  }
  return res.status(500).json({
    error: 'An unexpected error occurred. Please try again later.',
    code:  'SERVER_ERROR',
  });
}

/**
 * Helper: create a client-safe HTTP error.
 */
function createError(statusCode, message, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code       = code || 'ERROR';
  err.expose     = true;
  return err;
}

module.exports = { errorHandler, createError };
