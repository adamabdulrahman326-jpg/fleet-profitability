import crypto from 'node:crypto';
import db from './db.js';

const SESSION_COOKIE = 'fleetiq_session';
const SESSION_DAYS = 7;

export const ROLES = ['owner', 'manager', 'accountant', 'viewer'];
export const WRITE_ROLES = ['owner', 'manager', 'accountant'];

function secret() {
  return process.env.SESSION_SECRET || 'fleetiq-dev-session-secret-change-me';
}

/* ------------------------------ passwords ------------------------------ */

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split(':');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const candidate = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

/* -------------------------------- tokens ------------------------------- */

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function signToken(payload) {
  const body = { ...payload, exp: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000 };
  const data = b64url(JSON.stringify(body));
  const sig = crypto.createHmac('sha256', secret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;
  const expected = crypto.createHmac('sha256', secret()).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/* ------------------------------- cookies ------------------------------- */

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function setSessionCookie(res, token) {
  const attrs = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (process.env.NODE_ENV === 'production') attrs.push('Secure');
  res.append('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function sessionTokenFrom(req) {
  return parseCookies(req.headers.cookie || '')[SESSION_COOKIE] || null;
}

/* ------------------------------ middleware ----------------------------- */

export function attachUser(req, _res, next) {
  const payload = verifyToken(sessionTokenFrom(req));
  if (payload?.uid) {
    const user = db
      .prepare(
        `SELECT u.id, u.company_id, u.name, u.email, u.role,
                c.name AS company_name, c.currency, c.is_demo
         FROM users u JOIN companies c ON c.id = u.company_id
         WHERE u.id = ?`
      )
      .get(payload.uid);
    if (user) {
      req.user = {
        id: user.id,
        companyId: user.company_id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyName: user.company_name,
        currency: user.currency,
        isDemoCompany: !!user.is_demo,
      };
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

export function requireWrite(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (!WRITE_ROLES.includes(req.user.role)) {
    return res.status(403).json({ error: `Your role (${req.user.role}) cannot modify records` });
  }
  next();
}

export function requireOwner(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role !== 'owner') {
    return res.status(403).json({ error: 'Only the account owner can perform this action' });
  }
  next();
}
