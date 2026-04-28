import { verifyAuthToken, getCookieName } from '../auth/token.js';

export function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[getCookieName()];
    if (!token) return res.status(401).json({ error: 'Unauthenticated' });

    const decoded = verifyAuthToken(token);
    req.user = {
      userId: decoded.userId,
      role: decoded.role
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid session' });
  }
}

export function requireRole(roles) {
  const allowed = Array.isArray(roles) ? roles : [roles];
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthenticated' });
    if (!allowed.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    return next();
  };
}

