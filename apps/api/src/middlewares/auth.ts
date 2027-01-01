import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'INSTITUTE_OWNER'
  | 'INSTITUTE_ADMIN'
  | 'BRANCH_MANAGER'
  | 'ACCOUNTANT'
  | 'RECEPTIONIST'
  | 'TEACHER'
  | 'STUDENT'
  | 'PARENT';

export interface AuthTokenPayload {
  userId: string;
  instituteId: string;
  branchId?: string | null;
  role: UserRole;
}

export interface AuthRequest extends Request {
  user?: AuthTokenPayload;
}

export const authenticateJWT = (req: AuthRequest, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header.' });
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
    if (!decoded.userId || !decoded.instituteId || !decoded.role) {
      return res.status(401).json({ error: 'Malformed token payload.' });
    }
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Token expired or invalid.' });
  }
};

export const requireRoles = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    return next();
  };
};