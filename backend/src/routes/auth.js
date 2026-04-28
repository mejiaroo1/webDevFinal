import express from 'express';
import bcrypt from 'bcrypt';
import { body } from 'express-validator';
import { query } from '../db.js';
import { handleValidation } from '../middleware/validate.js';
import { signAuthToken, setAuthCookie, clearAuthCookie } from '../auth/token.js';
import { auditLog } from '../services/audit.js';
import { requireAuth } from '../middleware/auth.js';

export const authRouter = express.Router();

const SALT_ROUNDS = 12;

authRouter.post(
  '/register',
  [
    body('fullName').isString().trim().isLength({ min: 2, max: 100 }),
    body('email').isEmail().normalizeEmail(),
    body('password').isString().isLength({ min: 8, max: 72 })
  ],
  handleValidation,
  async (req, res) => {
    const { fullName, email, password } = req.body;

    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rowCount > 0) return res.status(409).json({ error: 'Email already registered' });

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    const created = await query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, 'patient')
       RETURNING id, role, full_name, email`,
      [fullName, email, passwordHash]
    );

    const user = created.rows[0];

    const patient = await query('INSERT INTO patients (user_id) VALUES ($1) RETURNING id', [user.id]);

    await auditLog(user.id, `register patient (patient_id=${patient.rows[0].id})`);

    const token = signAuthToken({ userId: user.id, role: user.role });
    setAuthCookie(res, token);

    return res.status(201).json({
      user: { id: user.id, role: user.role, fullName: user.full_name, email: user.email }
    });
  }
);

authRouter.post(
  '/login',
  [body('email').isEmail().normalizeEmail(), body('password').isString().isLength({ min: 1, max: 72 })],
  handleValidation,
  async (req, res) => {
    const { email, password } = req.body;

    const found = await query('SELECT id, role, full_name, email, password_hash FROM users WHERE email = $1', [email]);
    if (found.rowCount === 0) return res.status(401).json({ error: 'Invalid email or password' });

    const user = found.rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid email or password' });

    const token = signAuthToken({ userId: user.id, role: user.role });
    setAuthCookie(res, token);

    await auditLog(user.id, `login (${user.role})`);

    return res.json({
      user: { id: user.id, role: user.role, fullName: user.full_name, email: user.email }
    });
  }
);

authRouter.post('/logout', requireAuth, async (req, res) => {
  clearAuthCookie(res);
  await auditLog(req.user.userId, 'logout');
  return res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const result = await query('SELECT id, role, full_name, email FROM users WHERE id = $1', [req.user.userId]);
  if (result.rowCount === 0) return res.status(401).json({ error: 'Unauthenticated' });
  const u = result.rows[0];
  return res.json({ user: { id: u.id, role: u.role, fullName: u.full_name, email: u.email } });
});

