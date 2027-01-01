import { Router } from 'express';
import { authenticateJWT } from '../../middlewares/auth';
import { authRateLimiter } from '../../middlewares/rateLimit';
import { login, me } from './auth.controller';

export const authRouter = Router();
authRouter.post('/login', authRateLimiter, login);
authRouter.get('/me', authenticateJWT, me);