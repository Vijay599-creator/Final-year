/**
 * PM-JAY Secure Platform — Backend Application Entry Point
 */
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { validateSigningConfiguration } = require('./config/signingKeys');
if (process.env.NODE_ENV === 'production') validateSigningConfiguration();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { auditMiddleware, logger } = require('./middleware/auditLogger');
const { globalLimiter } = require('./middleware/rateLimiter');
const { errorHandler } = require('./middleware/errorHandler');
const readiness = require('./config/readiness');

// Routes
const authRoutes = require('./routes/auth');
const webauthnRoutes = require('./routes/webauthn');
const beneficiaryRoutes = require('./routes/beneficiary');
const operatorRoutes = require('./routes/operator');
const qrRoutes = require('./routes/qr');
const auditRoutes = require('./routes/audit');
const recoveryRoutes = require('./routes/recovery');
const rolesRoutes = require('./routes/roles');

const app = express();
const PORT = process.env.PORT || 3001;
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', process.env.TRUST_PROXY.split(',').map((proxy) => proxy.trim()).filter(Boolean));
}

// 1. Security Headers (Helmet)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "https:"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// 2. CORS Configuration
const allowedOrigins = [
  ...(process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : []),
  ...(process.env.WEBAUTHN_ORIGINS ? process.env.WEBAUTHN_ORIGINS.split(',') : []),
  'http://localhost:5173',
  'http://localhost:3000',
]
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, server-to-server)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(Object.assign(new Error('Open the configured SecureTrust address to sign in.'), {
        statusCode: 403, code: 'ORIGIN_NOT_ALLOWED',
      }));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Session-Mode'],
  })
);

// Simple cookie parser helper
app.use((req, res, next) => {
  req.cookies = Object.create(null);
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    cookieHeader.split(';').forEach((cookie) => {
      const parts = cookie.split('=');
      const name = parts[0].trim();
      const val = parts.slice(1).join('=').trim();
      if (name) {
        try { req.cookies[name] = decodeURIComponent(val); } catch { /* Ignore malformed cookies. */ }
      }
    });
  }
  next();
});

const unified = process.env.BIS_UNIFIED === 'true';
const bisBackendTarget = process.env.BIS_BACKEND_URL || (process.env.BIS_BACKEND_PORT
  ? `http://127.0.0.1:${process.env.BIS_BACKEND_PORT}`
  : '');
const bisGatewayRequired = unified || Boolean(process.env.BIS_BACKEND_URL);
if (bisGatewayRequired && (!bisBackendTarget || !/^[a-fA-F0-9]{64}$/.test(process.env.BIS_GATEWAY_SECRET || ''))) {
  throw new Error('The BIS gateway requires a backend URL and dedicated 32-byte hexadecimal BIS_GATEWAY_SECRET.');
}
if (bisBackendTarget) {
  const { mountBisApi } = require('./config/bisPortal');
  mountBisApi(app, bisBackendTarget, process.env.BIS_GATEWAY_SECRET);
}

app.use(express.json({ limit: '500kb' }));
app.use(express.urlencoded({ extended: true, limit: '500kb' }));

// Process liveness and database-backed readiness are independent of API throttling.
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'PM-JAY Security & Authentication Subsystem',
    timestamp: new Date().toISOString(),
    version: '2.0.0-FIDO2',
  });
});
app.get('/ready', readiness);

app.use(globalLimiter);
app.use(auditMiddleware);

// 6. Application API Routes
app.use('/api/auth', authRoutes);
app.use('/api/webauthn', webauthnRoutes);
app.use('/api/beneficiary', beneficiaryRoutes);
app.use('/api/operator', operatorRoutes);
app.use('/api/qr', qrRoutes);
app.use('/api/roles', rolesRoutes);
if (unified) {
  const { startBisAuditBridge } = require('./services/bisAuditBridge');
  startBisAuditBridge(app, process.env.BIS_GATEWAY_SECRET, process.env.BIS_AUDIT_SCHEMA);
} else if (process.env.BIS_BACKEND_URL && process.env.BIS_GATEWAY_SECRET) {
  const { mountBisAuditIntegrity } = require('./services/bisAuditBridge');
  mountBisAuditIntegrity(app, process.env.BIS_GATEWAY_SECRET);
}
app.use('/api/audit', auditRoutes);
app.use('/api/recovery', recoveryRoutes);
app.use('/api/blockchain', require('./routes/blockchain'));
app.use('/api/documents', require('./routes/documents'));

// 6. Production Static Asset Serving (Frontend SPA)
if (process.env.BIS_BACKEND_PORT) {
  require('./config/bisPortal').mountBisFrontend(app, unified);
}
if (process.env.NODE_ENV === 'production' && !unified) {
  const path = require('path');
  const distPath = path.join(__dirname, '../frontend/dist');
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next();
    }
    return res.sendFile(path.join(distPath, 'index.html'));
  });
}

// 7. 404 Fallback
app.use((req, res) => {
  res.status(404).json({ error: 'Requested resource not found.', code: 'NOT_FOUND' });
});

// 8. Centralized Error Handler (Fail-closed, no info leakage)
app.use(errorHandler);

// Start Server
const server = app.listen(PORT, process.env.BIND_HOST, () => {
  logger.info(`PM-JAY Platform Backend running on port ${PORT}`, {
    env: process.env.NODE_ENV || 'development',
    rpId: process.env.WEBAUTHN_RP_ID || 'localhost',
  });
});

module.exports = { app, server };
