import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { getActiveDbName, getDb } from './index.ts';
import { MAX_SCRAP_IMAGES, parseImageUrls, serializeImageUrls } from '../lib/imageUrls.ts';
import {
  drivers,
  logs,
  receivingVoucherItems,
  receivingVouchers,
  stores,
  tires,
  users,
  vehicles,
} from './schema.ts';

export const BACKUP_FORMAT = 'tire-workshop-backup';
export const BACKUP_VERSION = 1;

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const BACKUPS_DIR = path.resolve(process.cwd(), 'data', 'backups');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_ROWS_PER_TABLE = 50000;
const MAX_EMBEDDED_UPLOADS = 1000;
const MAX_SAVED_SNAPSHOTS = 10;

const SAFE_UPLOAD_FILENAME_REGEX = /^(voucher|scrap)_[a-f0-9-]{36}\.(jpg|png|webp)$/;
const SAFE_UPLOAD_URL_REGEX = /^\/api\/uploads\/(voucher|scrap)_[a-f0-9-]{36}\.(jpg|png|webp)$/;
const SAFE_SNAPSHOT_FILENAME_REGEX = /^backup_[a-z0-9_-]{8,64}\.json$/;
const SAFE_EMAIL_REGEX = /^[^\s@]{1,64}@[^\s@]{1,180}\.[^\s@]{2,63}$/;
const SAFE_USERNAME_REGEX = /^[^\s\x00-\x1f]{1,120}$/;
const SAFE_PASSWORD_HASH_REGEX = /^[a-f0-9]{16,128}:[a-f0-9]{64,256}$/i;
const ALLOWED_TIRE_STATUSES = new Set(['stock', 'mounted', 'scrap']);
const ALLOWED_TIRE_CONDITIONS = new Set(['new', 'used', 'worn', 'damaged']);
const ALLOWED_LOG_ACTIONS = new Set(['install', 'remove', 'rotate', 'add', 'delete', 'update', 'scrap']);
const ALLOWED_USER_ROLES = new Set(['admin', 'tech', 'maintenance_manager']);
const ALLOWED_USER_SYSTEMS = new Set(['both', 'tires', 'maintenance']);

export interface EmbeddedBackupUpload {
  filename: string;
  mimeType: string;
  base64: string;
}

export interface BackupCounts {
  users: number;
  drivers: number;
  vehicles: number;
  tires: number;
  receivingVouchers: number;
  receivingVoucherItems: number;
  logs: number;
  uploads: number;
}

export interface SerializedBackupUser {
  uid: string;
  name: string;
  username: string | null;
  email: string;
  role: string;
  allowedSystems: string;
  passwordHash: string | null;
  createdAt: string | null;
}

export interface RestoredAdminUser {
  uid: string;
  username: string | null;
  name: string;
  email: string;
  role: string;
  allowedSystems: string;
  createdAt: string;
}

export interface WorkshopBackupPayload {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  exportedBy: string;
  store: {
    name: string | null;
    location: string | null;
    dbName: string;
  };
  counts: BackupCounts;
  data: {
    users?: SerializedBackupUser[];
    drivers: any[];
    vehicles: any[];
    tires: any[];
    receivingVouchers: any[];
    receivingVoucherItems: any[];
    logs: any[];
  };
  uploads: EmbeddedBackupUpload[];
}

export interface SnapshotMetadata {
  filename: string;
  createdAt: string;
  sizeBytes: number;
  exportedBy: string;
  isPreRestore: boolean;
  hasUsers: boolean;
  counts: BackupCounts;
}

function detectImageExtensionFromMagicBytes(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toDate(val: unknown, fallback: Date = new Date()): Date {
  if (!val) return fallback;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? fallback : val;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? fallback : d;
}

function toNullableDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val;
  const d = new Date(String(val));
  return Number.isNaN(d.getTime()) ? null : d;
}

function sanitizeOptionalString(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined || val === '') return null;
  const s = String(val).trim();
  return s ? s.slice(0, maxLen) : null;
}

function sanitizeUploadUrl(val: unknown, category: 'voucher' | 'scrap'): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (category === 'scrap') {
    const urls = parseImageUrls(val).slice(0, MAX_SCRAP_IMAGES);
    const validUrls: string[] = [];
    for (const candidate of urls) {
      const match = SAFE_UPLOAD_URL_REGEX.exec(candidate);
      if (match && match[1] === 'scrap') {
        validUrls.push(candidate);
      }
    }
    return serializeImageUrls(validUrls);
  }
  const s = String(val).trim();
  const match = SAFE_UPLOAD_URL_REGEX.exec(s);
  if (!match || match[1] !== category) return null;
  return s;
}

function toNullableInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

