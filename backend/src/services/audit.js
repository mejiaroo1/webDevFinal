import { query } from '../db.js';

export async function auditLog(userId, action) {
  await query('INSERT INTO audit_log (user_id, action) VALUES ($1, $2)', [userId ?? null, action]);
}

