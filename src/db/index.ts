import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, PgliteDatabase } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';

type DrizzleDb = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

interface DbConfigFile {
  activeDb: string;
}

declare global {
  var _localPgPool: Pool | undefined;
  var _localPglite: PGlite | undefined;
  var _activeDrizzleDb: DrizzleDb | undefined;
  var _activeExecuteRaw: ((sql: string) => Promise<void>) | undefined;
  var _activeDbName: string | undefined;
}

const DATA_ROOT = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_ROOT, 'db-config.json');

const useExternalPostgres = Boolean(
  process.env.DATABASE_URL || process.env.PGHOST
);

export function sanitizeDbName(rawName: string): string {
  const cleaned = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'tire_workshop';
}

function readSavedDbName(): string | null {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) as DbConfigFile;
      if (parsed?.activeDb) {
        return sanitizeDbName(parsed.activeDb);
      }
    }
  } catch (err) {
    console.warn('Could not read db-config.json:', err);
  }
  return null;
}

function saveActiveDbName(dbName: string) {
  fs.mkdirSync(DATA_ROOT, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify({ activeDb: dbName }, null, 2), 'utf8');
}

const SCHEMA_DDL = `
  CREATE TABLE IF NOT EXISTS "stores" (
    "id" serial PRIMARY KEY NOT NULL,
    "name" text NOT NULL,
    "location" text,
    "db_name" text NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "users" (
    "id" serial PRIMARY KEY NOT NULL,
    "uid" text NOT NULL UNIQUE,
    "username" text UNIQUE,
    "email" text NOT NULL UNIQUE,
    "name" text NOT NULL,
    "role" text DEFAULT 'tech' NOT NULL,
    "allowed_systems" text DEFAULT 'both' NOT NULL,
    "password_hash" text,
    "created_at" timestamp DEFAULT now() NOT NULL
  );

  ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "username" text;
  ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "allowed_systems" text DEFAULT 'both' NOT NULL;
  ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" text;

  CREATE TABLE IF NOT EXISTS "drivers" (
    "id" text PRIMARY KEY NOT NULL,
    "name" text NOT NULL,
    "phone" text,
    "license_number" text,
    "notes" text,
    "created_at" timestamp DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "vehicles" (
    "id" text PRIMARY KEY NOT NULL,
    "plate_number" text NOT NULL,
    "brand" text,
    "type" text NOT NULL,
    "layout_type" text NOT NULL,
    "driver_id" text,
    "created_at" timestamp DEFAULT now() NOT NULL
  );

  ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "brand" text;

  CREATE TABLE IF NOT EXISTS "tires" (
    "id" text PRIMARY KEY NOT NULL,
    "serial_number" text NOT NULL,
    "brand" text DEFAULT '' NOT NULL,
    "size" text DEFAULT '' NOT NULL,
    "status" text DEFAULT 'stock' NOT NULL,
    "condition" text DEFAULT 'new' NOT NULL,
    "current_vehicle_id" text,
    "current_position" integer,
    "mileage_at_install" integer,
    "scrap_reason" text,
    "scrapped_at" timestamp,
    "scrap_image_url" text,
    "receiving_voucher_id" text,
    "created_at" timestamp DEFAULT now() NOT NULL
  );

  ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "condition" text DEFAULT 'new' NOT NULL;
  ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "scrap_reason" text;
  ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "scrapped_at" timestamp;
  ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "scrap_image_url" text;
  ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "receiving_voucher_id" text;

  DO $$
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes
      WHERE schemaname = 'public' AND indexname = 'tires_serial_number_unique_idx'
    ) THEN
      IF NOT EXISTS (
        SELECT 1
        FROM "tires"
        GROUP BY lower(btrim("serial_number"))
        HAVING COUNT(*) > 1
      ) THEN
        CREATE UNIQUE INDEX "tires_serial_number_unique_idx"
          ON "tires" (lower(btrim("serial_number")));
      END IF;
    END IF;
  END $$;

  CREATE TABLE IF NOT EXISTS "receiving_vouchers" (
    "id" text PRIMARY KEY NOT NULL,
    "voucher_number" text NOT NULL UNIQUE,
    "supplier_name" text NOT NULL,
    "supplier_phone" text,
    "invoice_number" text,
    "delivered_by" text,
    "received_date" timestamp DEFAULT now() NOT NULL,
    "total_tires" integer DEFAULT 0 NOT NULL,
    "received_by_id" text NOT NULL,
    "received_by_name" text NOT NULL,
    "receipt_image_url" text,
    "notes" text,
    "created_at" timestamp DEFAULT now() NOT NULL
  );

  ALTER TABLE "receiving_vouchers" ADD COLUMN IF NOT EXISTS "receipt_image_url" text;

  CREATE TABLE IF NOT EXISTS "receiving_voucher_items" (
    "id" text PRIMARY KEY NOT NULL,
    "voucher_id" text NOT NULL,
    "tire_id" text NOT NULL,
    "serial_number" text NOT NULL,
    "brand" text DEFAULT '' NOT NULL,
    "size" text DEFAULT '' NOT NULL,
    "condition" text DEFAULT 'new' NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "logs" (
    "id" text PRIMARY KEY NOT NULL,
    "vehicle_id" text,
    "position_index" integer DEFAULT 0 NOT NULL,
    "tire_id" text,
    "tire_serial_number" text,
    "action" text NOT NULL,
    "tech_id" text NOT NULL,
    "tech_name" text NOT NULL,
    "driver_id" text,
    "driver_name" text,
    "timestamp" timestamp DEFAULT now() NOT NULL,
    "notes" text,
    "created_at" timestamp DEFAULT now() NOT NULL
  );
`;