export async function createBackupPayload(
  exportedBy: string,
  options: { includeImages?: boolean } = {}
): Promise<WorkshopBackupPayload> {
  const includeImages = options.includeImages !== false;
  const db = getDb();

  const [
    storeRows,
    userRows,
    driverRows,
    vehicleRows,
    tireRows,
    voucherRows,
    voucherItemRows,
    logRows,
  ] = await Promise.all([
    db.select().from(stores).limit(1),
    db.select().from(users),
    db.select().from(drivers),
    db.select().from(vehicles),
    db.select().from(tires),
    db.select().from(receivingVouchers),
    db.select().from(receivingVoucherItems),
    db.select().from(logs),
  ]);

  const serializedUsers: SerializedBackupUser[] = userRows.map((u) => ({
    uid: u.uid,
    name: u.name,
    username: u.username ?? null,
    email: u.email,
    role: ALLOWED_USER_ROLES.has(u.role) ? u.role : 'tech',
    allowedSystems: ALLOWED_USER_SYSTEMS.has(u.allowedSystems || 'both')
      ? u.allowedSystems || 'both'
      : 'both',
    passwordHash: u.passwordHash ?? null,
    createdAt: toIsoString(u.createdAt),
  }));

  const serializedDrivers = driverRows.map((d) => ({
    id: d.id,
    name: d.name,
    phone: d.phone ?? null,
    licenseNumber: d.licenseNumber ?? null,
    notes: d.notes ?? null,
    createdAt: toIsoString(d.createdAt),
  }));

  const serializedVehicles = vehicleRows.map((v) => ({
    id: v.id,
    plateNumber: v.plateNumber,
    brand: v.brand ?? null,
    type: v.type,
    layoutType: v.layoutType,
    driverId: v.driverId ?? null,
    createdAt: toIsoString(v.createdAt),
  }));

  const serializedTires = tireRows.map((t) => ({
    id: t.id,
    serialNumber: t.serialNumber,
    brand: t.brand,
    size: t.size,
    status: t.status,
    condition: t.condition,
    currentVehicleId: t.currentVehicleId ?? null,
    currentPosition: t.currentPosition ?? null,
    mileageAtInstall: t.mileageAtInstall ?? null,
    scrapReason: t.scrapReason ?? null,
    scrappedAt: toIsoString(t.scrappedAt),
    scrapImageUrl: t.scrapImageUrl ?? null,
    receivingVoucherId: t.receivingVoucherId ?? null,
    createdAt: toIsoString(t.createdAt),
  }));

  const serializedVouchers = voucherRows.map((v) => ({
    id: v.id,
    voucherNumber: v.voucherNumber,
    supplierName: v.supplierName,
    supplierPhone: v.supplierPhone ?? null,
    invoiceNumber: v.invoiceNumber ?? null,
    deliveredBy: v.deliveredBy ?? null,
    receivedDate: toIsoString(v.receivedDate),
    totalTires: v.totalTires,
    receivedById: v.receivedById,
    receivedByName: v.receivedByName,
    receiptImageUrl: v.receiptImageUrl ?? null,
    notes: v.notes ?? null,
    createdAt: toIsoString(v.createdAt),
  }));

  const serializedVoucherItems = voucherItemRows.map((it) => ({
    id: it.id,
    voucherId: it.voucherId,
    tireId: it.tireId,
    serialNumber: it.serialNumber,
    brand: it.brand,
    size: it.size,
    condition: it.condition,
    createdAt: toIsoString(it.createdAt),
  }));

  const serializedLogs = logRows.map((l) => ({
    id: l.id,
    vehicleId: l.vehicleId ?? null,
    positionIndex: l.positionIndex,
    tireId: l.tireId ?? null,
    tireSerialNumber: l.tireSerialNumber ?? null,
    action: l.action,
    techId: l.techId,
    techName: l.techName,
    driverId: l.driverId ?? null,
    driverName: l.driverName ?? null,
    timestamp: toIsoString(l.timestamp),
    notes: l.notes ?? null,
    createdAt: toIsoString(l.createdAt),
  }));

  const embeddedUploads: EmbeddedBackupUpload[] = [];
  if (includeImages && fs.existsSync(UPLOADS_DIR)) {
    const referencedFiles = new Set<string>();
    for (const v of serializedVouchers) {
      if (v.receiptImageUrl) {
        const name = v.receiptImageUrl.replace('/api/uploads/', '');
        if (SAFE_UPLOAD_FILENAME_REGEX.test(name)) referencedFiles.add(name);
      }
    }
    for (const t of serializedTires) {
      for (const imgUrl of parseImageUrls(t.scrapImageUrl)) {
        const name = imgUrl.replace('/api/uploads/', '');
        if (SAFE_UPLOAD_FILENAME_REGEX.test(name)) referencedFiles.add(name);
      }
    }

    for (const filename of referencedFiles) {
      if (embeddedUploads.length >= MAX_EMBEDDED_UPLOADS) break;
      const filePath = path.resolve(UPLOADS_DIR, filename);
      if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) continue;
      try {
        const buf = await fs.promises.readFile(filePath);
        if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) continue;
        const ext = filename.split('.').pop();
        const mimeType =
          ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        embeddedUploads.push({
          filename,
          mimeType,
          base64: buf.toString('base64'),
        });
      } catch (err) {
        console.warn('Skipping unreadable upload during backup:', filename, err);
      }
    }
  }

  const activeStore = storeRows[0] || null;

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    exportedBy: exportedBy || 'مدير النظام',
    store: {
      name: activeStore?.name ?? null,
      location: activeStore?.location ?? null,
      dbName: activeStore?.dbName || getActiveDbName(),
    },
    counts: {
      users: serializedUsers.length,
      drivers: serializedDrivers.length,
      vehicles: serializedVehicles.length,
      tires: serializedTires.length,
      receivingVouchers: serializedVouchers.length,
      receivingVoucherItems: serializedVoucherItems.length,
      logs: serializedLogs.length,
      uploads: embeddedUploads.length,
    },
    data: {
      users: serializedUsers,
      drivers: serializedDrivers,
      vehicles: serializedVehicles,
      tires: serializedTires,
      receivingVouchers: serializedVouchers,
      receivingVoucherItems: serializedVoucherItems,
      logs: serializedLogs,
    },
    uploads: embeddedUploads,
  };
}

