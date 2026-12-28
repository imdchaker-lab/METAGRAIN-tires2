import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getUserByUid } from '../db/users.ts';

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

export function signAuthToken(payload: { id: string; email: string }): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
  };
  dbUser?: {
    id: number;
    uid: string;
    username: string | null;
    email: string;
    name: string;
    role: string;
    allowedSystems: string;
    createdAt: Date;
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string; email: string };
    const dbUser = await getUserByUid(decoded.id);
    if (!dbUser) {
      return res.status(401).json({ error: 'Unauthorized: User no longer exists' });
    }

    req.user = { id: dbUser.uid, email: dbUser.email };
    req.dbUser = {
      id: dbUser.id,
      uid: dbUser.uid,
      username: dbUser.username ?? null,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
      allowedSystems: dbUser.allowedSystems || 'both',
      createdAt: dbUser.createdAt,
    };
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};
