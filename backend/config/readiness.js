'use strict';

const db = require('./db');
const { validateSigningConfiguration } = require('./signingKeys');

// Resolve the tables and columns used by the application's core routes without reading records.
const SCHEMA_PROBE = `
  SELECT u.id, rt.token_hash, otp.failed_attempts, wc.id, wac.id, qt.token_hash, qv.verified_at,
         re.commitment, rf.envelope, ere.id, al.id, ab.digest_version, ah.last_block_hash,
         fbt.template_hash, aer.aadhaar_hash, ia.config_hash
  FROM users u
  CROSS JOIN refresh_tokens rt
  CROSS JOIN otp_challenges otp
  CROSS JOIN webauthn_credentials wc
  CROSS JOIN webauthn_challenges wac
  CROSS JOIN qr_tokens qt
  CROSS JOIN qr_verifications qv
  CROSS JOIN recovery_enrollments re
  CROSS JOIN recovery_files rf
  CROSS JOIN emergency_recovery_events ere
  CROSS JOIN audit_log al
  CROSS JOIN audit_blocks ab
  CROSS JOIN audit_chain_head ah
  CROSS JOIN face_biometric_templates fbt
  CROSS JOIN aadhaar_ekyc_records aer
  CROSS JOIN integration_adapters ia
  LIMIT 0
`;
const PROBE_TIMEOUT_MS = 2000;
let pendingProbe;

function probeDatabase() {
  // Share any in-flight query so repeated health checks cannot fill the pool's wait queue.
  if (!pendingProbe) {
    pendingProbe = db.query({ sql: SCHEMA_PROBE, timeout: PROBE_TIMEOUT_MS })
      .then(async () => {
        const [[head]] = await db.query({
          sql: 'SELECT id FROM audit_chain_head WHERE id = 1', timeout: PROBE_TIMEOUT_MS,
        });
        return Boolean(head);
      })
      .catch(() => false)
      .finally(() => { pendingProbe = undefined; });
  }
  return pendingProbe;
}

async function readiness(req, res) {
  res.set('Cache-Control', 'no-store');
  try {
    validateSigningConfiguration();
  } catch {
    return res.status(503).json({ status: 'not_ready' });
  }

  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), PROBE_TIMEOUT_MS);
  });
  try {
    const ready = await Promise.race([probeDatabase(), deadline]);
    return res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not_ready' });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = readiness;
