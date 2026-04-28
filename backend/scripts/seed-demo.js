import dotenv from 'dotenv';
import pg from 'pg';
import bcrypt from 'bcrypt';

dotenv.config();

const { Client } = pg;
const SALT_ROUNDS = 12;

if (!process.env.DATABASE_URL) {
  console.error('Missing DATABASE_URL in environment.');
  process.exit(1);
}

function pick(arr, idx) {
  return arr[idx % arr.length];
}

async function ensureDepartment(client, name) {
  await client.query(
    `INSERT INTO departments (name)
     VALUES ($1)
     ON CONFLICT DO NOTHING`,
    [name]
  );
  const res = await client.query('SELECT id, name FROM departments WHERE name = $1', [name]);
  return res.rows[0];
}

async function ensureUser(client, { fullName, email, password, role }) {
  const hash = await bcrypt.hash(password, SALT_ROUNDS);
  const inserted = await client.query(
    `INSERT INTO users (full_name, email, password_hash, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, role, full_name, email`,
    [fullName, email, hash, role]
  );

  if (inserted.rowCount) return inserted.rows[0];

  const existing = await client.query('SELECT id, role, full_name, email FROM users WHERE email = $1', [email]);
  return existing.rows[0];
}

async function ensureDoctor(client, { userId, departmentId, specialty, bio }) {
  const inserted = await client.query(
    `INSERT INTO doctors (user_id, department_id, specialty, bio)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING id, user_id`,
    [userId, departmentId, specialty ?? null, bio ?? null]
  );
  if (inserted.rowCount) return inserted.rows[0];
  const existing = await client.query('SELECT id, user_id FROM doctors WHERE user_id = $1', [userId]);
  return existing.rows[0];
}

async function ensurePatient(client, { userId, dateOfBirth, phone, address }) {
  const inserted = await client.query(
    `INSERT INTO patients (user_id, date_of_birth, phone, address)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING id, user_id`,
    [userId, dateOfBirth ?? null, phone ?? null, address ?? null]
  );
  if (inserted.rowCount) return inserted.rows[0];
  const existing = await client.query('SELECT id, user_id FROM patients WHERE user_id = $1', [userId]);
  return existing.rows[0];
}

async function insertAppointments(client, { patientIds, doctorIds }) {
  // Create appointments in visible clinic hours over upcoming days.
  const statuses = ['pending', 'confirmed', 'completed'];
  const notes = [
    null,
    'Follow-up visit',
    'First-time consultation',
    'Discuss lab results',
    'Routine checkup'
  ];

  let createdCount = 0;
  const now = new Date();
  const dayStart = new Date(now);
  dayStart.setMinutes(0, 0, 0);
  if (dayStart.getHours() >= 19) {
    dayStart.setDate(dayStart.getDate() + 1);
  }
  dayStart.setHours(8, 0, 0, 0);

  for (let i = 0; i < 24; i++) {
    const patientId = pick(patientIds, i);
    const doctorId = pick(doctorIds, i);
    const status = pick(statuses, i);
    const note = pick(notes, i);

    const dayOffset = Math.floor(i / 6);
    const hourBlock = i % 6; // 8am..1pm
    const scheduledAt = new Date(dayStart);
    scheduledAt.setDate(dayStart.getDate() + dayOffset);
    scheduledAt.setHours(8 + hourBlock * 2, 0, 0, 0);
    const endsAt = new Date(scheduledAt.getTime() + 60 * 60 * 1000);

    // Avoid duplicates on re-run by using a "natural key" check.
    const exists = await client.query(
      `SELECT 1 FROM appointments WHERE patient_id = $1 AND doctor_id = $2 AND scheduled_at = $3 LIMIT 1`,
      [patientId, doctorId, scheduledAt.toISOString()]
    );
    if (exists.rowCount) continue;

    await client.query(
      `INSERT INTO appointments (patient_id, doctor_id, scheduled_at, ends_at, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [patientId, doctorId, scheduledAt.toISOString(), endsAt.toISOString(), status, note]
    );
    createdCount++;
  }

  return createdCount;
}

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  const demoPassword = process.env.DEMO_PASSWORD || 'password123';

  const deptNames = ['General', 'Cardiology', 'Pediatrics', 'Dermatology'];
  const depts = [];
  for (const name of deptNames) depts.push(await ensureDepartment(client, name));

  await client.query('BEGIN');
  try {
    // Admin user
    await ensureUser(client, {
      fullName: 'Demo Admin',
      email: 'admin@demo.local',
      password: demoPassword,
      role: 'admin'
    });

    // Doctors
    const doctorUsers = [
      { fullName: 'Dr. Alice Carter', email: 'alice.carter@demo.local', department: 'Cardiology', specialty: 'Cardiology' },
      { fullName: 'Dr. Ben Rivera', email: 'ben.rivera@demo.local', department: 'Pediatrics', specialty: 'Pediatrics' },
      { fullName: 'Dr. Chloe Park', email: 'chloe.park@demo.local', department: 'Dermatology', specialty: 'Dermatology' }
    ];

    const doctorIds = [];
    for (const d of doctorUsers) {
      const u = await ensureUser(client, {
        fullName: d.fullName,
        email: d.email,
        password: demoPassword,
        role: 'doctor'
      });
      const dep = depts.find((x) => x.name === d.department) ?? depts[0];
      const doc = await ensureDoctor(client, {
        userId: u.id,
        departmentId: dep.id,
        specialty: d.specialty,
        bio: `Demo doctor in ${dep.name}.`
      });
      doctorIds.push(doc.id);
    }

    // Patients
    const patientUsers = [
      { fullName: 'Test Patient One', email: 'patient1@demo.local' },
      { fullName: 'Test Patient Two', email: 'patient2@demo.local' },
      { fullName: 'Test Patient Three', email: 'patient3@demo.local' },
      { fullName: 'Test Patient Four', email: 'patient4@demo.local' },
      { fullName: 'Test Patient Five', email: 'patient5@demo.local' }
    ];

    const patientIds = [];
    for (let i = 0; i < patientUsers.length; i++) {
      const p = patientUsers[i];
      const u = await ensureUser(client, {
        fullName: p.fullName,
        email: p.email,
        password: demoPassword,
        role: 'patient'
      });
      const pat = await ensurePatient(client, {
        userId: u.id,
        dateOfBirth: `199${i}-01-0${(i % 9) + 1}`,
        phone: `555-010${i}`,
        address: `100 Demo St Apt ${i + 1}`
      });
      patientIds.push(pat.id);
    }

    const createdAppts = await insertAppointments(client, { patientIds, doctorIds });

    await client.query('COMMIT');

    console.log('Demo data seeded.');
    console.log(`Login accounts (password: ${demoPassword}):`);
    console.log('- admin@demo.local (admin)');
    console.log('- alice.carter@demo.local (doctor)');
    console.log('- ben.rivera@demo.local (doctor)');
    console.log('- chloe.park@demo.local (doctor)');
    console.log('- patient1@demo.local .. patient5@demo.local (patient)');
    console.log(`Created ${createdAppts} appointments (skips duplicates on re-run).`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

