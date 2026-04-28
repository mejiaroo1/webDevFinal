-- Clinic Appointment System schema
-- NOTE: Designed for PostgreSQL

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  full_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(100) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role          VARCHAR(20) NOT NULL CHECK (role IN ('admin', 'doctor', 'patient')),
  created_at    TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS departments (
  id    SERIAL PRIMARY KEY,
  name  VARCHAR(100) NOT NULL
);

-- Normalize legacy duplicates before enforcing unique names.
WITH canonical AS (
  SELECT name, MIN(id) AS keep_id
  FROM departments
  GROUP BY name
),
dupes AS (
  SELECT d.id, c.keep_id
  FROM departments d
  JOIN canonical c ON c.name = d.name
  WHERE d.id <> c.keep_id
)
UPDATE doctors AS doc
SET department_id = dupes.keep_id
FROM dupes
WHERE doc.department_id = dupes.id;

DELETE FROM departments d
USING (
  SELECT name, MIN(id) AS keep_id
  FROM departments
  GROUP BY name
) c
WHERE d.name = c.name
  AND d.id <> c.keep_id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_name_unique ON departments(name);

CREATE TABLE IF NOT EXISTS doctors (
  id            SERIAL PRIMARY KEY,
  user_id       INT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  department_id INT REFERENCES departments(id),
  specialty     VARCHAR(100),
  bio           TEXT
);

CREATE TABLE IF NOT EXISTS patients (
  id            SERIAL PRIMARY KEY,
  user_id       INT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  date_of_birth DATE,
  phone         VARCHAR(20),
  address       TEXT
);

CREATE TABLE IF NOT EXISTS appointments (
  id            SERIAL PRIMARY KEY,
  patient_id    INT REFERENCES patients(id),
  doctor_id     INT REFERENCES doctors(id),
  scheduled_at  TIMESTAMP NOT NULL,
  ends_at       TIMESTAMP,
  status        VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled', 'completed')),
  notes         TEXT,
  created_at    TIMESTAMP DEFAULT NOW()
);

-- Backwards-compatible migration (for existing DBs)
ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS ends_at TIMESTAMP;

CREATE TABLE IF NOT EXISTS audit_log (
  id         SERIAL PRIMARY KEY,
  user_id    INT REFERENCES users(id),
  action     TEXT NOT NULL,
  timestamp  TIMESTAMP DEFAULT NOW()
);

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor_time ON appointments(doctor_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_appointments_patient_time ON appointments(patient_id, scheduled_at);

