import { Router } from 'express';
import db from '../db.js';
import {
  hashPassword,
  verifyPassword,
  signToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireOwner,
  ROLES,
} from '../auth.js';
import { str, fail } from '../lib/http.js';
import { seedDemoData } from '../lib/seed.js';

const router = Router();

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    company: { id: user.company_id, name: user.company_name, currency: user.currency, is_demo: !!user.is_demo },
  };
}

function loginResponse(res, userId) {
  const user = db
    .prepare(
      `SELECT u.*, c.name AS company_name, c.currency, c.is_demo
       FROM users u JOIN companies c ON c.id = u.company_id WHERE u.id = ?`
    )
    .get(userId);
  setSessionCookie(res, signToken({ uid: user.id }));
  return res.json({ user: publicUser(user) });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/register', (req, res) => {
  const body = req.body || {};
  const companyName = str(body.companyName);
  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const password = String(body.password || '');
  const phone = str(body.phone);

  if (!companyName || !name || !email || !password) {
    return fail(res, 400, 'Company name, your name, email and password are required');
  }
  if (!EMAIL_RE.test(email)) return fail(res, 400, 'Enter a valid email address');
  if (password.length < 8) return fail(res, 400, 'Password must be at least 8 characters');
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    return fail(res, 409, 'An account with that email already exists');
  }

  const companyId = db.transaction(() => {
    const company = db
      .prepare('INSERT INTO companies (name, phone, email, currency) VALUES (?, ?, ?, ?)')
      .run(companyName, phone || null, email, 'KES');
    const cid = Number(company.lastInsertRowid);
    const user = db
      .prepare('INSERT INTO users (company_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)')
      .run(cid, name, email, hashPassword(password), 'owner');
    return { cid, uid: Number(user.lastInsertRowid) };
  })();

  req.app.locals.log?.(`registered company ${companyName} (${email})`);
  return loginResponse(res, companyId.uid);
});

router.post('/login', (req, res) => {
  const email = str(req.body?.email).toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) return fail(res, 400, 'Email and password are required');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return fail(res, 401, 'Invalid email or password');
  }
  return loginResponse(res, user.id);
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not signed in' });
  res.json({ user: req.user });
});

router.post('/demo', (req, res) => {
  const suffix = Math.random().toString(36).slice(2, 8);
  const email = `demo.${suffix}@fleetiq.demo`;
  const password = `Demo${suffix}!`;
  const { companyId, userId } = db.transaction(() => {
    const company = db
      .prepare('INSERT INTO companies (name, phone, email, currency, is_demo) VALUES (?, ?, ?, ?, 1)')
      .run('Savannah Freight Logistics (Demo)', '+254 700 000 000', email, 'KES');
    const cid = Number(company.lastInsertRowid);
    const user = db
      .prepare('INSERT INTO users (company_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)')
      .run(cid, 'Demo Manager', email, hashPassword(password), 'owner');
    return { companyId: cid, userId: Number(user.lastInsertRowid) };
  })();

  seedDemoData(companyId);
  const response = { credentials: { email, password }, demo: true };
  const user = db
    .prepare(
      `SELECT u.*, c.name AS company_name, c.currency, c.is_demo
       FROM users u JOIN companies c ON c.id = u.company_id WHERE u.id = ?`
    )
    .get(userId);
  setSessionCookie(res, signToken({ uid: userId }));
  res.json({ ...response, user: publicUser(user) });
});

router.post('/password', requireAuth, (req, res) => {
  const current = String(req.body?.currentPassword || '');
  const next = String(req.body?.newPassword || '');
  if (next.length < 8) return fail(res, 400, 'New password must be at least 8 characters');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!verifyPassword(current, user.password_hash)) return fail(res, 400, 'Current password is incorrect');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), user.id);
  res.json({ ok: true });
});

/* ------------------------------- company -------------------------------- */

router.get('/company', requireAuth, (req, res) => {
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(req.user.companyId);
  const counts = {
    trucks: db.prepare('SELECT COUNT(*) AS n FROM trucks WHERE company_id = ?').get(req.user.companyId).n,
    drivers: db.prepare('SELECT COUNT(*) AS n FROM drivers WHERE company_id = ?').get(req.user.companyId).n,
    trips: db.prepare('SELECT COUNT(*) AS n FROM trips WHERE company_id = ?').get(req.user.companyId).n,
    users: db.prepare('SELECT COUNT(*) AS n FROM users WHERE company_id = ?').get(req.user.companyId).n,
    demo_rows: db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM trips WHERE company_id = ? AND is_demo = 1)
              + (SELECT COUNT(*) FROM trucks WHERE company_id = ? AND is_demo = 1)
              + (SELECT COUNT(*) FROM drivers WHERE company_id = ? AND is_demo = 1) AS n`
      )
      .get(req.user.companyId, req.user.companyId, req.user.companyId).n,
  };
  res.json({ company, counts });
});

router.patch('/company', requireOwner, (req, res) => {
  const { name, kra_pin, phone, email } = req.body || {};
  const current = db.prepare('SELECT * FROM companies WHERE id = ?').get(req.user.companyId);
  db.prepare('UPDATE companies SET name = ?, kra_pin = ?, phone = ?, email = ? WHERE id = ?').run(
    str(name) || current.name,
    str(kra_pin) || current.kra_pin,
    str(phone) || current.phone,
    str(email) || current.email,
    req.user.companyId
  );
  res.json({ ok: true });
});

/* --------------------------------- team --------------------------------- */

router.get('/users', requireAuth, (req, res) => {
  const users = db
    .prepare('SELECT id, name, email, role, created_at FROM users WHERE company_id = ? ORDER BY id')
    .all(req.user.companyId);
  res.json({ users, roles: ROLES });
});

router.post('/users', requireOwner, (req, res) => {
  const name = str(req.body?.name);
  const email = str(req.body?.email).toLowerCase();
  const password = String(req.body?.password || '');
  const role = str(req.body?.role) || 'viewer';
  if (!name || !email || !password) return fail(res, 400, 'Name, email and password are required');
  if (!EMAIL_RE.test(email)) return fail(res, 400, 'Enter a valid email address');
  if (password.length < 8) return fail(res, 400, 'Password must be at least 8 characters');
  if (!ROLES.includes(role)) return fail(res, 400, 'Unknown role');
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    return fail(res, 409, 'That email is already registered');
  }
  const result = db
    .prepare('INSERT INTO users (company_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)')
    .run(req.user.companyId, name, email, hashPassword(password), role);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.patch('/users/:id', requireOwner, (req, res) => {
  const target = db
    .prepare('SELECT * FROM users WHERE id = ? AND company_id = ?')
    .get(Number(req.params.id), req.user.companyId);
  if (!target) return fail(res, 404, 'Team member not found');
  const role = str(req.body?.role);
  if (role && !ROLES.includes(role)) return fail(res, 400, 'Unknown role');
  if (target.id === req.user.id && role && role !== 'owner') {
    return fail(res, 400, 'You cannot remove your own owner role');
  }
  db.prepare('UPDATE users SET name = ?, role = ? WHERE id = ?').run(
    str(req.body?.name) || target.name,
    role || target.role,
    target.id
  );
  res.json({ ok: true });
});

router.delete('/users/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return fail(res, 400, 'You cannot delete your own account');
  const target = db.prepare('SELECT id FROM users WHERE id = ? AND company_id = ?').get(id, req.user.companyId);
  if (!target) return fail(res, 404, 'Team member not found');
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

export default router;
