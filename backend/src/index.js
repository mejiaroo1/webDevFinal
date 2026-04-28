import dotenv from 'dotenv';
dotenv.config();

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { doctorRouter } from './routes/doctor.js';
import { patientRouter } from './routes/patient.js';
import { chatRouter } from './routes/chat.js';

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const port = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === 'production';
const frontendOrigin = process.env.FRONTEND_ORIGIN || (isProduction ? '' : 'http://localhost:4200');

function resolveFrontendDistPath() {
  if (process.env.FRONTEND_DIST_PATH) {
    return path.resolve(process.env.FRONTEND_DIST_PATH);
  }

  const candidates = [
    path.resolve(__dirname, '../../frontend/clinic-frontend/dist/clinic-frontend/browser'),
    path.resolve(__dirname, '../../frontend/clinic-frontend/dist/clinic-frontend')
  ];

  return candidates.find((candidate) => fs.existsSync(path.join(candidate, 'index.html'))) ?? null;
}

const frontendDistPath = resolveFrontendDistPath();

app.set('trust proxy', 1);

app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

if (frontendOrigin) {
  app.use(
    cors({
      origin: frontendOrigin,
      credentials: true
    })
  );
}

// Rate limit auth endpoints (basic brute-force protection)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: 'draft-7',
  legacyHeaders: false
});

app.get('/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', authLimiter, authRouter);
app.use('/api/admin', adminRouter);
app.use('/api/doctor', doctorRouter);
app.use('/api/patient', patientRouter);
app.use('/api/chat', chatRouter);

if (isProduction && frontendDistPath) {
  app.use(express.static(frontendDistPath));

  app.get(/^(?!\/api\/?).*/, (req, res) => {
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  if (!isProduction) {
    console.error(err);
  } else {
    console.error(`[${new Date().toISOString()}]`, err?.message || 'Unexpected error');
  }
  return res.status(500).json({ error: 'Server error' });
});

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});

