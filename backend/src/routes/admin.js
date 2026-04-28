import express from 'express';
import bcrypt from 'bcrypt';
import { body, param, query as q } from 'express-validator';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { handleValidation } from '../middleware/validate.js';
import { query } from '../db.js';
import { auditLog } from '../services/audit.js';

export const adminRouter = express.Router();

const SALT_ROUNDS = 12;

adminRouter.use(requireAuth, requireRole('admin'));

adminRouter.get('/users', async (req, res) => {
  const result = await query(
    `SELECT id, full_name, email, role, created_at
     FROM users
     ORDER BY created_at DESC`
  );
  return res.json({ users: result.rows });
});

adminRouter.post(
  '/users',
  [
    body('fullName').isString().trim().isLength({ min: 2, max: 100 }),
    body('email').isEmail().normalizeEmail(),
    body('password').isString().isLength({ min: 8, max: 72 }),
    body('role').isIn(['admin', 'doctor', 'patient']),
    body('departmentId').optional().isInt({ min: 1 }),
    body('specialty').optional().isString().trim().isLength({ max: 100 }),
    body('bio').optional().isString().trim().isLength({ max: 5000 })
  ],
  handleValidation,
  async (req, res) => {
    const { fullName, email, password, role, departmentId, specialty, bio } = req.body;

    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rowCount > 0) return res.status(409).json({ error: 'Email already exists' });

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const created = await query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, email, role, created_at`,
      [fullName, email, passwordHash, role]
    );
    const user = created.rows[0];

    if (role === 'doctor') {
      await query(
        `INSERT INTO doctors (user_id, department_id, specialty, bio)
         VALUES ($1, $2, $3, $4)`,
        [user.id, departmentId ?? null, specialty ?? null, bio ?? null]
      );
    }
    if (role === 'patient') {
      await query(`INSERT INTO patients (user_id) VALUES ($1)`, [user.id]);
    }

    await auditLog(req.user.userId, `admin create user (user_id=${user.id}, role=${role})`);
    return res.status(201).json({ user });
  }
);

adminRouter.put(
  '/users/:id',
  [
    param('id').isInt({ min: 1 }),
    body('fullName').optional().isString().trim().isLength({ min: 2, max: 100 }),
    body('email').optional().isEmail().normalizeEmail(),
    body('role').optional().isIn(['admin', 'doctor', 'patient'])
  ],
  handleValidation,
  async (req, res) => {
    const id = Number(req.params.id);
    const { fullName, email, role } = req.body;

    const updated = await query(
      `UPDATE users
       SET full_name = COALESCE($2, full_name),
           email = COALESCE($3, email),
           role = COALESCE($4, role)
       WHERE id = $1
       RETURNING id, full_name, email, role, created_at`,
      [id, fullName ?? null, email ?? null, role ?? null]
    );
    if (updated.rowCount === 0) return res.status(404).json({ error: 'User not found' });

    await auditLog(req.user.userId, `admin update user (user_id=${id})`);
    return res.json({ user: updated.rows[0] });
  }
);

adminRouter.delete(
  '/users/:id',
  [param('id').isInt({ min: 1 })],
  handleValidation,
  async (req, res) => {
    const id = Number(req.params.id);
    const del = await query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    if (del.rowCount === 0) return res.status(404).json({ error: 'User not found' });
    await auditLog(req.user.userId, `admin delete user (user_id=${id})`);
    return res.json({ ok: true });
  }
);

adminRouter.get(
  '/appointments',
  [
    q('status').optional().isIn(['pending', 'confirmed', 'cancelled', 'completed']),
    q('limit').optional().isInt({ min: 1, max: 200 })
  ],
  handleValidation,
  async (req, res) => {
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    const status = req.query.status ?? null;

    const result = await query(
      `SELECT
        a.id,
        a.scheduled_at,
        a.status,
        a.notes,
        a.created_at,
        pu.id as patient_id,
        pu.full_name as patient_name,
        du.id as doctor_user_id,
        du.full_name as doctor_name,
        dep.name as department
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN users pu ON pu.id = p.user_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN users du ON du.id = d.user_id
       LEFT JOIN departments dep ON dep.id = d.department_id
       WHERE ($1::text IS NULL OR a.status = $1)
       ORDER BY a.scheduled_at DESC
       LIMIT $2`,
      [status, limit]
    );
    return res.json({ appointments: result.rows });
  }
);

