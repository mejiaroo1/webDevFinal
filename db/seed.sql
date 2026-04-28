-- Seed baseline departments
INSERT INTO departments (name)
VALUES
  ('General'),
  ('Cardiology'),
  ('Pediatrics'),
  ('Dermatology')
ON CONFLICT (name) DO NOTHING;

