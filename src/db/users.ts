import crypto from 'crypto';
import { eq, or, sql } from 'drizzle-orm';
import { getDb } from './index.ts';
import { users } from './schema.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export async function getUserByUid(uid: string) {
  try {
    const db = getDb();
    const rows = await db.select().from(users).where(eq(users.uid, uid));
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByEmail(email: string) {
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()));
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed in getUserByEmail:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByLoginIdentifier(identifier: string) {
  try {
    const db = getDb();
    const normalized = identifier.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(
        or(
          sql`lower(${users.email}) = ${normalized}`,
          sql`lower(${users.username}) = ${normalized}`
        )
      );
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed in getUserByLoginIdentifier:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
