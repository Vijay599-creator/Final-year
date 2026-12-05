/**
 * PM-JAY Secure Platform — QR & Card Verification Controller
 */
'use strict';

const qrService = require('../services/qrService');

// 1. Issue Dynamic QR Code (Beneficiary Authenticated)
async function issueDynamicQr(req, res, next) {
  try {
    const result = await qrService.generateBeneficiaryQr(req.user.sub);
    await req.audit('qr_token_issued', {
      userId: req.user.sub,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

// 2. Verify Scanned QR Token (Operator / Hospital Authenticated)
async function verifyScannedQr(req, res, next) {
  try {
    const { qrPayload } = req.body;
    if (!qrPayload) {
      return res.status(400).json({ error: 'QR Payload is required for verification.' });
    }

    const verification = await qrService.verifyQrToken(qrPayload, req.user.sub);

    await req.audit('qr_token_verified', {
      userId: req.user.sub,
      details: { verificationId: verification.verificationId },
    });

    return res.json(verification);
  } catch (err) {
    return next(err);
  }
}

// 3. Revoke QR Token (Beneficiary or Admin)
async function revokeDynamicQr(req, res, next) {
  try {
    const { tokenId } = req.params;
    await qrService.revokeToken(tokenId, req.user.sub);

    await req.audit('qr_token_revoked', {
      userId: req.user.sub,
    });

    return res.json({ message: 'QR Code revoked successfully.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  issueDynamicQr,
  verifyScannedQr,
  revokeDynamicQr,
};
