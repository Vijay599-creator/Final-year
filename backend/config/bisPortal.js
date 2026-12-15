'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { accessSession } = require('../middleware/auth');

function mountBisApi(app, target, secret) {
  let targetUrl;
  try {
    targetUrl = new URL(target);
  } catch {
    throw new Error('BIS_BACKEND_URL must be an absolute HTTP(S) URL.');
  }
  if (!['http:', 'https:'].includes(targetUrl.protocol) || targetUrl.username || targetUrl.password) {
    throw new Error('BIS_BACKEND_URL must be an absolute HTTP(S) URL without embedded credentials.');
  }
  const headers = ['x-bis-gateway-secret', 'x-bis-secure-subject', 'x-bis-secure-session', 'x-bis-secure-role'];

  app.use('/bis/api', async (req, _res, next) => {
    try {
      if (secret && req.cookies.pmjay_session) {
        const { user } = await accessSession(req.cookies.pmjay_session);
        req.linkedIdentity = user;
      }
      next();
    } catch (error) {
      next(error);
    }
  }, createProxyMiddleware({
    target: targetUrl.origin,
    pathRewrite: (_path, req) => req.originalUrl,
    proxyTimeout: 15_000,
    timeout: 20_000,
    on: {
      proxyReq(proxyReq, req) {
        const session = req.headers.cookie?.split(';').map(cookie => cookie.trim())
          .filter(cookie => cookie.startsWith('BIS_SESSION=')).join('; ');
        if (session) proxyReq.setHeader('Cookie', session);
        else proxyReq.removeHeader('Cookie');
        proxyReq.removeHeader('Authorization');
        headers.forEach(header => proxyReq.removeHeader(header));
        if (req.linkedIdentity) {
          const { sub, sid, role } = req.linkedIdentity;
          [secret, sub, sid, role].forEach((value, index) => proxyReq.setHeader(headers[index], value));
        }
      },
      error(_error, _req, res) {
        if (res.headersSent) {
          res.end();
          return;
        }
        res.writeHead(502, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ message: 'The BIS Workflow Lab API is unavailable.' }));
      },
    },
  }));
}

function mountBisFrontend(app, unified) {
  const dist = path.join(__dirname, '../../task-2-bis/frontend/dist');
  const index = path.join(dist, 'index.html');
  const assetPrefix = unified ? '/assets/' : '/bis/assets/';
  if (!fs.existsSync(index) || !fs.readFileSync(index, 'utf8').includes(`src="${assetPrefix}`)) {
    throw new Error('Build the BIS frontend for the configured portal mode before starting.');
  }
  if (unified) {
    app.get(['/bis', '/bis/'], (_req, res) => res.redirect('/'));
    app.use(express.static(dist));
    app.get('*', (req, res, next) => {
      if (/^\/(?:api|assets|bis)(?:\/|$)/i.test(req.path)) return next();
      return res.sendFile(index);
    });
    return;
  }

  app.get('/bis', (req, res, next) => {
    if (req.path.endsWith('/')) return next();
    return res.redirect('/bis/');
  });
  app.use('/bis', express.static(dist));
  app.get(/^\/bis\/.*$/, (req, res) => {
    if (req.path.startsWith('/bis/assets/')) return res.sendStatus(404);
    return res.sendFile(index);
  });
}

module.exports = { mountBisApi, mountBisFrontend };
