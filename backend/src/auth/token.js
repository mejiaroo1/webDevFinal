import jwt from 'jsonwebtoken';

const COOKIE_NAME = 'session';
const DEFAULT_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function parseJwtDurationToMs(value) {
  if (!value) return DEFAULT_COOKIE_MAX_AGE_MS;

  if (/^\d+$/.test(value)) {
    return Number(value) * 1000;
  }

  const match = String(value).trim().match(/^(\d+)([smhd])$/i);
  if (!match) return DEFAULT_COOKIE_MAX_AGE_MS;

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  };
  return amount * multipliers[unit];
}

function getCookieMaxAgeMs() {
  const configured = Number(process.env.JWT_COOKIE_MAX_AGE_MS);
  if (Number.isFinite(configured) && configured > 0) return configured;

  return parseJwtDurationToMs(process.env.JWT_EXPIRES_IN || '7d');
}

export function signAuthToken(payload) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required');
  }
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn });
}

export function verifyAuthToken(token) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required');
  }
  return jwt.verify(token, process.env.JWT_SECRET);
}

export function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: getCookieMaxAgeMs()
  });
}

export function clearAuthCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/'
  });
}

export function getCookieName() {
  return COOKIE_NAME;
}

