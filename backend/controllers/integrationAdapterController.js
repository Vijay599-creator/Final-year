'use strict';

const integrationAdapterService = require('../services/integrationAdapterService');

async function listAdapters(req, res, next) {
  try {
    const adapters = await integrationAdapterService.listAdapters();
    return res.json({ adapters });
  } catch (err) {
    return next(err);
  }
}

async function sendSmsOtp(req, res, next) {
  try {
    const { phone, code, provider } = req.body;
    const result = await integrationAdapterService.sendSmsOtp(phone, code, { provider });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function sendEmail(req, res, next) {
  try {
    const { to, subject, body, provider } = req.body;
    const result = await integrationAdapterService.sendEmail(to, subject, body, { provider });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function callGovernmentApi(req, res, next) {
  try {
    const { endpoint, params, provider } = req.body;
    const result = await integrationAdapterService.callGovernmentApi(endpoint, params, { provider });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function anchorToBlockchain(req, res, next) {
  try {
    const { eventData, provider } = req.body;
    const result = await integrationAdapterService.anchorToBlockchain(eventData, { provider });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listAdapters,
  sendSmsOtp,
  sendEmail,
  callGovernmentApi,
  anchorToBlockchain,
};