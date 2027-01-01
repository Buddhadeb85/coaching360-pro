import { NextFunction, Request, Response } from 'express';

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.error('Unhandled API Error:', err);
  return res.status(500).json({ error: 'Internal server error.' });
};