async function connectExternalPostgres(dbName: string) {
  if (global._localPgPool) {
    await global._localPgPool.end().catch(() => {});
    global._localPgPool = undefined;
  }

  const poolConfig = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, max: 10 }
    : {
        host: process.env.PGHOST || 'localhost',
        port: Number(process.env.PGPORT || 5432),
        user: process.env.PGUSER || 'postgres',
        password: process.env.PGPASSWORD || 'postgres',
        database: dbName,
        max: 10,
      };

  const pool = new Pool(poolConfig);
  pool.on('error', (err) => {
    console.error('Unexpected error on PostgreSQL pool client:', err);
  });

  global._localPgPool = pool;
  global._activeDrizzleDb = drizzlePg(pool, { schema });
  global._activeExecuteRaw = async (sql: string) => {
    await pool.query(sql);
  };
  global._activeDbName = dbName;
}

async function connectEmbeddedPostgres(dbName: string) {
  if (global._localPglite) {
    await global._localPglite.close().catch(() => {});
    global._localPglite = undefined;
  }

  const dbDir = path.join(DATA_ROOT, 'databases', dbName);
  fs.mkdirSync(dbDir, { recursive: true });
  const pglite = new PGlite(dbDir);

  global._localPglite = pglite;
  global._activeDrizzleDb = drizzlePglite(pglite, { schema });
  global._activeExecuteRaw = async (sql: string) => {
    await pglite.exec(sql);
  };
  global._activeDbName = dbName;
}

export async function ensureLocalPostgresSchema() {
  if (!global._activeDrizzleDb) {
    const saved = readSavedDbName();
    const initialDbName = saved || sanitizeDbName(process.env.PGDATABASE || 'tire_workshop');
    if (useExternalPostgres) {
      await connectExternalPostgres(initialDbName);
    } else {
      await connectEmbeddedPostgres(initialDbName);
    }
  }

  if (global._activeExecuteRaw) {
    await global._activeExecuteRaw(SCHEMA_DDL);
  }
}

export async function createNewDatabase(rawDbName: string): Promise<string> {
  const dbName = sanitizeDbName(rawDbName);

  if (useExternalPostgres && !process.env.DATABASE_URL) {
    const adminPool = new Pool({
      host: process.env.PGHOST || 'localhost',
      port: Number(process.env.PGPORT || 5432),
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || 'postgres',
      database: 'postgres',
    });

    try {
      const check = await adminPool.query(
        'SELECT 1 FROM pg_database WHERE datname = $1',
        [dbName]
      );
      if (check.rowCount === 0) {
        await adminPool.query(`CREATE DATABASE "${dbName}"`);
      }
    } finally {
      await adminPool.end();
    }

    await connectExternalPostgres(dbName);
  } else if (useExternalPostgres && process.env.DATABASE_URL) {
    await connectExternalPostgres(dbName);
  } else {
    await connectEmbeddedPostgres(dbName);
  }

  saveActiveDbName(dbName);
  await ensureLocalPostgresSchema();
  return dbName;
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (!global._activeDrizzleDb) {
    throw new Error('Database not initialized yet');
  }
  return global._activeDrizzleDb as NodePgDatabase<typeof schema>;
}

export function getActiveDbName(): string {
  return global._activeDbName || readSavedDbName() || 'tire_workshop';
}
