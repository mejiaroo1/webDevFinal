import express from 'express';
import { body } from 'express-validator';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { handleValidation } from '../middleware/validate.js';
import { auditLog } from '../services/audit.js';
import { query } from '../db.js';

export const chatRouter = express.Router();

const BASE_SYSTEM_PROMPT = `You are a helpful assistant for a medical clinic.
When a patient describes their symptoms, suggest which department they should visit.
Never provide a medical diagnosis.
Always recommend they consult a doctor.
Keep your response short and clinic-focused.
When users ask factual clinic data questions (appointments, availability, schedules), use the provided tools.
Never output bracket placeholders (for example: [department name]).
If a specific field is unavailable in tool output, explicitly say it is not available instead of guessing.
You can access the current logged-in patient's own appointment history via tools; do not claim to access other patients' private data.
When appointment times are provided by tools, treat them as already in clinic local time and do not convert time zones.
Respond in plain text only (no markdown symbols like **, __, backticks, or markdown numbered formatting).`;

const DAV_PROMPT_APPENDIX = `You are in SESMag DAV support mode:
- Use plain language (no jargon, no abbreviations unless explained).
- Keep sentences short and concrete.
- Prefer bullet steps with exact next actions.
- Be risk-averse: suggest familiar/safe actions first.
- Mention privacy/safety tips briefly when relevant (shared devices, sign out, avoid public Wi-Fi for sensitive tasks).
- Do not sound authoritative; offer choices and confirm user control.`;

function buildSystemPrompt(persona) {
  return persona === 'dav' ? `${BASE_SYSTEM_PROMPT}\n${DAV_PROMPT_APPENDIX}` : BASE_SYSTEM_PROMPT;
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const OPENAI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'getDoctorAvailabilityToday',
      description:
        'Get a doctor availability summary for today, including department if available.',
      parameters: {
        type: 'object',
        properties: {
          doctorName: {
            type: 'string',
            description: 'Doctor full name, for example "Dr. Alice Carter".'
          }
        },
        required: ['doctorName'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'getMyAppointments',
      description:
        "Get the current logged-in patient's appointments (upcoming, past, today, or all).",
      parameters: {
        type: 'object',
        properties: {
          scope: {
            type: 'string',
            enum: ['upcoming', 'past', 'today', 'all'],
            description:
              'Time window for appointments. Use upcoming for currently scheduled future visits.'
          },
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: 50,
            description: 'Maximum number of appointments to return.'
          }
        },
        additionalProperties: false
      }
    }
  }
];

const CLINIC_DAY_TOTAL_SLOTS = 12; // 7:00 -> 19:00 in 1-hour increments.

async function getDoctorAvailabilityToday({ doctorName }) {
  const raw = String(doctorName ?? '').trim();
  if (!raw) {
    return { found: false, message: 'Doctor name was not provided.' };
  }

  const normalized = raw.replace(/^dr\.?\s+/i, '').trim();
  const doctorLookup = await query(
    `SELECT d.id, u.full_name, dep.name AS department_name, d.specialty
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN departments dep ON dep.id = d.department_id
     WHERE lower(u.full_name) = lower($1)
        OR lower(u.full_name) = lower($2)
        OR lower(u.full_name) LIKE lower($3)
     ORDER BY
       CASE
         WHEN lower(u.full_name) = lower($1) THEN 0
         WHEN lower(u.full_name) = lower($2) THEN 1
         ELSE 2
       END,
       u.full_name ASC
     LIMIT 1`,
    [raw, normalized, `%${normalized}%`]
  );

  if (doctorLookup.rowCount === 0) {
    return {
      found: false,
      message: `No doctor matched "${raw}".`
    };
  }

  const doctor = doctorLookup.rows[0];
  const bookedResult = await query(
    `SELECT COUNT(*)::int AS booked_slots
     FROM appointments
     WHERE doctor_id = $1
       AND status IN ('pending', 'confirmed')
       AND scheduled_at >= date_trunc('day', now())
       AND scheduled_at < date_trunc('day', now()) + interval '1 day'`,
    [doctor.id]
  );

  const bookedSlots = Number(bookedResult.rows[0]?.booked_slots ?? 0);
  return {
    found: true,
    doctorName: doctor.full_name,
    department: doctor.department_name || doctor.specialty || null,
    date: new Date().toISOString().slice(0, 10),
    totalSlots: CLINIC_DAY_TOTAL_SLOTS,
    bookedSlots,
    availableSlots: Math.max(CLINIC_DAY_TOTAL_SLOTS - bookedSlots, 0)
  };
}

