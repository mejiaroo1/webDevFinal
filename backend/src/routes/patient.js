import express from "express";
import { body, param } from "express-validator";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { handleValidation } from "../middleware/validate.js";
import { query } from "../db.js";
import { auditLog } from "../services/audit.js";

export const patientRouter = express.Router();

patientRouter.use(requireAuth, requireRole("patient"));

async function getPatientIdByUserId(userId) {
  const result = await query("SELECT id FROM patients WHERE user_id = $1", [
    userId,
  ]);
  return result.rowCount ? result.rows[0].id : null;
}

patientRouter.get("/doctors", async (req, res) => {
  const result = await query(
    `SELECT
      d.id,
      u.full_name,
      u.email,
      dep.name AS department,
      d.specialty,
      d.bio
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN departments dep ON dep.id = d.department_id
     ORDER BY u.full_name ASC`,
  );
  return res.json({ doctors: result.rows });
});

// Calendar feed for a specific doctor (booked slots)
patientRouter.get(
  "/doctors/:id/calendar",
  [param("id").isInt({ min: 1 })],
  handleValidation,
  async (req, res) => {
    const doctorId = Number(req.params.id);
    const result = await query(
      `SELECT id, scheduled_at, ends_at, status
       FROM appointments
       WHERE doctor_id = $1 AND status IN ('pending','confirmed','completed')
       ORDER BY scheduled_at ASC`,
      [doctorId],
    );
    return res.json({ events: result.rows });
  },
);

// src/routes/patient.js (Updated POST /appointments)
patientRouter.post(
  "/appointments",
  [
    body("doctorId").isInt({ min: 1 }),
    body("startsAt").isISO8601(),
    body("endsAt").isISO8601(),
    body("notes").optional().isString().trim().isLength({ max: 5000 }),
  ],
  handleValidation,
  async (req, res) => {
    const patientId = await getPatientIdByUserId(req.user.userId);
    if (!patientId)
      return res.status(403).json({ error: "Patient profile missing" });

    const { doctorId, startsAt, endsAt, notes } = req.body;
    const start = new Date(startsAt);
    const end = new Date(endsAt);

    // Prevent booking in the past
    if (start < new Date()) {
      return res
        .status(400)
        .json({ error: "Cannot book appointments in the past" });
    }

    if (end <= start)
      return res
        .status(400)
        .json({ error: "End time must be after start time" });

    // Existing overlap check...
    const existing = await query(
      `SELECT 1 FROM appointments
       WHERE doctor_id = $1
         AND status IN ('pending','confirmed')
         AND scheduled_at < $3
         AND COALESCE(ends_at, scheduled_at) > $2
       LIMIT 1`,
      [doctorId, startsAt, endsAt],
    );
    if (existing.rowCount > 0)
      return res.status(409).json({ error: "Time slot not available" });

    const created = await query(
      `INSERT INTO appointments (patient_id, doctor_id, scheduled_at, ends_at, status, notes)
       VALUES ($1, $2, $3, $4, 'pending', $5)
       RETURNING id, scheduled_at`,
      [patientId, doctorId, startsAt, endsAt, notes ?? null],
    );

    await auditLog(
      req.user.userId,
      `patient book appointment (id=${created.rows[0].id})`,
    );
    return res.status(201).json({ appointment: created.rows[0] });
  },
);

patientRouter.get("/appointments", async (req, res) => {
  const patientId = await getPatientIdByUserId(req.user.userId);
  if (!patientId)
    return res.status(403).json({ error: "Patient profile missing" });

  const result = await query(
    `SELECT id, patient_id, doctor_id, scheduled_at, ends_at, status, notes, created_at
     FROM appointments
     WHERE patient_id = $1
     ORDER BY scheduled_at DESC`,
    [patientId],
  );
  return res.json({ appointments: result.rows });
});

patientRouter.delete(
  "/appointments/:id",
  [param("id").isInt({ min: 1 })],
  handleValidation,
  async (req, res) => {
    const patientId = await getPatientIdByUserId(req.user.userId);
    if (!patientId)
      return res.status(403).json({ error: "Patient profile missing" });

    const apptId = Number(req.params.id);
    const updated = await query(
      `UPDATE appointments
       SET status = 'cancelled'
       WHERE id = $1 AND patient_id = $2 AND status IN ('pending','confirmed')
       RETURNING id`,
      [apptId, patientId],
    );
    if (updated.rowCount === 0)
      return res
        .status(404)
        .json({ error: "Appointment not found or cannot be cancelled" });

    await auditLog(
      req.user.userId,
      `patient cancel appointment (appointment_id=${apptId})`,
    );
    return res.json({ ok: true });
  },
);
