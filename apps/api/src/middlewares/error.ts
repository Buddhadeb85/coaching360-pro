import { NextFunction, Request, Response } from 'express';

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  const e = err as { statusCode?: number; status?: number; code?: string; message?: string };
  const status = Number(e?.statusCode || e?.status || 500);

  if (status >= 500) {
    console.error('Unhandled API Error:', err);
  }

  return res.status(status).json({
    error: e?.message || (status >= 500 ? 'Internal server error.' : 'Request failed.'),
    ...(e?.code ? { code: e.code } : {}),
  });
};
