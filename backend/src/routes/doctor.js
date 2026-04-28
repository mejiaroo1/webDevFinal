import express from 'express';
import { body, param } from 'express-validator';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { handleValidation } from '../middleware/validate.js';
import { query } from '../db.js';
import { auditLog } from '../services/audit.js';

export const doctorRouter = express.Router();

doctorRouter.use(requireAuth, requireRole('doctor'));

async function getDoctorIdByUserId(userId) {
  const result = await query('SELECT id FROM doctors WHERE user_id = $1', [userId]);
  return result.rowCount ? result.rows[0].id : null;
}

doctorRouter.get('/appointments', async (req, res) => {
  const doctorId = await getDoctorIdByUserId(req.user.userId);
  if (!doctorId) return res.status(403).json({ error: 'Doctor profile missing' });

  const result = await query(
    `SELECT id, patient_id, doctor_id, scheduled_at, ends_at, status, notes, created_at
     FROM appointments
     WHERE doctor_id = $1
     ORDER BY scheduled_at ASC`,
    [doctorId]
  );
  return res.json({ appointments: result.rows });
});

doctorRouter.put(
  '/appointments/:id',
  [
    param('id').isInt({ min: 1 }),
    body('status').isIn(['pending', 'confirmed', 'cancelled', 'completed']),
    body('notes').optional().isString().trim().isLength({ max: 5000 })
  ],
  handleValidation,
  async (req, res) => {
    const doctorId = await getDoctorIdByUserId(req.user.userId);
    if (!doctorId) return res.status(403).json({ error: 'Doctor profile missing' });

    const apptId = Number(req.params.id);
    const { status, notes } = req.body;

    const updated = await query(
      `UPDATE appointments
       SET status = $3,
           notes = COALESCE($4, notes)
       WHERE id = $1 AND doctor_id = $2
       RETURNING id, patient_id, doctor_id, scheduled_at, ends_at, status, notes, created_at`,
      [apptId, doctorId, status, notes ?? null]
    );
    if (updated.rowCount === 0) return res.status(404).json({ error: 'Appointment not found' });

    await auditLog(req.user.userId, `doctor update appointment (appointment_id=${apptId}, status=${status})`);
    return res.json({ appointment: updated.rows[0] });
  }
);

doctorRouter.get(
  '/patients/:id',
  [param('id').isInt({ min: 1 })],
  handleValidation,
  async (req, res) => {
    const doctorId = await getDoctorIdByUserId(req.user.userId);
    if (!doctorId) return res.status(403).json({ error: 'Doctor profile missing' });

    const patientId = Number(req.params.id);

    // Only allow viewing patient info if the doctor has at least one appointment with them.
    const allowed = await query(
      'SELECT 1 FROM appointments WHERE doctor_id = $1 AND patient_id = $2 LIMIT 1',
      [doctorId, patientId]
    );
    if (allowed.rowCount === 0) return res.status(403).json({ error: 'Not assigned to this patient' });

    const result = await query(
      `SELECT
        p.id as patient_id,
        u.id as user_id,
        u.full_name,
        u.email,
        p.date_of_birth,
        p.phone,
        p.address
      FROM patients p
      JOIN users u ON u.id = p.user_id
      WHERE p.id = $1`,
      [patientId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Patient not found' });

    return res.json({ patient: result.rows[0] });
  }
);