async function getMyAppointments({ scope = 'all', limit = 10 }, userId) {
  const patientLookup = await query(
    `SELECT id FROM patients WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  if (patientLookup.rowCount === 0) {
    return { found: false, message: 'No patient profile found for this account.' };
  }

  const patientId = patientLookup.rows[0].id;
  const allowedScopes = new Set(['upcoming', 'past', 'today', 'all']);
  const normalizedScope = allowedScopes.has(scope) ? scope : 'all';
  const normalizedLimit = Math.max(1, Math.min(Number(limit) || 10, 50));

  let whereClause = 'a.patient_id = $1';
  if (normalizedScope === 'upcoming') {
    whereClause += ` AND a.scheduled_at >= now() AND a.status IN ('pending', 'confirmed')`;
  } else if (normalizedScope === 'past') {
    whereClause += ` AND (a.scheduled_at < now() OR a.status IN ('completed', 'cancelled'))`;
  } else if (normalizedScope === 'today') {
    whereClause +=
      " AND a.scheduled_at >= date_trunc('day', now()) AND a.scheduled_at < date_trunc('day', now()) + interval '1 day'";
  }

  const appointmentsResult = await query(
    `SELECT
      a.id,
      to_char(a.scheduled_at, 'YYYY-MM-DD HH24:MI') AS starts_at_local,
      to_char(COALESCE(a.ends_at, a.scheduled_at + interval '1 hour'), 'YYYY-MM-DD HH24:MI') AS ends_at_local,
      a.status,
      a.notes,
      doc_u.full_name AS doctor_name,
      dep.name AS department_name,
      d.specialty
     FROM appointments a
     LEFT JOIN doctors d ON d.id = a.doctor_id
     LEFT JOIN users doc_u ON doc_u.id = d.user_id
     LEFT JOIN departments dep ON dep.id = d.department_id
     WHERE ${whereClause}
     ORDER BY a.scheduled_at DESC
     LIMIT $2`,
    [patientId, normalizedLimit]
  );

  return {
    found: true,
    scope: normalizedScope,
    count: appointmentsResult.rowCount,
    appointments: appointmentsResult.rows.map((row) => ({
      id: row.id,
      doctorName: row.doctor_name || 'Unknown doctor',
      department: row.department_name || row.specialty || null,
      status: row.status,
      startsAt: row.starts_at_local,
      endsAt: row.ends_at_local,
      notes: row.notes || null
    }))
  };
}

function formatAvailabilityReply(data) {
  if (!data?.found) {
    return data?.message || 'I could not find that doctor right now.';
  }

  const department = data.department ? ` Department: ${data.department}.` : '';
  return `${data.doctorName} has ${data.availableSlots} available slot(s) today (${data.bookedSlots} booked of ${data.totalSlots}).${department}`.trim();
}

function formatAppointmentsReply(data, scope) {
  if (!data?.found) {
    return data?.message || 'I could not retrieve your appointments right now.';
  }

  if (!data.appointments?.length) {
    if (scope === 'today') return 'You have no appointments today.';
    if (scope === 'upcoming') return 'You have no upcoming appointments.';
    if (scope === 'past') return 'You have no past appointments.';
    return 'You have no appointments yet.';
  }

  const intro =
    scope === 'today'
      ? 'Your appointments today:'
      : scope === 'upcoming'
        ? 'Your upcoming appointments:'
        : scope === 'past'
          ? 'Your past appointments:'
          : 'Your appointments:';

  const lines = data.appointments.slice(0, 5).map((appt, idx) => {
    const doctor = appt.doctorName || 'Unknown doctor';
    const department = appt.department ? `, ${appt.department}` : '';
    return `${idx + 1}. ${appt.startsAt} to ${appt.endsAt} with ${doctor}${department} (${appt.status})`;
  });

  const remaining = data.count > 5 ? `\nShowing 5 of ${data.count}. Ask me to show more.` : '';
  return `${intro}\n${lines.join('\n')}${remaining}`;
}

function detectFastPath(message) {
  const text = normalizeText(message);

  const appointmentIntent =
    text.includes('my appointment') ||
    text.includes('appointments i have') ||
    text.includes('upcoming appointment') ||
    text.includes('past appointment') ||
    text.includes('appointment history') ||
    text.includes('appointments today') ||
    text.includes('do i have any appointments');

  if (appointmentIntent) {
    let scope = 'all';
    if (text.includes('upcoming')) scope = 'upcoming';
    else if (text.includes('past') || text.includes('previous')) scope = 'past';
    else if (text.includes('today')) scope = 'today';
    return { type: 'myAppointments', scope };
  }

  const availabilityMatch =
    message.match(/(?:is|does)\s+(dr\.?\s+[a-z][a-z\s'-]{1,80})\s+(?:available|have).*today/i) ||
    message.match(/how many available slots does\s+(dr\.?\s+[a-z][a-z\s'-]{1,80})\s+have\s+today/i);
  if (availabilityMatch?.[1]) {
    return { type: 'doctorAvailabilityToday', doctorName: availabilityMatch[1].trim() };
  }

  return null;
}

async function callOpenAI(message, userId, persona = 'standard') {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return null;
  }

  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const apiBase = process.env.OPENAI_API_BASE || 'https://api.openai.com/v1';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`
  };

  try {
    const messages = [
      { role: 'system', content: buildSystemPrompt(persona) },
      { role: 'user', content: message }
    ];

    const firstResponse = await fetch(`${apiBase}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 160,
        tools: OPENAI_TOOLS,
        tool_choice: 'auto',
        messages
      }),
      signal: controller.signal
    });

    if (!firstResponse.ok) {
      const errorBody = await firstResponse.text();
      throw new Error(`OpenAI API error (${firstResponse.status}): ${errorBody}`);
    }

    const firstPayload = await firstResponse.json();
    const assistantMessage = firstPayload?.choices?.[0]?.message;
    const toolCalls = assistantMessage?.tool_calls;

    if (Array.isArray(toolCalls) && toolCalls.length > 0) {
      messages.push(assistantMessage);

      for (const call of toolCalls) {
        if (call?.type !== 'function') continue;

        let toolResult = { error: 'Unsupported tool call.' };
        try {
          const args = JSON.parse(call.function?.arguments || '{}');
          if (call.function?.name === 'getDoctorAvailabilityToday') {
            toolResult = await getDoctorAvailabilityToday(args);
          } else if (call.function?.name === 'getMyAppointments') {
            toolResult = await getMyAppointments(args, userId);
          }
        } catch {
          toolResult = { error: 'Invalid tool arguments.' };
        }

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(toolResult)
        });
      }

      const secondResponse = await fetch(`${apiBase}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: 160,
          messages
        }),
        signal: controller.signal
      });

      if (!secondResponse.ok) {
        const errorBody = await secondResponse.text();
        throw new Error(`OpenAI follow-up API error (${secondResponse.status}): ${errorBody}`);
      }

      const secondPayload = await secondResponse.json();
      const secondContent = secondPayload?.choices?.[0]?.message?.content;
      return typeof secondContent === 'string' ? secondContent.trim() : null;
    }

    const firstContent = assistantMessage?.content;
    return typeof firstContent === 'string' ? firstContent.trim() : null;
  } finally {
    clearTimeout(timeout);
  }
}

