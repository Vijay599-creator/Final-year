'use strict';

const recoveryService = require('../services/recoveryService');
const { createHash } = require('node:crypto');
const { generateRecoveryOptions } = require('../services/webAuthnService');

const RECOVERY_ERROR = 'Unable to recover access with the supplied account and recovery key.';

const { setSessionCookies } = require('../config/sessionCookies');

function isDigest(value) {
  return typeof value === 'string' && value.length === 64 && /^[0-9a-f]+$/i.test(value);
}

function parseEnvelope(value) {
  const maxBytes = 256 * 1024 + 341;
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes * 4 / 3) ||
    !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.length < 88 || decoded.length > maxBytes || decoded[0] !== 1 ||
    decoded.toString('base64url') !== value) return null;
  return decoded;
}

async function enrollmentOptions(req, res, next) {
  try {
    if (!isDigest(req.body.commitment) || Object.hasOwn(req.body, 'operatorId')) {
      return res.status(422).json({ error: 'A valid commitment for your account is required.' });
    }
    if (!req.user.jti) return res.status(401).json({ error: 'Sign in again before enrolling recovery.' });
    const protectedDigest = req.body.protectedDigest ?? null;
    if (protectedDigest !== null && !isDigest(protectedDigest)) {
      return res.status(422).json({ error: 'Invalid protected file fingerprint.' });
    }
    return res.json(await generateRecoveryOptions(
      req.user.sub, req.user.jti, req.body.commitment, protectedDigest?.toLowerCase() ?? null
    ));
  } catch (err) {
    return next(err);
  }
}

async function enroll(req, res, next) {
  try {
    const { commitment, sessionKey, credential, protectedFile } = req.body;
    if (!isDigest(commitment) || Object.hasOwn(req.body, 'operatorId')) {
      return res.status(422).json({ error: 'A valid commitment for your account is required.' });
    }

    if (!req.user.jti || !sessionKey || !credential) {
      return res.status(401).json({ error: 'Verify your registered passkey to enroll recovery.' });
    }
    const envelope = protectedFile === undefined ? null : parseEnvelope(protectedFile);
    if (protectedFile !== undefined && !envelope) {
      return res.status(422).json({ error: 'The protected file has an invalid format or size.' });
    }
    const protectedDigest = envelope ? createHash('sha256').update(protectedFile).digest('hex') : null;
    const outcome = await recoveryService.enroll(req.user.sub, commitment, req.auditMeta,
      req.user.jti, { sessionKey, credential, protectedDigest }, envelope);
    if (outcome === 'forbidden') {
      return res.status(403).json({ error: 'This account is ineligible for recovery enrollment.' });
    }
    if (outcome === 'duplicate') {
      return res.status(409).json({ error: 'Recovery enrollment requires a new set of trustee shares.' });
    }
    if (outcome === 'protected_file_required') {
      return res.status(409).json({ error: 'Attach a file to replace an active protected file enrollment.' });
    }

    return res.status(201).json({ validForDays: recoveryService.ENROLLMENT_DAYS });
  } catch (err) {
    return next(err);
  }
}

async function recoverEmergencyAccess(req, res, next) {
  try {
    const { recoveryKey, operatorIdentifier } = req.body;
    const identifier = typeof operatorIdentifier === 'string' ? operatorIdentifier.trim() : '';
    const result = isDigest(recoveryKey) && identifier && identifier.length <= 255
      ? await recoveryService.recover(identifier, recoveryKey, req.auditMeta)
      : null;
    if (!result) {
      await recoveryService.auditRejectedRecovery(req.auditMeta);
      return res.status(401).json({ error: RECOVERY_ERROR, code: 'RECOVERY_REJECTED' });
    }

    const { user, accessToken, refreshToken, protectedFile } = result;
    setSessionCookies(res, { accessToken, refreshToken });

    return res.json({
      success: true,
      message: 'Emergency recovery succeeded. Your trustee shares have been used.',
      user: { id: user.id, role: user.role, name: user.full_name },
      ...(protectedFile && { protectedFile }),
    });
  } catch (err) {
    return next(err);
  }
}

async function recoveredFile(req, res, next) {
  try {
    if (!isDigest(req.body.commitment)) return res.status(422).json({ error: 'Invalid recovery reference.' });
    const protectedFile = await recoveryService.findRecoveredFile(req.user.sub, req.body.commitment);
    if (!protectedFile) return res.status(404).json({ error: 'No recovered file is available for this account.' });
    return res.json({ protectedFile });
  } catch (err) {
    return next(err);
  }
}

module.exports = { enrollmentOptions, enroll, recoverEmergencyAccess, recoveredFile };