export async function getLiveBackupSummary() {
  const db = getDb();
  const [
    storeRows,
    userRows,
    driverRows,
    vehicleRows,
    tireRows,
    voucherRows,
    voucherItemRows,
    logRows,
  ] = await Promise.all([
    db.select().from(stores).limit(1),
    db.select({ id: users.id }).from(users),
    db.select({ id: drivers.id }).from(drivers),
    db.select({ id: vehicles.id }).from(vehicles),
    db.select({ id: tires.id, scrapImageUrl: tires.scrapImageUrl }).from(tires),
    db.select({ id: receivingVouchers.id, receiptImageUrl: receivingVouchers.receiptImageUrl }).from(receivingVouchers),
    db.select({ id: receivingVoucherItems.id }).from(receivingVoucherItems),
    db.select({ id: logs.id }).from(logs),
  ]);

  const referencedImages = new Set<string>();
  for (const v of voucherRows) {
    if (v.receiptImageUrl) referencedImages.add(v.receiptImageUrl);
  }
  for (const t of tireRows) {
    for (const imgUrl of parseImageUrls(t.scrapImageUrl)) {
      referencedImages.add(imgUrl);
    }
  }

  const activeStore = storeRows[0] || null;
  const snapshots = await listSavedSnapshots();

  return {
    store: {
      name: activeStore?.name ?? null,
      location: activeStore?.location ?? null,
      dbName: activeStore?.dbName || getActiveDbName(),
    },
    counts: {
      users: userRows.length,
      drivers: driverRows.length,
      vehicles: vehicleRows.length,
      tires: tireRows.length,
      receivingVouchers: voucherRows.length,
      receivingVoucherItems: voucherItemRows.length,
      logs: logRows.length,
      uploads: referencedImages.size,
    },
    snapshots,
  };
}

export async function saveServerSnapshot(
  exportedBy: string,
  options: { prefix?: 'manual' | 'pre_restore'; includeImages?: boolean } = {}
): Promise<SnapshotMetadata> {
  await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });
  const payload = await createBackupPayload(exportedBy, {
    includeImages: options.includeImages !== false,
  });

  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const randomSuffix = crypto.randomBytes(3).toString('hex');
  const tag = options.prefix === 'pre_restore' ? 'pre_restore_' : '';
  const filename = `backup_${tag}${stamp}_${randomSuffix}.json`;

  const filePath = path.resolve(BACKUPS_DIR, filename);
  if (!filePath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('مسار حفظ النسخة الاحتياطية غير صالح');
  }

  const jsonContent = JSON.stringify(payload);
  await fs.promises.writeFile(filePath, jsonContent, 'utf8');

  // Prune old snapshots beyond MAX_SAVED_SNAPSHOTS
  await pruneOldSnapshots();

  return {
    filename,
    createdAt: payload.exportedAt,
    sizeBytes: Buffer.byteLength(jsonContent, 'utf8'),
    exportedBy: payload.exportedBy,
    isPreRestore: options.prefix === 'pre_restore',
    hasUsers: true,
    counts: payload.counts,
  };
}

async function pruneOldSnapshots() {
  if (!fs.existsSync(BACKUPS_DIR)) return;
  const entries = await fs.promises.readdir(BACKUPS_DIR);
  const validFiles: Array<{ filename: string; mtimeMs: number }> = [];

  for (const name of entries) {
    if (!SAFE_SNAPSHOT_FILENAME_REGEX.test(name)) continue;
    const full = path.resolve(BACKUPS_DIR, name);
    if (!full.startsWith(BACKUPS_DIR + path.sep)) continue;
    try {
      const stat = await fs.promises.stat(full);
      validFiles.push({ filename: name, mtimeMs: stat.mtimeMs });
    } catch {}
  }

  validFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const stale of validFiles.slice(MAX_SAVED_SNAPSHOTS)) {
    const stalePath = path.resolve(BACKUPS_DIR, stale.filename);
    if (stalePath.startsWith(BACKUPS_DIR + path.sep)) {
      await fs.promises.unlink(stalePath).catch(() => {});
    }
  }
}