chatRouter.post(
  '/',
  requireAuth,
  requireRole('patient'),
  [
    body('message').isString().trim().isLength({ min: 1, max: 2000 }),
    body('persona').optional().isIn(['standard', 'dav'])
  ],
  handleValidation,
  async (req, res) => {
    const { message, persona = 'standard' } = req.body;

    let reply =
      persona === 'dav'
        ? 'Thanks for your message. A safe first step is the General department. ' +
          'They can check your symptoms and guide you. If you feel this is urgent, go to emergency care now.'
        : 'Thanks for sharing. Based on your symptoms, we recommend starting with our General department. ' +
          'A clinician can assess and redirect you if needed. If this feels urgent, seek emergency care.';

    try {
      const fastPath = detectFastPath(message);
      if (fastPath?.type === 'myAppointments') {
        const result = await getMyAppointments({ scope: fastPath.scope, limit: 20 }, req.user.userId);
        reply = formatAppointmentsReply(result, fastPath.scope);
        await auditLog(req.user.userId, 'patient chatbot message (fast path appointments)');
        return res.json({ reply });
      }
      if (fastPath?.type === 'doctorAvailabilityToday') {
        const result = await getDoctorAvailabilityToday({ doctorName: fastPath.doctorName });
        reply = formatAvailabilityReply(result);
        await auditLog(req.user.userId, 'patient chatbot message (fast path availability)');
        return res.json({ reply });
      }

      const aiReply = await callOpenAI(message, req.user.userId, persona);
      if (aiReply) {
        reply = aiReply;
      }
    } catch (err) {
      console.error('Chat provider call failed:', err);
    }

    await auditLog(req.user.userId, 'patient chatbot message');
    return res.json({ reply });
  }
);

