import { COOKIE_NAME, parseCookies, verifySessionToken } from '../auth/session.js';

export function attachUser(sessionSecret) {
  return (req, _res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[COOKIE_NAME];
    req.user = token ? verifySessionToken(token, sessionSecret) : null;
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Autentificare necesară.' });
  }
  return next();
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Autentificare necesară.' });
    }
    if (req.user.role !== role) {
      return res.status(403).json({ error: 'Acces interzis.' });
    }
    return next();
  };
}