export async function listSavedSnapshots(): Promise<SnapshotMetadata[]> {
  if (!fs.existsSync(BACKUPS_DIR)) return [];
  const entries = await fs.promises.readdir(BACKUPS_DIR);
  const items: SnapshotMetadata[] = [];

  for (const name of entries) {
    if (!SAFE_SNAPSHOT_FILENAME_REGEX.test(name)) continue;
    const full = path.resolve(BACKUPS_DIR, name);
    if (!full.startsWith(BACKUPS_DIR + path.sep)) continue;
    try {
      const [stat, raw] = await Promise.all([
        fs.promises.stat(full),
        fs.promises.readFile(full, 'utf8'),
      ]);
      const parsed = JSON.parse(raw) as Partial<WorkshopBackupPayload>;
      if (parsed.format !== BACKUP_FORMAT) continue;
      const hasUsers = Array.isArray(parsed.data?.users);
      const rawCounts = parsed.counts as Partial<BackupCounts> | undefined;
      items.push({
        filename: name,
        createdAt: parsed.exportedAt || stat.mtime.toISOString(),
        sizeBytes: stat.size,
        exportedBy: parsed.exportedBy || 'مدير النظام',
        isPreRestore: name.startsWith('backup_pre_restore_'),
        hasUsers,
        counts: {
          users: hasUsers
            ? (typeof rawCounts?.users === 'number' ? rawCounts.users : parsed.data?.users?.length || 0)
            : 0,
          drivers: rawCounts?.drivers ?? parsed.data?.drivers?.length ?? 0,
          vehicles: rawCounts?.vehicles ?? parsed.data?.vehicles?.length ?? 0,
          tires: rawCounts?.tires ?? parsed.data?.tires?.length ?? 0,
          receivingVouchers:
            rawCounts?.receivingVouchers ?? parsed.data?.receivingVouchers?.length ?? 0,
          receivingVoucherItems:
            rawCounts?.receivingVoucherItems ?? parsed.data?.receivingVoucherItems?.length ?? 0,
          logs: rawCounts?.logs ?? parsed.data?.logs?.length ?? 0,
          uploads: rawCounts?.uploads ?? parsed.uploads?.length ?? 0,
        },
      });
    } catch {}
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return items;
}

export function resolveSnapshotPath(filename: string): string | null {
  const clean = String(filename || '').trim();
  if (!SAFE_SNAPSHOT_FILENAME_REGEX.test(clean)) return null;
  const resolved = path.resolve(BACKUPS_DIR, clean);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

export async function deleteServerSnapshot(filename: string): Promise<boolean> {
  const targetPath = resolveSnapshotPath(filename);
  if (!targetPath) return false;
  await fs.promises.unlink(targetPath);
  return true;
}

async function insertInChunks(tx: any, table: any, rows: any[], chunkSize = 200) {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    if (chunk.length > 0) {
      await tx.insert(table).values(chunk);
    }
  }
}

export async function restoreFromBackupPayload(
  rawBackup: unknown,
  restoredBy: string,
  options: { currentAdminUid?: string } = {}
): Promise<{
  counts: BackupCounts;
  usersRestored: boolean;
  preservedCurrentAdmin: boolean;
  activeAdminUser: RestoredAdminUser | null;
  safetySnapshot: SnapshotMetadata;
}> {
  if (!rawBackup || typeof rawBackup !== 'object') {
    throw new Error('ملف النسخة الاحتياطية غير صالح');
  }

  const backup = rawBackup as Partial<WorkshopBackupPayload>;
  if (backup.format !== BACKUP_FORMAT) {
    throw new Error('صيغة الملف غير مدعومة — يرجى اختيار ملف نسخة احتياطية صادر من هذا النظام');
  }
  if (backup.version !== BACKUP_VERSION) {
    throw new Error(`إصدار النسخة الاحتياطية غير مدعوم (${String(backup.version ?? '')})`);
  }
  if (!backup.data || typeof backup.data !== 'object') {
    throw new Error('بيانات النسخة الاحتياطية مفقودة أو تالفة');
  }

  const hasUsersSection =
    Object.prototype.hasOwnProperty.call(backup.data, 'users') &&
    backup.data.users !== undefined;
  if (hasUsersSection && !Array.isArray(backup.data.users)) {
    throw new Error('قسم الموظفين في ملف النسخة الاحتياطية غير صالح');
  }

  const rawUsers = hasUsersSection ? (backup.data.users as any[]) : [];
  const rawDrivers = Array.isArray(backup.data.drivers) ? backup.data.drivers : [];
  const rawVehicles = Array.isArray(backup.data.vehicles) ? backup.data.vehicles : [];
  const rawTires = Array.isArray(backup.data.tires) ? backup.data.tires : [];
  const rawVouchers = Array.isArray(backup.data.receivingVouchers) ? backup.data.receivingVouchers : [];
  const rawVoucherItems = Array.isArray(backup.data.receivingVoucherItems)
    ? backup.data.receivingVoucherItems
    : [];
  const rawLogs = Array.isArray(backup.data.logs) ? backup.data.logs : [];
  const rawUploads = Array.isArray(backup.uploads) ? backup.uploads : [];

  if (
    rawUsers.length > MAX_ROWS_PER_TABLE ||
    rawDrivers.length > MAX_ROWS_PER_TABLE ||
    rawVehicles.length > MAX_ROWS_PER_TABLE ||
    rawTires.length > MAX_ROWS_PER_TABLE ||
    rawVouchers.length > MAX_ROWS_PER_TABLE ||
    rawVoucherItems.length > MAX_ROWS_PER_TABLE ||
    rawLogs.length > MAX_ROWS_PER_TABLE
  ) {
    throw new Error('حجم سجلات النسخة الاحتياطية يتجاوز الحد الأقصى المسموح به');
  }
  if (rawUploads.length > MAX_EMBEDDED_UPLOADS) {
    throw new Error('عدد الصور المرفقة في النسخة الاحتياطية يتجاوز الحد الأقصى المسموح به');
  }

  // Validate and normalize users before touching the live database
  const seenUserUids = new Set<string>();
  const seenUserEmails = new Set<string>();
  const seenUsernames = new Set<string>();
  const cleanUsers: Array<{
    uid: string;
    username: string | null;
    email: string;
    name: string;
    role: string;
    allowedSystems: string;
    passwordHash: string | null;
    createdAt: Date;
  }> = [];

  if (hasUsersSection) {
    for (let idx = 0; idx < rawUsers.length; idx++) {
      const u = rawUsers[idx];
      if (!u || typeof u !== 'object') {
        throw new Error(`بيانات الموظف غير صالحة في السطر ${idx + 1}`);
      }

      const uid = sanitizeOptionalString(u?.uid ?? u?.id, 120);
      if (!uid) {
        throw new Error(`المعرّف الفريد (uid) للموظف مفقود في السطر ${idx + 1}`);
      }
      if (seenUserUids.has(uid)) {
        throw new Error(`معرّف الموظف (uid) مكرر في النسخة الاحتياطية (السطر ${idx + 1})`);
      }
      seenUserUids.add(uid);

      const name = sanitizeOptionalString(u?.name, 200);
      if (!name) {
        throw new Error(`اسم الموظف مفقود في السطر ${idx + 1}`);
      }

      const rawEmail = sanitizeOptionalString(u?.email, 200);
      const email = rawEmail ? rawEmail.toLowerCase() : null;
      if (!email || !SAFE_EMAIL_REGEX.test(email)) {
        throw new Error(`صيغة البريد الإلكتروني للموظف غير صالحة في السطر ${idx + 1}`);
      }
      if (seenUserEmails.has(email)) {
        throw new Error(`البريد الإلكتروني "${email}" مكرر في قائمة الموظفين بالنسخة الاحتياطية`);
      }
      seenUserEmails.add(email);

      const rawUsername = sanitizeOptionalString(u?.username, 120);
      const username = rawUsername ? rawUsername.toLowerCase() : null;
      if (username !== null) {
        if (!SAFE_USERNAME_REGEX.test(username)) {
          throw new Error(`اسم المستخدم غير صالح في السطر ${idx + 1}`);
        }
        if (seenUsernames.has(username)) {
          throw new Error(`اسم المستخدم "${username}" مكرر في قائمة الموظفين بالنسخة الاحتياطية`);
        }
        seenUsernames.add(username);
      }

      const role = sanitizeOptionalString(u?.role, 40);
      if (!role || !ALLOWED_USER_ROLES.has(role)) {
        throw new Error(`الدور/الصلاحية غير معتمد في السطر ${idx + 1} (${String(u?.role ?? '')})`);
      }

      const rawAllowedSystems = sanitizeOptionalString(
        u?.allowedSystems ?? u?.allowed_systems,
        40
      );
      const allowedSystems = rawAllowedSystems || 'both';
      if (!ALLOWED_USER_SYSTEMS.has(allowedSystems)) {
        throw new Error(
          `قيمة الأنظمة المسموح بها غير معتمدة في السطر ${idx + 1} (${allowedSystems})`
        );
      }

      const rawPasswordHash = u?.passwordHash ?? u?.password_hash;
      let passwordHash: string | null = null;
      if (rawPasswordHash !== null && rawPasswordHash !== undefined && rawPasswordHash !== '') {
        if (typeof rawPasswordHash !== 'string') {
          throw new Error(`صيغة كلمة المرور المشفّرة غير صالحة في السطر ${idx + 1}`);
        }
        const trimmedHash = rawPasswordHash.trim();
        if (!SAFE_PASSWORD_HASH_REGEX.test(trimmedHash)) {
          throw new Error(`صيغة كلمة المرور المشفّرة غير صالحة في السطر ${idx + 1}`);
        }
        passwordHash = trimmedHash;
      }

      cleanUsers.push({
        uid,
        username,
        email,
        name,
        role,
        allowedSystems,
        passwordHash,
        createdAt: toDate(u?.createdAt ?? u?.created_at),
      });
    }

    if (cleanUsers.length === 0 || !cleanUsers.some((u) => u.role === 'admin')) {
      throw new Error('لا يمكن استرداد قائمة موظفين بدون حساب مدير واحد على الأقل');
    }
  }

  // Validate and normalize every operational table before touching the live database
  const seenDriverIds = new Set<string>();
  const cleanDrivers = rawDrivers.map((d, idx) => {
    const id = sanitizeOptionalString(d?.id, 120) || crypto.randomUUID();
    if (seenDriverIds.has(id)) {
      throw new Error(`معرّف سائق مكرر في النسخة الاحتياطية (السطر ${idx + 1})`);
    }
    seenDriverIds.add(id);
    const name = sanitizeOptionalString(d?.name, 200);
    if (!name) throw new Error(`اسم السائق مفقود في السطر ${idx + 1}`);
    return {
      id,
      name,
      phone: sanitizeOptionalString(d?.phone, 60),
      licenseNumber: sanitizeOptionalString(d?.licenseNumber ?? d?.license_number, 100),
      notes: sanitizeOptionalString(d?.notes, 1000),
      createdAt: toDate(d?.createdAt ?? d?.created_at),
    };
  });

  const seenVehicleIds = new Set<string>();
  const cleanVehicles = rawVehicles.map((v, idx) => {
    const id = sanitizeOptionalString(v?.id, 120) || crypto.randomUUID();
    if (seenVehicleIds.has(id)) {
      throw new Error(`معرّف مركبة مكرر في النسخة الاحتياطية (السطر ${idx + 1})`);
    }
    seenVehicleIds.add(id);
    const plateNumber = sanitizeOptionalString(v?.plateNumber ?? v?.plate_number, 100);
    if (!plateNumber) throw new Error(`رقم لوحة المركبة مفقود في السطر ${idx + 1}`);
    return {
      id,
      plateNumber,
      brand: sanitizeOptionalString(v?.brand, 100),
      type: sanitizeOptionalString(v?.type, 60) || 'tractor',
      layoutType: sanitizeOptionalString(v?.layoutType ?? v?.layout_type, 80) || 'tractor_4x2',
      driverId: sanitizeOptionalString(v?.driverId ?? v?.driver_id, 120),
      createdAt: toDate(v?.createdAt ?? v?.created_at),
    };
  });

  const seenTireIds = new Set<string>();
  const seenTireSerials = new Set<string>();
  const cleanTires = rawTires.map((t, idx) => {
    const id = sanitizeOptionalString(t?.id, 120) || crypto.randomUUID();
    if (seenTireIds.has(id)) {
      throw new Error(`معرّف عجلة مكرر في النسخة الاحتياطية (السطر ${idx + 1})`);
    }
    seenTireIds.add(id);
    const serialNumber = sanitizeOptionalString(t?.serialNumber ?? t?.serial_number, 120);
    if (!serialNumber) throw new Error(`الرقم التسلسلي للعجلة مفقود في السطر ${idx + 1}`);
    const serialKey = serialNumber.trim().toLowerCase();
    if (seenTireSerials.has(serialKey)) {
      throw new Error(`الرقم التسلسلي "${serialNumber}" مكرر في النسخة الاحتياطية ولا يمكن استعادة أرقام تسلسلية مكررة`);
    }
    seenTireSerials.add(serialKey);
    const rawStatus = sanitizeOptionalString(t?.status, 30) || 'stock';
    const rawCondition = sanitizeOptionalString(t?.condition, 30) || 'new';
    return {
      id,
      serialNumber,
      brand: sanitizeOptionalString(t?.brand, 120) || '',
      size: sanitizeOptionalString(t?.size, 120) || '',
      status: ALLOWED_TIRE_STATUSES.has(rawStatus) ? rawStatus : 'stock',
      condition: ALLOWED_TIRE_CONDITIONS.has(rawCondition) ? rawCondition : 'new',
      currentVehicleId: sanitizeOptionalString(t?.currentVehicleId ?? t?.current_vehicle_id, 120),
      currentPosition: toNullableInt(t?.currentPosition ?? t?.current_position),
      mileageAtInstall: toNullableInt(t?.mileageAtInstall ?? t?.mileage_at_install),
      scrapReason: sanitizeOptionalString(t?.scrapReason ?? t?.scrap_reason, 500),
      scrappedAt: toNullableDate(t?.scrappedAt ?? t?.scrapped_at),
      scrapImageUrl: sanitizeUploadUrl(t?.scrapImageUrl ?? t?.scrap_image_url, 'scrap'),
      receivingVoucherId: sanitizeOptionalString(t?.receivingVoucherId ?? t?.receiving_voucher_id, 120),
      createdAt: toDate(t?.createdAt ?? t?.created_at),
    };
  });

  const seenVoucherIds = new Set<string>();
  const seenVoucherNumbers = new Set<string>();
  const cleanVouchers = rawVouchers.map((v, idx) => {
    const id = sanitizeOptionalString(v?.id, 120) || crypto.randomUUID();
    const voucherNumber = sanitizeOptionalString(v?.voucherNumber ?? v?.voucher_number, 80);
    const supplierName = sanitizeOptionalString(v?.supplierName ?? v?.supplier_name, 200);
    if (!voucherNumber || !supplierName) {
      throw new Error(`بيانات وصل الاستلام ناقصة في السطر ${idx + 1}`);
    }
    if (seenVoucherIds.has(id) || seenVoucherNumbers.has(voucherNumber)) {
      throw new Error(`رقم وصل الاستلام مكرر في النسخة الاحتياطية: ${voucherNumber}`);
    }
    seenVoucherIds.add(id);
    seenVoucherNumbers.add(voucherNumber);
    return {
      id,
      voucherNumber,
      supplierName,
      supplierPhone: sanitizeOptionalString(v?.supplierPhone ?? v?.supplier_phone, 60),
      invoiceNumber: sanitizeOptionalString(v?.invoiceNumber ?? v?.invoice_number, 80),
      deliveredBy: sanitizeOptionalString(v?.deliveredBy ?? v?.delivered_by, 120),
      receivedDate: toDate(v?.receivedDate ?? v?.received_date),
      totalTires: Math.max(0, toNullableInt(v?.totalTires ?? v?.total_tires) ?? 0),
      receivedById: sanitizeOptionalString(v?.receivedById ?? v?.received_by_id, 120) || 'restored',
      receivedByName: sanitizeOptionalString(v?.receivedByName ?? v?.received_by_name, 200) || 'مدير النظام',
      receiptImageUrl: sanitizeUploadUrl(v?.receiptImageUrl ?? v?.receipt_image_url, 'voucher'),
      notes: sanitizeOptionalString(v?.notes, 1000),
      createdAt: toDate(v?.createdAt ?? v?.created_at),
    };
  });

  const seenVoucherItemIds = new Set<string>();
  const cleanVoucherItems = rawVoucherItems.map((it, idx) => {
    const id = sanitizeOptionalString(it?.id, 120) || crypto.randomUUID();
    if (seenVoucherItemIds.has(id)) {
      throw new Error(`معرّف عنصر وصل استلام مكرر في السطر ${idx + 1}`);
    }
    seenVoucherItemIds.add(id);
    const rawCondition = sanitizeOptionalString(it?.condition, 30) || 'new';
    return {
      id,
      voucherId: sanitizeOptionalString(it?.voucherId ?? it?.voucher_id, 120) || '',
      tireId: sanitizeOptionalString(it?.tireId ?? it?.tire_id, 120) || '',
      serialNumber: sanitizeOptionalString(it?.serialNumber ?? it?.serial_number, 120) || '',
      brand: sanitizeOptionalString(it?.brand, 120) || '',
      size: sanitizeOptionalString(it?.size, 120) || '',
      condition: ALLOWED_TIRE_CONDITIONS.has(rawCondition) ? rawCondition : 'new',
      createdAt: toDate(it?.createdAt ?? it?.created_at),
    };
  });

  const seenLogIds = new Set<string>();
  const cleanLogs = rawLogs.map((l, idx) => {
    const id = sanitizeOptionalString(l?.id, 120) || crypto.randomUUID();
    if (seenLogIds.has(id)) {
      throw new Error(`معرّف سجل عمليات مكرر في السطر ${idx + 1}`);
    }
    seenLogIds.add(id);
    const rawAction = sanitizeOptionalString(l?.action, 30) || 'update';
    return {
      id,
      vehicleId: sanitizeOptionalString(l?.vehicleId ?? l?.vehicle_id, 120),
      positionIndex: toNullableInt(l?.positionIndex ?? l?.position_index) ?? 0,
      tireId: sanitizeOptionalString(l?.tireId ?? l?.tire_id, 120),
      tireSerialNumber: sanitizeOptionalString(l?.tireSerialNumber ?? l?.tire_serial_number, 120),
      action: ALLOWED_LOG_ACTIONS.has(rawAction) ? rawAction : 'update',
      techId: sanitizeOptionalString(l?.techId ?? l?.tech_id, 120) || 'restored',
      techName: sanitizeOptionalString(l?.techName ?? l?.tech_name, 200) || 'مدير النظام',
      driverId: sanitizeOptionalString(l?.driverId ?? l?.driver_id, 120),
      driverName: sanitizeOptionalString(l?.driverName ?? l?.driver_name, 200),
      timestamp: toDate(l?.timestamp),
      notes: sanitizeOptionalString(l?.notes, 1000),
      createdAt: toDate(l?.createdAt ?? l?.created_at),
    };
  });

  // Validate all embedded images BEFORE touching DB or disk
  const validatedUploads: Array<{ filename: string; buffer: Buffer }> = [];
  for (const item of rawUploads) {
    const filename = String(item?.filename || '').trim();
    const match = SAFE_UPLOAD_FILENAME_REGEX.exec(filename);
    if (!match) continue;
    const base64 = typeof item?.base64 === 'string' ? item.base64.replace(/\s+/g, '') : '';
    if (!base64) continue;
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) continue;
    const detectedExt = detectImageExtensionFromMagicBytes(buffer);
    if (!detectedExt || detectedExt !== match[2]) continue;
    validatedUploads.push({ filename, buffer });
  }

  // Fetch the acting admin before touching DB so we can protect their session & privileges
  const db = getDb();
  let currentAdminRow: typeof users.$inferSelect | null = null;
  if (options.currentAdminUid) {
    const existingAdminRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, options.currentAdminUid))
      .limit(1);
    currentAdminRow = existingAdminRows[0] || null;
  }

  let preservedCurrentAdmin = false;
  let activeAdminUser: RestoredAdminUser | null = null;

  if (hasUsersSection) {
    if (currentAdminRow) {
      const adminEmail = currentAdminRow.email.trim().toLowerCase();
      const adminUsername = currentAdminRow.username
        ? currentAdminRow.username.trim().toLowerCase()
        : null;

      const matchedAdmin = cleanUsers.find(
        (u) =>
          u.uid === currentAdminRow!.uid ||
          u.email === adminEmail ||
          (adminUsername !== null && u.username === adminUsername)
      );

      if (matchedAdmin) {
        // Ensure acting admin keeps admin role & workshop access so they never get locked out
        matchedAdmin.role = 'admin';
        if (matchedAdmin.allowedSystems !== 'both' && matchedAdmin.allowedSystems !== 'tires') {
          matchedAdmin.allowedSystems = 'both';
        }
        if (!matchedAdmin.passwordHash && currentAdminRow.passwordHash) {
          matchedAdmin.passwordHash = currentAdminRow.passwordHash;
        }
        activeAdminUser = {
          uid: matchedAdmin.uid,
          username: matchedAdmin.username,
          name: matchedAdmin.name,
          email: matchedAdmin.email,
          role: matchedAdmin.role,
          allowedSystems: matchedAdmin.allowedSystems,
          createdAt: matchedAdmin.createdAt.toISOString(),
        };
      } else {
        // Acting admin does not exist in backup -> preserve them alongside imported users
        const safeAdminRow = {
          uid: currentAdminRow.uid,
          username: adminUsername && !seenUsernames.has(adminUsername) ? adminUsername : null,
          email: adminEmail,
          name: currentAdminRow.name,
          role: 'admin',
          allowedSystems: ALLOWED_USER_SYSTEMS.has(currentAdminRow.allowedSystems || 'both')
            ? currentAdminRow.allowedSystems || 'both'
            : 'both',
          passwordHash: currentAdminRow.passwordHash ?? null,
          createdAt: toDate(currentAdminRow.createdAt),
        };
        cleanUsers.push(safeAdminRow);
        preservedCurrentAdmin = true;
        activeAdminUser = {
          uid: safeAdminRow.uid,
          username: safeAdminRow.username,
          name: safeAdminRow.name,
          email: safeAdminRow.email,
          role: safeAdminRow.role,
          allowedSystems: safeAdminRow.allowedSystems,
          createdAt: safeAdminRow.createdAt.toISOString(),
        };
      }
    }
  } else if (currentAdminRow) {
    activeAdminUser = {
      uid: currentAdminRow.uid,
      username: currentAdminRow.username ?? null,
      name: currentAdminRow.name,
      email: currentAdminRow.email,
      role: currentAdminRow.role,
      allowedSystems: currentAdminRow.allowedSystems || 'both',
      createdAt: toDate(currentAdminRow.createdAt).toISOString(),
    };
  }

  // Always create an automatic pre-restore safety snapshot first (includes current users)
  const safetySnapshot = await saveServerSnapshot(restoredBy, {
    prefix: 'pre_restore',
    includeImages: true,
  });

  // Atomically replace workshop tables (and users when present) inside a single transaction
  await db.transaction(async (tx) => {
    await tx.delete(logs);
    await tx.delete(receivingVoucherItems);
    await tx.delete(receivingVouchers);
    await tx.delete(tires);
    await tx.delete(vehicles);
    await tx.delete(drivers);

    if (hasUsersSection) {
      await tx.delete(users);
      await insertInChunks(tx, users, cleanUsers);
    }

    await insertInChunks(tx, drivers, cleanDrivers);
    await insertInChunks(tx, vehicles, cleanVehicles);
    await insertInChunks(tx, tires, cleanTires);
    await insertInChunks(tx, receivingVouchers, cleanVouchers);
    await insertInChunks(tx, receivingVoucherItems, cleanVoucherItems);
    await insertInChunks(tx, logs, cleanLogs);
  });

  // Write validated image files safely inside UPLOADS_DIR
  if (validatedUploads.length > 0) {
    await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
    for (const file of validatedUploads) {
      const targetPath = path.resolve(UPLOADS_DIR, file.filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) continue;
      await fs.promises.writeFile(targetPath, file.buffer);
    }
  }

  return {
    counts: {
      users: hasUsersSection ? cleanUsers.length : 0,
      drivers: cleanDrivers.length,
      vehicles: cleanVehicles.length,
      tires: cleanTires.length,
      receivingVouchers: cleanVouchers.length,
      receivingVoucherItems: cleanVoucherItems.length,
      logs: cleanLogs.length,
      uploads: validatedUploads.length,
    },
    usersRestored: hasUsersSection,
    preservedCurrentAdmin,
    activeAdminUser,
    safetySnapshot,
  };
}
