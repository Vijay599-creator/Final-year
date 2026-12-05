'use strict';

const options = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'Strict',
};
const accessPath = '/';
const refreshPath = '/api/auth';
const oldRefreshPath = '/api/auth/refresh';

function setSessionCookies(res, { accessToken, refreshToken }) {
  res.set('Cache-Control', 'no-store');
  res.clearCookie('refreshToken', { ...options, path: oldRefreshPath });
  res.cookie('refreshToken', refreshToken, { ...options, path: refreshPath, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.cookie('pmjay_session', accessToken, { ...options, path: accessPath, maxAge: 15 * 60 * 1000 });
}

function clearSessionCookies(res) {
  res.clearCookie('refreshToken', { ...options, path: oldRefreshPath });
  res.clearCookie('refreshToken', { ...options, path: refreshPath });
  res.clearCookie('pmjay_session', { ...options, path: accessPath });
}

function accessTokenResponse(req, accessToken) {
  return req.get('X-Session-Mode') === 'cookie' ? {} : { accessToken };
}

module.exports = { setSessionCookies, clearSessionCookies, accessTokenResponse };
