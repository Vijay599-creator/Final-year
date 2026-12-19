'use strict';

const { timingSafeEqual } = require('node:crypto');
const db = require('../config/db');
const inTransaction = require('../config/inTransaction');
const ledger = require('./blockchainAuditService');

function mountBisAuditIntegrity(app, secret) {
  const expected = Buffer.from(secret);
  app.post('/api/audit/workflow-events', async (req, res, next) => {
    const received = Buffer.from(req.get('X-Bis-Gateway-Secret') || '');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      return res.sendStatus(403);
    }

    const { id, requestReference, eventType, historicalOccurredAt } = req.body || {};
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuid.test(id || '') || !uuid.test(requestReference || '') ||
      typeof eventType !== 'string' || !/^[A-Z0-9_]{1,80}$/i.test(eventType)) {
      return res.status(400).json({ error: 'Invalid workflow audit event.' });
    }

    const historical = eventType.startsWith('bis_history_');
    if ((historical && (typeof historicalOccurredAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(historicalOccurredAt) ||
        !Number.isFinite(Date.parse(historicalOccurredAt)))) ||
        (!historical && historicalOccurredAt !== undefined)) {
      return res.status(400).json({ error: 'Invalid historical audit timestamp.' });
    }

    try {
      const details = { workflowReference: requestReference };
      if (historical) details.historicalOccurredAt = historicalOccurredAt;
      await inTransaction(async connection => {
        const [[existing]] = await connection.execute(
          'SELECT event_type, details FROM audit_log WHERE id = ? FOR UPDATE', [id]
        );
        if (existing) {
          const storedDetails = typeof existing.details === 'string' ? JSON.parse(existing.details) : existing.details;
          if (existing.event_type !== eventType || storedDetails?.workflowReference !== requestReference ||
              storedDetails?.historicalOccurredAt !== historicalOccurredAt) {
            const error = new Error('Audit event ID conflicts with a different event.');
            error.statusCode = 409;
            throw error;
          }
          return;
        }
        await ledger.appendAuditEvent(connection, { id, eventType, details });
      });
      return res.status(202).set('Cache-Control', 'no-store').json({ accepted: true, id });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/audit/workflow-integrity', async (req, res, next) => {
    const received = Buffer.from(req.get('X-Bis-Gateway-Secret') || '');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      return res.sendStatus(403);
    }
    try {
      const { isValid, status } = await ledger.verifyAuditChain();
      return res.set('Cache-Control', 'no-store').json({ isValid, status });
    } catch (error) {
      return next(error);
    }
  });
}

module.exports = { mountBisAuditIntegrity };
