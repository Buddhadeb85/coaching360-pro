import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { authenticateJWT } from './middlewares/auth';
import { errorHandler } from './middlewares/error';
import { authRouter } from './modules/auth/auth.routes';
import { admissionsRouter } from './modules/admissions';
import { studentsRouter } from './modules/students';
import { aiRouter } from './modules/ai';
import { analyticsRouter } from './modules/analytics';
import { parentRouter } from './modules/parent';
import { academicsRouter } from './modules/academics';
import { feesRouter } from './modules/fees';
import { aiPerStudentRateLimit, requireDpdpConsent, ensureStudentAccess, } from './middlewares/securityGuards';
import { batchesRouter } from './modules/batches';
import { attendanceRouter } from './modules/attendance';

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'coaching360-api' }));

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/admissions', authenticateJWT, admissionsRouter);
app.use('/api/v1/students', authenticateJWT, studentsRouter);
app.use('/api/v1/ai', authenticateJWT, aiRouter);
app.use('/api/v1/analytics', authenticateJWT, analyticsRouter);
app.use('/api/v1/parent', authenticateJWT, parentRouter);
app.use('/api/v1/academics', authenticateJWT, academicsRouter);
app.use('/api/v1/fees', authenticateJWT, feesRouter);
app.use('/api/v1/ai', authenticateJWT, aiPerStudentRateLimit, requireDpdpConsent, aiRouter);
app.use('/api/v1/students', authenticateJWT, ensureStudentAccess, studentsRouter);
app.use('/api/v1/parent', authenticateJWT, ensureStudentAccess, parentRouter);
app.use('/api/v1/batches', authenticateJWT, batchesRouter);
app.use('/api/v1/attendance', authenticateJWT, attendanceRouter);


app.use(errorHandler);

app.listen(env.port, '0.0.0.0', () => {
  console.log(`COACHING360 PRO API listening on http://0.0.0.0:${env.port} (local: http://localhost:${env.port})`);
});
