import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { EventEmitter } from 'events';
import dotenv from 'dotenv';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { requireAuth, signAuthToken, AuthRequest } from './src/middleware/auth.ts';
import { executeDbQuery, RepositoryValidationError, TableName } from './src/db/repository.ts';
import {
  createNewDatabase,
  ensureLocalPostgresSchema,
  getActiveDbName,
  getDb,
} from './src/db/index.ts';
import {
  formatTirePosition,
  getLayoutTireCount,
  isSparePosition,
  isValidVehiclePosition,
  VEHICLE_LAYOUTS,
} from './src/constants/vehicleLayouts.ts';
import { MAX_SCRAP_IMAGES, parseImageUrls, serializeImageUrls } from './src/lib/imageUrls.ts';
import {
  drivers,
  logs,
  receivingVoucherItems,
  receivingVouchers,
  stores,
  tires,
  users,
  vehicles,
} from './src/db/schema.ts';
import {
  getUserByEmail,
  getUserByLoginIdentifier,
  hashPassword,
  verifyPassword,
} from './src/db/users.ts';
import {
  createBackupPayload,
  deleteServerSnapshot,
  getLiveBackupSummary,
  listSavedSnapshots,
  resolveSnapshotPath,
  restoreFromBackupPayload,
  saveServerSnapshot,
} from './src/db/backup.ts';

dotenv.config();

const app = express();
const PORT = 3000;
const dbEventEmitter = new EventEmitter();

app.use('/api/admin/backup/restore', express.json({ limit: '50mb' }));
app.use(express.json({ limit: '10mb' }));

// ==========================================
// REAL-TIME CHANGE NOTIFICATION STREAM (SSE)
// ==========================================
app.get('/api/db/stream', (_req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const handleUpdate = (data: { table: string; event: string }) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  dbEventEmitter.on('db_changes', handleUpdate);

  _req.on('close', () => {
    dbEventEmitter.off('db_changes', handleUpdate);
  });
});

// ==========================================
// FIRST-RUN SETUP WIZARD ROUTES
// ==========================================
app.get('/api/setup/status', async (_req, res) => {
  try {
    const db = getDb();
    const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
    const existingStores = await db.select().from(stores).limit(1);

    const needsSetup = existingUsers.length === 0 && existingStores.length === 0;
    const store = existingStores[0] || null;

    return res.json({
      needsSetup,
      dbName: store?.dbName || getActiveDbName(),
      storeName: store?.name || null,
      storeLocation: store?.location || null,
    });
  } catch (error: any) {
    console.error('Setup status error:', error);
    return res.status(500).json({ error: 'فشل التحقق من حالة التثبيت' });
  }
});

app.post('/api/setup/initialize', async (req, res) => {
  try {
    const currentDb = getDb();
    const existingUsers = await currentDb.select({ id: users.id }).from(users).limit(1);
    const existingStores = await currentDb.select({ id: stores.id }).from(stores).limit(1);

    if (existingUsers.length > 0 || existingStores.length > 0) {
      return res.status(409).json({ error: 'النظام مثبت ومهيأ بالفعل' });
    }

    const {
      storeName,
      storeLocation,
      dbName,
      username = 'admin',
      email,
      password = 'admin',
      fullName,
    } = req.body || {};

    if (!storeName || !String(storeName).trim()) {
      return res.status(400).json({ error: 'يرجى إدخال اسم المخزن الجديد' });
    }

    const cleanUsername = String(username || 'admin').trim().toLowerCase() || 'admin';
    const cleanPassword = String(password || 'admin');
    const cleanEmail = String(email || `${cleanUsername}@workshop.local`).trim().toLowerCase();
    const cleanFullName = String(fullName || 'مدير النظام').trim();
    const cleanStoreName = String(storeName).trim();
    const cleanLocation = storeLocation ? String(storeLocation).trim() : null;

    // Create a brand-new local PostgreSQL database and initialize schema
    const createdDbName = await createNewDatabase(String(dbName || cleanStoreName));
    const db = getDb();

    // Insert store record
    const [createdStore] = await db
      .insert(stores)
      .values({
        name: cleanStoreName,
        location: cleanLocation,
        dbName: createdDbName,
      })
      .returning();

    // Create default admin user
    const uid = crypto.randomUUID();
    const [createdUser] = await db
      .insert(users)
      .values({
        uid,
        username: cleanUsername,
        email: cleanEmail,
        name: cleanFullName,
        role: 'admin',
        passwordHash: hashPassword(cleanPassword),
      })
      .returning();

    const token = signAuthToken({ id: createdUser.uid, email: createdUser.email });

    return res.json({
      success: true,
      store: createdStore,
      dbName: createdDbName,
      session: {
        access_token: token,
        token_type: 'bearer',
        user: {
          id: createdUser.uid,
          email: createdUser.email,
          username: createdUser.username,
          user_metadata: { name: createdUser.name, role: createdUser.role },
        },
      },
      profile: {
        uid: createdUser.uid,
        username: createdUser.username,
        name: createdUser.name,
        email: createdUser.email,
        role: createdUser.role,
        allowedSystems: createdUser.allowedSystems || 'both',
        createdAt: createdUser.createdAt instanceof Date ? createdUser.createdAt.toISOString() : createdUser.createdAt,
      },
    });
  } catch (error: any) {
    console.error('Setup initialization error:', error);
    return res.status(500).json({ error: error.message || 'فشل إنشاء قاعدة البيانات والمخزن' });
  }
});

// ==========================================
// LOCAL AUTHENTICATION ROUTES
// ==========================================
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, identifier, password } = req.body;
    const loginId = String(identifier || email || '').trim();
    if (!loginId || !password) {
      return res.status(400).json({ error: 'يرجى إدخال اسم المستخدم أو البريد الإلكتروني وكلمة المرور' });
    }

    const userRow = await getUserByLoginIdentifier(loginId);
    if (!userRow || !verifyPassword(String(password), userRow.passwordHash)) {
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const token = signAuthToken({ id: userRow.uid, email: userRow.email });
    const profile = {
      uid: userRow.uid,
      username: userRow.username,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      allowedSystems: userRow.allowedSystems || 'both',
      createdAt: userRow.createdAt instanceof Date ? userRow.createdAt.toISOString() : userRow.createdAt,
    };

    return res.json({
      session: {
        access_token: token,
        token_type: 'bearer',
        user: {
          id: userRow.uid,
          email: userRow.email,
          username: userRow.username,
          user_metadata: { name: userRow.name, role: userRow.role },
        },
      },
      user: {
        id: userRow.uid,
        email: userRow.email,
        username: userRow.username,
        user_metadata: { name: userRow.name, role: userRow.role },
      },
      profile,
      error: null,
    });
  } catch (error: any) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'حدث خطأ أثناء تسجيل الدخول' });
  }
});

app.post('/api/auth/signup', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'صلاحيات غير كافية لإضافة مستخدمين' });
    }

    const { email, password, options } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !password) {
      return res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'يجب أن تكون كلمة المرور 6 أحرف على الأقل' });
    }

    const ALLOWED_ROLES = new Set(['admin', 'tech', 'maintenance_manager']);
    const ALLOWED_SYSTEMS = new Set(['both', 'tires', 'maintenance']);
    const requestedRole = String(options?.data?.role || 'tech');
    if (!ALLOWED_ROLES.has(requestedRole)) {
      return res.status(400).json({ error: 'الصلاحية المحددة غير صالحة' });
    }
    const requestedSystems = String(options?.data?.allowedSystems || 'both');
    if (!ALLOWED_SYSTEMS.has(requestedSystems)) {
      return res.status(400).json({ error: 'الأنظمة المسموح بها غير صالحة' });
    }

    const existing = await getUserByEmail(normalizedEmail);
    if (existing) {
      return res.status(400).json({ error: 'البريد الإلكتروني مسجل بالفعل' });
    }

    const uid = crypto.randomUUID();
    const metaName = options?.data?.name || normalizedEmail.split('@')[0];
    const metaRole = requestedRole;
    const passwordHash = hashPassword(String(password));
    const db = getDb();

    const inserted = await db
      .insert(users)
      .values({
        uid,
        username: null,
        email: normalizedEmail,
        name: String(metaName),
        role: String(metaRole),
        allowedSystems: requestedSystems,
        passwordHash,
      })
      .returning();

    dbEventEmitter.emit('db_changes', { table: 'profiles', event: 'INSERT' });
    dbEventEmitter.emit('db_changes', { table: 'users', event: 'INSERT' });

    const created = inserted[0];
    return res.json({
      data: {
        user: {
          id: created.uid,
          email: created.email,
          user_metadata: { name: created.name, role: created.role },
        },
      },
      error: null,
    });
  } catch (error: any) {
    console.error('Signup error:', error);
    return res.status(500).json({ error: error.message || 'فشل إنشاء الحساب' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser) {
      return res.status(404).json({ error: 'User profile not found' });
    }
    return res.json({
      profile: {
        uid: req.dbUser.uid,
        username: req.dbUser.username,
        name: req.dbUser.name,
        email: req.dbUser.email,
        role: req.dbUser.role,
        allowedSystems: req.dbUser.allowedSystems || 'both',
        createdAt: req.dbUser.createdAt instanceof Date ? req.dbUser.createdAt.toISOString() : req.dbUser.createdAt,
      },
    });
  } catch (error: any) {
    console.error('Failed to load user profile:', error);
    return res.status(500).json({ error: error.message || 'Failed to load profile' });
  }
});

app.post('/api/auth/update', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.id;
    const { data: metaData, password } = req.body;
    if (!uid) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const updates: Record<string, any> = {};
    if (metaData?.name) {
      updates.name = String(metaData.name);
    }
    if (password) {
      updates.passwordHash = hashPassword(String(password));
    }

    if (Object.keys(updates).length > 0) {
      const db = getDb();
      await db.update(users).set(updates).where(eq(users.uid, uid));
      dbEventEmitter.emit('db_changes', { table: 'profiles', event: 'UPDATE' });
    }

    return res.json({ error: null });
  } catch (error: any) {
    console.error('Failed to update user profile:', error);
    return res.status(500).json({ error: error.message || 'Failed to update profile' });
  }
});

// ==========================================
// ADMIN BACKUP & RESTORE ROUTES
// ==========================================
app.get('/api/admin/backup/summary', requireAuth, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  try {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'صلاحيات المدير مطلوبة للوصول إلى النسخ الاحتياطي' });
    }
    const summary = await getLiveBackupSummary();
    return res.json({ data: summary, error: null });
  } catch (error: any) {
    console.error('Backup summary error:', error);
    return res.status(500).json({ error: 'تعذر تحميل ملخص النسخ الاحتياطي' });
  }
});

app.get('/api/admin/backup/export', requireAuth, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  try {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'صلاحيات المدير مطلوبة لتنزيل نسخة احتياطية' });
    }
    const includeImages = req.query.includeImages !== '0' && req.query.includeImages !== 'false';
    const exportedBy = req.dbUser.name || req.dbUser.email || 'مدير النظام';
    const payload = await createBackupPayload(exportedBy, { includeImages });

    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const downloadName = `tire-workshop-backup-${stamp}.json`;

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(JSON.stringify(payload, null, 2));
  } catch (error: any) {
    console.error('Backup export error:', error);
    return res.status(500).json({ error: 'فشل إنشاء ملف النسخة الاحتياطية' });
  }
});

app.post('/api/admin/backup/snapshot', requireAuth, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  try {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'صلاحيات المدير مطلوبة لإنشاء نسخة محفوظة على الخادم' });
    }
    const includeImages = req.body?.includeImages !== false;
    const exportedBy = req.dbUser.name || req.dbUser.email || 'مدير النظام';
    const snapshot = await saveServerSnapshot(exportedBy, {
      prefix: 'manual',
      includeImages,
    });
    const snapshots = await listSavedSnapshots();
    return res.status(201).json({ data: { snapshot, snapshots }, error: null });
  } catch (error: any) {
    console.error('Backup snapshot error:', error);
    return res.status(500).json({ error: 'فشل حفظ النسخة الاحتياطية على الخادم' });
  }
});

app.get('/api/admin/backup/snapshots/:filename', requireAuth, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  try {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'صلاحيات المدير مطلوبة لتنزيل النسخة المحفوظة' });
    }
    const filename = String(req.params.filename || '').trim();
    const filePath = resolveSnapshotPath(filename);
    if (!filePath) {
      return res.status(404).json({ error: 'ملف النسخة الاحتياطية غير موجود' });
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(filePath);
  } catch (error: any) {
    console.error('Download snapshot error:', error);
    return res.status(500).json({ error: 'فشل تنزيل النسخة المحفوظة' });
  }
});

app.delete('/api/admin/backup/snapshots/:filename', requireAuth, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  try {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'صلاحيات المدير مطلوبة لحذف النسخة المحفوظة' });
    }
    const filename = String(req.params.filename || '').trim();
    const deleted = await deleteServerSnapshot(filename);
    if (!deleted) {
      return res.status(404).json({ error: 'ملف النسخة الاحتياطية غير موجود' });
    }
    const snapshots = await listSavedSnapshots();
    return res.json({ data: { snapshots }, error: null });
  } catch (error: any) {
    console.error('Delete snapshot error:', error);
    return res.status(500).json({ error: 'فشل حذف النسخة المحفوظة' });
  }
});

app.post('/api/admin/backup/restore', requireAuth, async (req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  try {
    if (req.dbUser?.role !== 'admin') {
      return res.status(403).json({ error: 'صلاحيات المدير مطلوبة لاسترداد النسخة الاحتياطية' });
    }

    const { backup, snapshotFilename } = req.body || {};
    let payloadToRestore: unknown = backup;

    if (!payloadToRestore && typeof snapshotFilename === 'string' && snapshotFilename.trim()) {
      const snapshotPath = resolveSnapshotPath(snapshotFilename.trim());
      if (!snapshotPath) {
        return res.status(404).json({ error: 'النسخة الاحتياطية المحددة غير موجودة على الخادم' });
      }
      const rawText = await fs.promises.readFile(snapshotPath, 'utf8');
      payloadToRestore = JSON.parse(rawText);
    }

    if (!payloadToRestore) {
      return res.status(400).json({ error: 'يرجى تحديد ملف نسخة احتياطية صالح للاسترداد' });
    }

    const restoredBy = req.dbUser.name || req.dbUser.email || 'مدير النظام';
    const result = await restoreFromBackupPayload(payloadToRestore, restoredBy, {
      currentAdminUid: req.dbUser.uid,
    });

    // Notify all open clients to refresh live data (including users & profiles when restored)
    const tablesToNotify = [
      'drivers',
      'vehicles',
      'tires',
      'receiving_vouchers',
      'receiving_voucher_items',
      'logs',
    ];
    if (result.usersRestored) {
      tablesToNotify.push('users', 'profiles');
    }
    for (const table of tablesToNotify) {
      dbEventEmitter.emit('db_changes', { table, event: 'RESTORE' });
    }

    // Issue a refreshed session token & profile for the acting admin so their session stays seamless
    let updatedSession: any = null;
    let updatedProfile: any = null;
    if (result.usersRestored && result.activeAdminUser) {
      const refreshedToken = signAuthToken({
        id: result.activeAdminUser.uid,
        email: result.activeAdminUser.email,
      });
      updatedSession = {
        access_token: refreshedToken,
        token_type: 'bearer',
        user: {
          id: result.activeAdminUser.uid,
          email: result.activeAdminUser.email,
          username: result.activeAdminUser.username,
          user_metadata: {
            name: result.activeAdminUser.name,
            role: result.activeAdminUser.role,
          },
        },
      };
      updatedProfile = {
        uid: result.activeAdminUser.uid,
        username: result.activeAdminUser.username,
        name: result.activeAdminUser.name,
        email: result.activeAdminUser.email,
        role: result.activeAdminUser.role,
        allowedSystems: result.activeAdminUser.allowedSystems,
        createdAt: result.activeAdminUser.createdAt,
      };
    }

    const summary = await getLiveBackupSummary();
    return res.json({
      data: {
        restoredCounts: result.counts,
        usersRestored: result.usersRestored,
        preservedCurrentAdmin: result.preservedCurrentAdmin,
        safetySnapshot: result.safetySnapshot,
        summary,
        ...(updatedSession ? { session: updatedSession, profile: updatedProfile } : {}),
      },
      error: null,
    });
  } catch (error: any) {
    console.error('Backup restore error:', error);
    return res.status(400).json({
      error: error?.message || 'فشل استرداد النسخة الاحتياطية، تم الحفاظ على البيانات الحالية دون تغيير',
    });
  }
});

// ==========================================
// IMAGE UPLOADS (VOUCHER & SCRAP TIRE PHOTOS)
// ==========================================
const ALLOWED_TIRE_CONDITIONS = new Set(['new', 'used', 'worn', 'damaged']);
const RECEIVING_ROLES = new Set(['admin', 'tech', 'maintenance_manager']);
const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_UPLOAD_CATEGORIES = new Set(['voucher', 'scrap']);
const DATA_URL_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/;
const SAFE_UPLOAD_FILENAME_REGEX = /^(voucher|scrap)_[a-f0-9-]{36}\.(jpg|png|webp)$/;
const SAFE_UPLOAD_URL_REGEX = /^\/api\/uploads\/(voucher|scrap)_[a-f0-9-]{36}\.(jpg|png|webp)$/;

function validateUploadUrl(value: unknown, expectedCategory: 'voucher' | 'scrap'): { valid: boolean; url: string | null } {
  if (value === null || value === undefined || value === '') {
    return { valid: true, url: null };
  }

  if (expectedCategory === 'scrap') {
    const urls = parseImageUrls(value);
    if (urls.length === 0) {
      return { valid: true, url: null };
    }
    if (urls.length > MAX_SCRAP_IMAGES) {
      return { valid: false, url: null };
    }
    const validated: string[] = [];
    for (const candidate of urls) {
      const match = SAFE_UPLOAD_URL_REGEX.exec(candidate);
      if (!match || match[1] !== 'scrap') {
        return { valid: false, url: null };
      }
      validated.push(candidate);
    }
    return { valid: true, url: serializeImageUrls(validated) };
  }

  const trimmed = String(value).trim();
  if (!trimmed) {
    return { valid: true, url: null };
  }
  const match = SAFE_UPLOAD_URL_REGEX.exec(trimmed);
  if (!match || match[1] !== expectedCategory) {
    return { valid: false, url: null };
  }
  return { valid: true, url: trimmed };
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

app.post('/api/uploads', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || !RECEIVING_ROLES.has(req.dbUser.role)) {
      return res.status(403).json({ error: 'صلاحيات غير كافية لرفع الصور' });
    }

    const { imageDataUrl, category } = req.body || {};
    const cleanCategory = String(category || '').trim();
    if (!ALLOWED_UPLOAD_CATEGORIES.has(cleanCategory)) {
      return res.status(400).json({ error: 'تصنيف الصورة غير صالح' });
    }

    if (typeof imageDataUrl !== 'string' || !imageDataUrl) {
      return res.status(400).json({ error: 'لم يتم إرسال بيانات الصورة' });
    }

    const match = DATA_URL_IMAGE_REGEX.exec(imageDataUrl.trim());
    if (!match) {
      return res.status(400).json({ error: 'صيغة الصورة غير مدعومة. يرجى رفع صورة بصيغة JPG أو PNG أو WebP' });
    }

    const base64Body = match[2].replace(/\s+/g, '');
    const buffer = Buffer.from(base64Body, 'base64');
    if (buffer.length === 0) {
      return res.status(400).json({ error: 'ملف الصورة فارغ أو تالف' });
    }
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ error: 'حجم الصورة يتجاوز الحد الأقصى المسموح به (5 ميجابايت)' });
    }

    const detectedExt = detectImageExtensionFromMagicBytes(buffer);
    if (!detectedExt) {
      return res.status(400).json({ error: 'محتوى الملف لا يطابق صورة صالحة (JPG / PNG / WebP)' });
    }

    await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
    const safeFilename = `${cleanCategory}_${crypto.randomUUID()}.${detectedExt}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeFilename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ error: 'مسار حفظ الصورة غير صالح' });
    }

    await fs.promises.writeFile(targetPath, buffer);
    return res.status(201).json({
      url: `/api/uploads/${safeFilename}`,
      error: null,
    });
  } catch (error: any) {
    console.error('Image upload failed:', error);
    return res.status(500).json({ error: 'فشل رفع الصورة، يرجى المحاولة مرة أخرى' });
  }
});

app.get('/api/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '').trim();
  const match = SAFE_UPLOAD_FILENAME_REGEX.exec(filename);
  if (!match) {
    return res.status(400).json({ error: 'اسم الملف غير صالح' });
  }

  const filePath = path.resolve(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'الصورة غير موجودة' });
  }

  const ext = match[2];
  const contentType =
    ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'");
  res.setHeader('Cache-Control', 'private, max-age=86400');
  return res.sendFile(filePath);
});

// ==========================================
// RECEIVING VOUCHERS (SHIPMENT RECEIPTS) API
// ==========================================

app.get('/api/receiving-vouchers', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const db = getDb();
    const [voucherRows, itemRows, tireRows] = await Promise.all([
      db
        .select()
        .from(receivingVouchers)
        .orderBy(desc(receivingVouchers.receivedDate), desc(receivingVouchers.createdAt)),
      db.select().from(receivingVoucherItems),
      db
        .select({
          id: tires.id,
          status: tires.status,
          currentVehicleId: tires.currentVehicleId,
        })
        .from(tires),
    ]);

    const tireStatusMap = new Map(
      tireRows.map((t) => [t.id, { status: t.status, currentVehicleId: t.currentVehicleId }])
    );

    const itemsByVoucher = new Map<string, any[]>();
    for (const item of itemRows) {
      const liveTire = tireStatusMap.get(item.tireId);
      const serializedItem = {
        ...item,
        currentStatus: liveTire?.status ?? null,
        currentVehicleId: liveTire?.currentVehicleId ?? null,
        createdAt: item.createdAt instanceof Date ? item.createdAt.toISOString() : item.createdAt,
      };
      const list = itemsByVoucher.get(item.voucherId) || [];
      list.push(serializedItem);
      itemsByVoucher.set(item.voucherId, list);
    }

    const vouchers = voucherRows.map((v) => ({
      ...v,
      receivedDate: v.receivedDate instanceof Date ? v.receivedDate.toISOString() : v.receivedDate,
      createdAt: v.createdAt instanceof Date ? v.createdAt.toISOString() : v.createdAt,
      items: itemsByVoucher.get(v.id) || [],
    }));

    return res.json({ data: vouchers, error: null });
  } catch (error: any) {
    console.error('Failed to fetch receiving vouchers:', error);
    return res.status(500).json({ data: null, error: 'فشل تحميل سجل الاستلام' });
  }
});

app.post('/api/receiving-vouchers', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || !RECEIVING_ROLES.has(req.dbUser.role)) {
      return res.status(403).json({ error: 'صلاحيات غير كافية لإنشاء وصل استلام' });
    }

    const {
      voucherNumber,
      supplierName,
      supplierPhone,
      invoiceNumber,
      deliveredBy,
      receivedDate,
      receiptImageUrl,
      notes,
      items,
    } = req.body || {};

    const receiptImgCheck = validateUploadUrl(receiptImageUrl, 'voucher');
    if (!receiptImgCheck.valid) {
      return res.status(400).json({ error: 'رابط صورة الوصل غير صالح' });
    }

    const cleanSupplierName = String(supplierName || '').trim().slice(0, 200);
    if (!cleanSupplierName) {
      return res.status(400).json({ error: 'يرجى إدخال اسم المورد أو الجهة المجهزة' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'يجب إضافة عجلة واحدة على الأقل في وصل الاستلام' });
    }
    if (items.length > 500) {
      return res.status(400).json({ error: 'الحد الأقصى هو 500 عجلة في وصل الاستلام الواحد' });
    }

    const parsedDate = receivedDate ? new Date(String(receivedDate)) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'تاريخ الاستلام غير صالح' });
    }

    const nowStamp = new Date();
    const fallbackVoucherNo = `RCV-${nowStamp.getFullYear()}${String(nowStamp.getMonth() + 1).padStart(2, '0')}${String(
      nowStamp.getDate()
    ).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const cleanVoucherNumber = (String(voucherNumber || '').trim() || fallbackVoucherNo).slice(0, 80);
    const cleanSupplierPhone = supplierPhone ? String(supplierPhone).trim().slice(0, 60) : null;
    const cleanInvoiceNumber = invoiceNumber ? String(invoiceNumber).trim().slice(0, 80) : null;
    const cleanDeliveredBy = deliveredBy ? String(deliveredBy).trim().slice(0, 120) : null;
    const cleanNotes = notes ? String(notes).trim().slice(0, 1000) : null;

    const normalizedItems: Array<{
      serialNumber: string;
      brand: string;
      size: string;
      condition: string;
    }> = [];
    const seenSerials = new Set<string>();

    for (let i = 0; i < items.length; i++) {
      const raw = items[i] || {};
      const serialNumber = String(raw.serialNumber || '').trim().slice(0, 100);
      const brand = String(raw.brand || '').trim().slice(0, 100);
      const size = String(raw.size || '').trim().slice(0, 100);
      const condition = String(raw.condition || 'new').trim();

      if (!serialNumber) {
        return res.status(400).json({ error: `الرقم التسلسلي مفقود في السطر رقم ${i + 1}` });
      }
      if (!brand) {
        return res.status(400).json({ error: `الماركة مفقودة للعجلة ${serialNumber}` });
      }
      if (!size) {
        return res.status(400).json({ error: `المقاس مفقود للعجلة ${serialNumber}` });
      }
      if (!ALLOWED_TIRE_CONDITIONS.has(condition)) {
        return res.status(400).json({ error: `حالة العجلة غير صالحة في السطر رقم ${i + 1}` });
      }

      const lowerSerial = serialNumber.toLowerCase();
      if (seenSerials.has(lowerSerial)) {
        return res.status(400).json({
          error: `الرقم التسلسلي "${serialNumber}" مكرر داخل نفس وصل الاستلام`,
        });
      }
      seenSerials.add(lowerSerial);

      normalizedItems.push({ serialNumber, brand, size, condition });
    }

    const db = getDb();

    const existingVoucher = await db
      .select({ id: receivingVouchers.id })
      .from(receivingVouchers)
      .where(eq(receivingVouchers.voucherNumber, cleanVoucherNumber))
      .limit(1);

    if (existingVoucher.length > 0) {
      return res.status(409).json({
        error: `رقم الوصل "${cleanVoucherNumber}" مسجل مسبقاً، يرجى اختيار رقم آخر`,
      });
    }

    const existingTires = await db
      .select({ serialNumber: tires.serialNumber, status: tires.status })
      .from(tires);
    const existingSerialStatusMap = new Map<string, string>();
    for (const t of existingTires) {
      const key = String(t.serialNumber || '').trim().toLowerCase();
      if (key) existingSerialStatusMap.set(key, t.status);
    }
    const conflictingSerials = normalizedItems
      .filter((item) => existingSerialStatusMap.has(item.serialNumber.toLowerCase()))
      .map((item) => {
        const st = existingSerialStatusMap.get(item.serialNumber.toLowerCase());
        const stAr = st === 'mounted' ? 'مركب على مركبة' : st === 'scrap' ? 'في سجل الإتلاف' : 'في المخزن';
        return `${item.serialNumber} (${stAr})`;
      });

    if (conflictingSerials.length > 0) {
      const preview = conflictingSerials.slice(0, 5).join('، ');
      const suffix = conflictingSerials.length > 5 ? ` (+${conflictingSerials.length - 5} أخرى)` : '';
      return res.status(409).json({
        error: `لا يمكن تكرار الأرقام التسلسلية — مسجلة مسبقاً في قاعدة البيانات: ${preview}${suffix}`,
      });
    }

    const voucherId = crypto.randomUUID();
    const receivedById = req.dbUser.uid;
    const receivedByName = req.dbUser.name || req.dbUser.email;

    const preparedTires = normalizedItems.map((item) => ({
      id: crypto.randomUUID(),
      serialNumber: item.serialNumber,
      brand: item.brand,
      size: item.size,
      status: 'stock',
      condition: item.condition,
      currentVehicleId: null,
      currentPosition: null,
      mileageAtInstall: null,
      scrapReason: null,
      scrappedAt: null,
      receivingVoucherId: voucherId,
      createdAt: parsedDate,
    }));

    const preparedVoucherItems = preparedTires.map((tire) => ({
      id: crypto.randomUUID(),
      voucherId,
      tireId: tire.id,
      serialNumber: tire.serialNumber,
      brand: tire.brand,
      size: tire.size,
      condition: tire.condition,
      createdAt: parsedDate,
    }));

    const preparedLogs = preparedTires.map((tire) => ({
      id: crypto.randomUUID(),
      vehicleId: null,
      positionIndex: 0,
      tireId: tire.id,
      tireSerialNumber: tire.serialNumber,
      action: 'add',
      techId: receivedById,
      techName: receivedByName,
      driverId: null,
      driverName: cleanDeliveredBy,
      timestamp: parsedDate,
      notes: `استلام شحنة عجلات — وصل رقم ${cleanVoucherNumber} — المورد: ${cleanSupplierName}`,
      createdAt: parsedDate,
    }));

    const createdVoucher = await db.transaction(async (tx) => {
      const [insertedVoucher] = await tx
        .insert(receivingVouchers)
        .values({
          id: voucherId,
          voucherNumber: cleanVoucherNumber,
          supplierName: cleanSupplierName,
          supplierPhone: cleanSupplierPhone,
          invoiceNumber: cleanInvoiceNumber,
          deliveredBy: cleanDeliveredBy,
          receivedDate: parsedDate,
          totalTires: preparedTires.length,
          receivedById,
          receivedByName,
          receiptImageUrl: receiptImgCheck.url,
          notes: cleanNotes,
          createdAt: nowStamp,
        })
        .returning();

      await tx.insert(tires).values(preparedTires);
      await tx.insert(receivingVoucherItems).values(preparedVoucherItems);
      await tx.insert(logs).values(preparedLogs);

      return insertedVoucher;
    });

    dbEventEmitter.emit('db_changes', { table: 'receiving_vouchers', event: 'INSERT' });
    dbEventEmitter.emit('db_changes', { table: 'receiving_voucher_items', event: 'INSERT' });
    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'INSERT' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });

    return res.status(201).json({
      data: {
        ...createdVoucher,
        receivedDate:
          createdVoucher.receivedDate instanceof Date
            ? createdVoucher.receivedDate.toISOString()
            : createdVoucher.receivedDate,
        createdAt:
          createdVoucher.createdAt instanceof Date
            ? createdVoucher.createdAt.toISOString()
            : createdVoucher.createdAt,
        items: preparedVoucherItems.map((item) => ({
          ...item,
          currentStatus: 'stock',
          currentVehicleId: null,
          createdAt: item.createdAt.toISOString(),
        })),
      },
      tiresAddedCount: preparedTires.length,
      error: null,
    });
  } catch (error: any) {
    console.error('Failed to create receiving voucher:', error);
    return res.status(500).json({ error: 'حدث خطأ أثناء حفظ وصل الاستلام وإضافة العجلات للمخزن' });
  }
});

app.put('/api/receiving-vouchers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || !RECEIVING_ROLES.has(req.dbUser.role)) {
      return res.status(403).json({ error: 'صلاحيات غير كافية لتعديل وصل الاستلام' });
    }

    const voucherId = String(req.params.id || '').trim();
    if (!voucherId) {
      return res.status(400).json({ error: 'معرف وصل الاستلام غير صالح' });
    }

    const db = getDb();
    const [existingVoucher] = await db
      .select()
      .from(receivingVouchers)
      .where(eq(receivingVouchers.id, voucherId))
      .limit(1);

    if (!existingVoucher) {
      return res.status(404).json({ error: 'وصل الاستلام غير موجود' });
    }

    const {
      voucherNumber,
      supplierName,
      supplierPhone,
      invoiceNumber,
      deliveredBy,
      receivedDate,
      receiptImageUrl,
      notes,
      items,
    } = req.body || {};

    const receiptImgCheck =
      receiptImageUrl === undefined
        ? { valid: true, url: existingVoucher.receiptImageUrl ?? null }
        : validateUploadUrl(receiptImageUrl, 'voucher');
    if (!receiptImgCheck.valid) {
      return res.status(400).json({ error: 'رابط صورة الوصل غير صالح' });
    }

    const cleanSupplierName = String(supplierName || '').trim().slice(0, 200);
    if (!cleanSupplierName) {
      return res.status(400).json({ error: 'يرجى إدخال اسم المورد أو الجهة المجهزة' });
    }

    const cleanVoucherNumber = String(voucherNumber || '').trim().slice(0, 80);
    if (!cleanVoucherNumber) {
      return res.status(400).json({ error: 'يرجى إدخال رقم الوصل' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'يجب أن يحتوي وصل الاستلام على عجلة واحدة على الأقل' });
    }
    if (items.length > 500) {
      return res.status(400).json({ error: 'الحد الأقصى هو 500 عجلة في وصل الاستلام الواحد' });
    }

    const parsedDate = receivedDate ? new Date(String(receivedDate)) : existingVoucher.receivedDate;
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'تاريخ الاستلام غير صالح' });
    }

    const cleanSupplierPhone = supplierPhone ? String(supplierPhone).trim().slice(0, 60) : null;
    const cleanInvoiceNumber = invoiceNumber ? String(invoiceNumber).trim().slice(0, 80) : null;
    const cleanDeliveredBy = deliveredBy ? String(deliveredBy).trim().slice(0, 120) : null;
    const cleanNotes = notes ? String(notes).trim().slice(0, 1000) : null;

    // Check voucherNumber uniqueness excluding current voucher
    const duplicateVoucherNo = await db
      .select({ id: receivingVouchers.id })
      .from(receivingVouchers)
      .where(
        and(
          eq(receivingVouchers.voucherNumber, cleanVoucherNumber),
          ne(receivingVouchers.id, voucherId)
        )
      )
      .limit(1);

    if (duplicateVoucherNo.length > 0) {
      return res.status(409).json({
        error: `رقم الوصل "${cleanVoucherNumber}" مستخدم في وصل آخر، يرجى اختيار رقم مختلف`,
      });
    }

    const existingItems = await db
      .select()
      .from(receivingVoucherItems)
      .where(eq(receivingVoucherItems.voucherId, voucherId));

    const existingItemById = new Map(existingItems.map((it) => [it.id, it]));
    const existingTireIds = existingItems.map((it) => it.tireId);
    const existingLinkedTires =
      existingTireIds.length > 0
        ? await db.select().from(tires).where(inArray(tires.id, existingTireIds))
        : [];
    const existingLinkedTireMap = new Map(existingLinkedTires.map((t) => [t.id, t]));

    const normalizedItems: Array<{
      existingItemId: string | null;
      tireId: string | null;
      serialNumber: string;
      brand: string;
      size: string;
      condition: string;
    }> = [];
    const seenSerials = new Set<string>();
    const keptExistingIds = new Set<string>();

    for (let i = 0; i < items.length; i++) {
      const raw = items[i] || {};
      const serialNumber = String(raw.serialNumber || '').trim().slice(0, 100);
      const brand = String(raw.brand || '').trim().slice(0, 100);
      const size = String(raw.size || '').trim().slice(0, 100);
      const condition = String(raw.condition || 'new').trim();
      const rawItemId = raw.id ? String(raw.id).trim() : null;

      if (!serialNumber) {
        return res.status(400).json({ error: `الرقم التسلسلي مفقود في السطر رقم ${i + 1}` });
      }
      if (!brand) {
        return res.status(400).json({ error: `الماركة مفقودة للعجلة ${serialNumber}` });
      }
      if (!size) {
        return res.status(400).json({ error: `المقاس مفقود للعجلة ${serialNumber}` });
      }
      if (!ALLOWED_TIRE_CONDITIONS.has(condition)) {
        return res.status(400).json({ error: `حالة العجلة غير صالحة في السطر رقم ${i + 1}` });
      }

      const lowerSerial = serialNumber.toLowerCase();
      if (seenSerials.has(lowerSerial)) {
        return res.status(400).json({
          error: `الرقم التسلسلي "${serialNumber}" مكرر داخل نفس وصل الاستلام`,
        });
      }
      seenSerials.add(lowerSerial);

      const matchedExisting = rawItemId ? existingItemById.get(rawItemId) : undefined;
      if (matchedExisting) {
        keptExistingIds.add(matchedExisting.id);
        normalizedItems.push({
          existingItemId: matchedExisting.id,
          tireId: matchedExisting.tireId,
          serialNumber,
          brand,
          size,
          condition,
        });
      } else {
        normalizedItems.push({
          existingItemId: null,
          tireId: null,
          serialNumber,
          brand,
          size,
          condition,
        });
      }
    }

    // Verify removed items are still in stock (cannot delete mounted or scrapped tires from a saved voucher)
    const removedItems = existingItems.filter((it) => !keptExistingIds.has(it.id));
    for (const removed of removedItems) {
      const liveTire = existingLinkedTireMap.get(removed.tireId);
      if (liveTire && liveTire.status !== 'stock') {
        const statusAr = liveTire.status === 'mounted' ? 'مركبة حالياً على مركبة' : 'متلفة';
        return res.status(409).json({
          error: `لا يمكن حذف العجلة "${removed.serialNumber}" من الوصل لأنها ${statusAr}`,
        });
      }
    }

    // Check serial conflicts against all other tires not kept in this voucher
    const keptTireIdSet = new Set(
      normalizedItems.map((it) => it.tireId).filter((tid): tid is string => Boolean(tid))
    );
    const removedTireIdSet = new Set(removedItems.map((it) => it.tireId));
    const allTires = await db
      .select({ id: tires.id, serialNumber: tires.serialNumber, status: tires.status })
      .from(tires);

    const otherSerialStatusMap = new Map<string, string>();
    for (const t of allTires) {
      if (!keptTireIdSet.has(t.id) && !removedTireIdSet.has(t.id)) {
        const key = String(t.serialNumber || '').trim().toLowerCase();
        if (key) otherSerialStatusMap.set(key, t.status);
      }
    }

    const conflictingSerials = normalizedItems
      .filter((item) => otherSerialStatusMap.has(item.serialNumber.toLowerCase()))
      .map((item) => {
        const st = otherSerialStatusMap.get(item.serialNumber.toLowerCase());
        const stAr = st === 'mounted' ? 'مركب على مركبة' : st === 'scrap' ? 'في سجل الإتلاف' : 'في المخزن';
        return `${item.serialNumber} (${stAr})`;
      });

    if (conflictingSerials.length > 0) {
      const preview = conflictingSerials.slice(0, 5).join('، ');
      const suffix = conflictingSerials.length > 5 ? ` (+${conflictingSerials.length - 5} أخرى)` : '';
      return res.status(409).json({
        error: `لا يمكن تكرار الأرقام التسلسلية — مسجلة مسبقاً في قاعدة البيانات: ${preview}${suffix}`,
      });
    }

    const editorId = req.dbUser.uid;
    const editorName = req.dbUser.name || req.dbUser.email;
    const nowStamp = new Date();

    const updatedVoucher = await db.transaction(async (tx) => {
      const [vRow] = await tx
        .update(receivingVouchers)
        .set({
          voucherNumber: cleanVoucherNumber,
          supplierName: cleanSupplierName,
          supplierPhone: cleanSupplierPhone,
          invoiceNumber: cleanInvoiceNumber,
          deliveredBy: cleanDeliveredBy,
          receivedDate: parsedDate,
          totalTires: normalizedItems.length,
          receiptImageUrl: receiptImgCheck.url,
          notes: cleanNotes,
        })
        .where(eq(receivingVouchers.id, voucherId))
        .returning();

      // 1. Delete removed items & their unmounted stock tires
      for (const removed of removedItems) {
        await tx
          .delete(receivingVoucherItems)
          .where(eq(receivingVoucherItems.id, removed.id));
        await tx.delete(tires).where(eq(tires.id, removed.tireId));
        await tx.insert(logs).values({
          id: crypto.randomUUID(),
          vehicleId: null,
          positionIndex: 0,
          tireId: removed.tireId,
          tireSerialNumber: removed.serialNumber,
          action: 'delete',
          techId: editorId,
          techName: editorName,
          driverId: null,
          driverName: cleanDeliveredBy,
          timestamp: nowStamp,
          notes: `حذف عجلة من المخزن إثر تعديل وصل الاستلام #${cleanVoucherNumber}`,
          createdAt: nowStamp,
        });
      }

      // 2. Update kept items + their linked tires
      for (const item of normalizedItems) {
        if (item.existingItemId && item.tireId) {
          const prev = existingItemById.get(item.existingItemId)!;
          const changed =
            prev.serialNumber !== item.serialNumber ||
            prev.brand !== item.brand ||
            prev.size !== item.size ||
            prev.condition !== item.condition;

          if (changed) {
            await tx
              .update(receivingVoucherItems)
              .set({
                serialNumber: item.serialNumber,
                brand: item.brand,
                size: item.size,
                condition: item.condition,
              })
              .where(eq(receivingVoucherItems.id, item.existingItemId));

            await tx
              .update(tires)
              .set({
                serialNumber: item.serialNumber,
                brand: item.brand,
                size: item.size,
                condition: item.condition,
              })
              .where(eq(tires.id, item.tireId));

            await tx.insert(logs).values({
              id: crypto.randomUUID(),
              vehicleId: null,
              positionIndex: 0,
              tireId: item.tireId,
              tireSerialNumber: item.serialNumber,
              action: 'update',
              techId: editorId,
              techName: editorName,
              driverId: null,
              driverName: cleanDeliveredBy,
              timestamp: nowStamp,
              notes: `تعديل بيانات عجلة في وصل الاستلام #${cleanVoucherNumber}`,
              createdAt: nowStamp,
            });
          }
        } else {
          // 3. Insert newly added tire + voucher item + add log
          const newTireId = crypto.randomUUID();
          await tx.insert(tires).values({
            id: newTireId,
            serialNumber: item.serialNumber,
            brand: item.brand,
            size: item.size,
            status: 'stock',
            condition: item.condition,
            currentVehicleId: null,
            currentPosition: null,
            mileageAtInstall: null,
            scrapReason: null,
            scrappedAt: null,
            receivingVoucherId: voucherId,
            createdAt: parsedDate,
          });

          await tx.insert(receivingVoucherItems).values({
            id: crypto.randomUUID(),
            voucherId,
            tireId: newTireId,
            serialNumber: item.serialNumber,
            brand: item.brand,
            size: item.size,
            condition: item.condition,
            createdAt: nowStamp,
          });

          await tx.insert(logs).values({
            id: crypto.randomUUID(),
            vehicleId: null,
            positionIndex: 0,
            tireId: newTireId,
            tireSerialNumber: item.serialNumber,
            action: 'add',
            techId: editorId,
            techName: editorName,
            driverId: null,
            driverName: cleanDeliveredBy,
            timestamp: nowStamp,
            notes: `إضافة عجلة للمخزن عند تعديل وصل الاستلام #${cleanVoucherNumber} — المورد: ${cleanSupplierName}`,
            createdAt: nowStamp,
          });
        }
      }

      return vRow;
    });

    // Fetch refreshed items with live tire statuses
    const [refreshedItems, refreshedTires] = await Promise.all([
      db
        .select()
        .from(receivingVoucherItems)
        .where(eq(receivingVoucherItems.voucherId, voucherId)),
      db
        .select({
          id: tires.id,
          status: tires.status,
          currentVehicleId: tires.currentVehicleId,
        })
        .from(tires)
        .where(eq(tires.receivingVoucherId, voucherId)),
    ]);

    const liveMap = new Map(
      refreshedTires.map((t) => [t.id, { status: t.status, currentVehicleId: t.currentVehicleId }])
    );

    dbEventEmitter.emit('db_changes', { table: 'receiving_vouchers', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'receiving_voucher_items', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });

    return res.json({
      data: {
        ...updatedVoucher,
        receivedDate:
          updatedVoucher.receivedDate instanceof Date
            ? updatedVoucher.receivedDate.toISOString()
            : updatedVoucher.receivedDate,
        createdAt:
          updatedVoucher.createdAt instanceof Date
            ? updatedVoucher.createdAt.toISOString()
            : updatedVoucher.createdAt,
        items: refreshedItems.map((it) => {
          const live = liveMap.get(it.tireId);
          return {
            ...it,
            currentStatus: live?.status ?? 'stock',
            currentVehicleId: live?.currentVehicleId ?? null,
            createdAt: it.createdAt instanceof Date ? it.createdAt.toISOString() : it.createdAt,
          };
        }),
      },
      error: null,
    });
  } catch (error: any) {
    console.error('Failed to update receiving voucher:', error);
    return res.status(500).json({ error: 'حدث خطأ أثناء تعديل وصل الاستلام وتحديث المخزن' });
  }
});

// ==========================================
// ADMIN: EDIT TIRE INSTALLATION DATE (WITH AUDIT LOG)
// ==========================================
function formatAuditLocalDateTime(date: Date, timezoneOffsetMinutes: number): string {
  const safeOffset =
    Number.isFinite(timezoneOffsetMinutes) &&
    timezoneOffsetMinutes >= -840 &&
    timezoneOffsetMinutes <= 840
      ? Math.trunc(timezoneOffsetMinutes)
      : 0;
  const shifted = new Date(date.getTime() - safeOffset * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}/${pad(shifted.getUTCMonth() + 1)}/${pad(
    shifted.getUTCDate()
  )} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
}

app.patch('/api/tires/:id/install-date', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res.status(403).json({
        data: null,
        error: 'صلاحيات المسؤول مطلوبة لتعديل تاريخ تركيب العجلة',
      });
    }

    const tireId = String(req.params.id || '').trim();
    if (!tireId) {
      return res.status(400).json({ data: null, error: 'معرف العجلة غير صالح' });
    }

    const { installDate, logId, reason, timezoneOffsetMinutes } = req.body || {};
    if (!installDate || typeof installDate !== 'string') {
      return res.status(400).json({ data: null, error: 'يرجى تحديد تاريخ التركيب الجديد' });
    }

    const parsedDate = new Date(installDate);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ data: null, error: 'تاريخ التركيب المدخل غير صالح' });
    }

    const cleanLogId = typeof logId === 'string' && logId.trim() ? logId.trim() : null;
    const cleanReason =
      typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : null;
    const tzOffset =
      typeof timezoneOffsetMinutes === 'number' && Number.isFinite(timezoneOffsetMinutes)
        ? timezoneOffsetMinutes
        : 0;

    const db = getDb();
    const [tire] = await db.select().from(tires).where(eq(tires.id, tireId)).limit(1);
    if (!tire) {
      return res.status(404).json({ data: null, error: 'لم يتم العثور على العجلة المطلوبة' });
    }

    let targetLog: typeof logs.$inferSelect | null = null;

    if (cleanLogId) {
      const [found] = await db.select().from(logs).where(eq(logs.id, cleanLogId)).limit(1);
      if (!found) {
        return res.status(404).json({ data: null, error: 'سجل التركيب المحدد غير موجود' });
      }
      if (found.tireId && found.tireId !== tire.id) {
        return res.status(400).json({ data: null, error: 'سجل التركيب لا يطابق العجلة المحددة' });
      }
      if (found.action !== 'install' && found.action !== 'rotate') {
        return res.status(400).json({
          data: null,
          error: 'يمكن تعديل التاريخ فقط لسجلات التركيب أو التدوير والاستبدال',
        });
      }
      targetLog = found;
    } else {
      const candidateLogs = await db
        .select()
        .from(logs)
        .where(and(eq(logs.tireId, tire.id), inArray(logs.action, ['install', 'rotate'])))
        .orderBy(desc(logs.createdAt), desc(logs.timestamp));

      if (tire.currentVehicleId) {
        targetLog =
          candidateLogs.find((l) => l.vehicleId === tire.currentVehicleId) ||
          candidateLogs[0] ||
          null;
      } else {
        targetLog = candidateLogs[0] || null;
      }
    }

    const previousDate = targetLog?.timestamp ?? tire.createdAt;
    const prevMinuteBucket = Math.floor(new Date(previousDate).getTime() / 60_000);
    const nextMinuteBucket = Math.floor(parsedDate.getTime() / 60_000);
    if (targetLog && prevMinuteBucket === nextMinuteBucket) {
      return res.status(400).json({
        data: null,
        error: 'التاريخ الجديد مطابق لتاريخ التركيب الحالي',
      });
    }

    const adminUid = req.dbUser.uid;
    const adminName = req.dbUser.name || req.dbUser.email || 'مدير النظام';
    const now = new Date();
    const prevFormatted = formatAuditLocalDateTime(new Date(previousDate), tzOffset);
    const nextFormatted = formatAuditLocalDateTime(parsedDate, tzOffset);
    const auditNotes = `تعديل تاريخ تركيب العجلة #${tire.serialNumber} من ${prevFormatted} إلى ${nextFormatted}${
      cleanReason ? ` — السبب: ${cleanReason}` : ''
    }`;

    const result = await db.transaction(async (tx) => {
      let updatedInstallLog: typeof logs.$inferSelect;

      if (targetLog) {
        const [updated] = await tx
          .update(logs)
          .set({ timestamp: parsedDate })
          .where(eq(logs.id, targetLog.id))
          .returning();
        updatedInstallLog = updated;
      } else {
        const [createdInstall] = await tx
          .insert(logs)
          .values({
            id: crypto.randomUUID(),
            vehicleId: tire.currentVehicleId ?? null,
            positionIndex: tire.currentPosition ?? 0,
            tireId: tire.id,
            tireSerialNumber: tire.serialNumber,
            action: 'install',
            techId: adminUid,
            techName: adminName,
            driverId: null,
            driverName: null,
            timestamp: parsedDate,
            notes: 'تحديد تاريخ التركيب بواسطة المسؤول',
            createdAt: now,
          })
          .returning();
        updatedInstallLog = createdInstall;
      }

      const [auditLog] = await tx
        .insert(logs)
        .values({
          id: crypto.randomUUID(),
          vehicleId: updatedInstallLog.vehicleId ?? tire.currentVehicleId ?? null,
          positionIndex: updatedInstallLog.positionIndex ?? tire.currentPosition ?? 0,
          tireId: tire.id,
          tireSerialNumber: tire.serialNumber,
          action: 'update',
          techId: adminUid,
          techName: adminName,
          driverId: updatedInstallLog.driverId ?? null,
          driverName: updatedInstallLog.driverName ?? null,
          timestamp: now,
          notes: auditNotes,
          createdAt: now,
        })
        .returning();

      return { updatedInstallLog, auditLog };
    });

    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });

    return res.json({
      data: {
        updatedLog: {
          ...result.updatedInstallLog,
          timestamp:
            result.updatedInstallLog.timestamp instanceof Date
              ? result.updatedInstallLog.timestamp.toISOString()
              : result.updatedInstallLog.timestamp,
          createdAt:
            result.updatedInstallLog.createdAt instanceof Date
              ? result.updatedInstallLog.createdAt.toISOString()
              : result.updatedInstallLog.createdAt,
        },
        auditLog: {
          ...result.auditLog,
          timestamp:
            result.auditLog.timestamp instanceof Date
              ? result.auditLog.timestamp.toISOString()
              : result.auditLog.timestamp,
          createdAt:
            result.auditLog.createdAt instanceof Date
              ? result.auditLog.createdAt.toISOString()
              : result.auditLog.createdAt,
        },
      },
      error: null,
    });
  } catch (error: any) {
    console.error('Failed to update tire installation date:', error);
    return res.status(500).json({
      data: null,
      error: 'حدث خطأ أثناء تعديل تاريخ تركيب العجلة',
    });
  }
});

// ==========================================
// TIRE ROTATION: MOVE/SWAP POSITION OR SWAP ACROSS VEHICLES
// ==========================================
app.post('/api/tires/rotate-position', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || !RECEIVING_ROLES.has(req.dbUser.role)) {
      return res.status(403).json({
        data: null,
        error: 'صلاحيات غير كافية لتدوير أو تبديل العجلات',
      });
    }

    const {
      mode,
      sourceTireId,
      targetPosition,
      targetVehicleId,
      targetTireId,
      techId,
      timestamp,
      notes,
    } = req.body || {};

    if (mode !== 'same_vehicle' && mode !== 'other_vehicle') {
      return res.status(400).json({ data: null, error: 'نوع عملية التدوير غير صالح' });
    }

    const cleanSourceTireId = typeof sourceTireId === 'string' ? sourceTireId.trim() : '';
    if (!cleanSourceTireId) {
      return res.status(400).json({ data: null, error: 'معرف العجلة الحالية مطلوب' });
    }

    const eventDate = timestamp ? new Date(String(timestamp)) : new Date();
    if (Number.isNaN(eventDate.getTime())) {
      return res.status(400).json({ data: null, error: 'تاريخ العملية المدخل غير صالح' });
    }

    const cleanCustomNotes =
      typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 500) : null;

    const db = getDb();

    // Resolve technician (verify against users table if provided; default to authenticated user)
    let resolvedTechId = req.dbUser.uid;
    let resolvedTechName = req.dbUser.name || req.dbUser.email || 'مستخدم';
    if (typeof techId === 'string' && techId.trim() && techId.trim() !== req.dbUser.uid) {
      const [foundTech] = await db
        .select({ uid: users.uid, name: users.name, email: users.email })
        .from(users)
        .where(eq(users.uid, techId.trim()))
        .limit(1);
      if (foundTech) {
        resolvedTechId = foundTech.uid;
        resolvedTechName = foundTech.name || foundTech.email;
      }
    }

    const [sourceTire] = await db
      .select()
      .from(tires)
      .where(eq(tires.id, cleanSourceTireId))
      .limit(1);

    if (!sourceTire || sourceTire.status !== 'mounted' || !sourceTire.currentVehicleId) {
      return res.status(400).json({
        data: null,
        error: 'العجلة المحددة غير مركبة حالياً على أي مركبة',
      });
    }

    const sourcePos = sourceTire.currentPosition;
    if (sourcePos === null || sourcePos === undefined) {
      return res.status(400).json({
        data: null,
        error: 'تعذر تحديد موضع العجلة الحالية',
      });
    }

    const [sourceVehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, sourceTire.currentVehicleId))
      .limit(1);

    if (!sourceVehicle) {
      return res.status(404).json({ data: null, error: 'المركبة الحالية غير موجودة' });
    }

    const resolveDriverInfo = async (driverId: string | null | undefined) => {
      if (!driverId) return { driverId: null, driverName: null };
      const [dr] = await db
        .select({ id: drivers.id, name: drivers.name })
        .from(drivers)
        .where(eq(drivers.id, driverId))
        .limit(1);
      return dr ? { driverId: dr.id, driverName: dr.name } : { driverId: null, driverName: null };
    };

    const now = new Date();

    if (mode === 'same_vehicle') {
      const parsedTargetPos = Number(targetPosition);
      if (!isValidVehiclePosition(sourceVehicle.layoutType, parsedTargetPos)) {
        return res.status(400).json({
          data: null,
          error: 'الموضع الجديد المختار غير صالح لهذه المركبة',
        });
      }

      if (parsedTargetPos === sourcePos) {
        return res.status(400).json({
          data: null,
          error: 'الموضع الجديد مطابق للموضع الحالي للعجلة',
        });
      }

      const [occupantTire] = await db
        .select()
        .from(tires)
        .where(
          and(
            eq(tires.currentVehicleId, sourceVehicle.id),
            eq(tires.status, 'mounted'),
            eq(tires.currentPosition, parsedTargetPos)
          )
        )
        .limit(1);

      const sourceDriver = await resolveDriverInfo(sourceVehicle.driverId);
      const sourcePosLabel = formatTirePosition(sourcePos);
      const targetPosLabel = formatTirePosition(parsedTargetPos);

      const txResult = await db.transaction(async (tx) => {
        await tx
          .update(tires)
          .set({ currentPosition: parsedTargetPos })
          .where(eq(tires.id, sourceTire.id));

        if (occupantTire && occupantTire.id !== sourceTire.id) {
          await tx
            .update(tires)
            .set({ currentPosition: sourcePos })
            .where(eq(tires.id, occupantTire.id));

          const noteSuffix = cleanCustomNotes ? ` — ${cleanCustomNotes}` : '';
          await tx.insert(logs).values([
            {
              id: crypto.randomUUID(),
              vehicleId: sourceVehicle.id,
              positionIndex: parsedTargetPos,
              tireId: sourceTire.id,
              tireSerialNumber: sourceTire.serialNumber,
              action: 'rotate',
              techId: resolvedTechId,
              techName: resolvedTechName,
              driverId: sourceDriver.driverId,
              driverName: sourceDriver.driverName,
              timestamp: eventDate,
              notes: `تبادل مواضع على نفس المركبة: نقل الإطار #${sourceTire.serialNumber} من ${sourcePosLabel} إلى ${targetPosLabel} (مقابل الإطار #${occupantTire.serialNumber})${noteSuffix}`,
              createdAt: now,
            },
            {
              id: crypto.randomUUID(),
              vehicleId: sourceVehicle.id,
              positionIndex: sourcePos,
              tireId: occupantTire.id,
              tireSerialNumber: occupantTire.serialNumber,
              action: 'rotate',
              techId: resolvedTechId,
              techName: resolvedTechName,
              driverId: sourceDriver.driverId,
              driverName: sourceDriver.driverName,
              timestamp: eventDate,
              notes: `تبادل مواضع على نفس المركبة: نقل الإطار #${occupantTire.serialNumber} من ${targetPosLabel} إلى ${sourcePosLabel} (مقابل الإطار #${sourceTire.serialNumber})${noteSuffix}`,
              createdAt: now,
            },
          ]);

          return { swapped: true, occupantSerial: occupantTire.serialNumber };
        }

        const noteSuffix = cleanCustomNotes ? ` — ${cleanCustomNotes}` : '';
        await tx.insert(logs).values({
          id: crypto.randomUUID(),
          vehicleId: sourceVehicle.id,
          positionIndex: parsedTargetPos,
          tireId: sourceTire.id,
          tireSerialNumber: sourceTire.serialNumber,
          action: 'rotate',
          techId: resolvedTechId,
          techName: resolvedTechName,
          driverId: sourceDriver.driverId,
          driverName: sourceDriver.driverName,
          timestamp: eventDate,
          notes: `تغيير موضع الإطار #${sourceTire.serialNumber} من ${sourcePosLabel} إلى ${targetPosLabel}${noteSuffix}`,
          createdAt: now,
        });

        return { swapped: false, occupantSerial: null };
      });

      dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
      dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });

      return res.json({ data: { mode: 'same_vehicle', ...txResult }, error: null });
    }

    // mode === 'other_vehicle'
    const cleanTargetVehicleId =
      typeof targetVehicleId === 'string' ? targetVehicleId.trim() : '';
    const cleanTargetTireId = typeof targetTireId === 'string' ? targetTireId.trim() : '';

    if (!cleanTargetVehicleId || !cleanTargetTireId) {
      return res.status(400).json({
        data: null,
        error: 'يرجى اختيار المركبة الأخرى والعجلة المراد التبادل معها',
      });
    }

    if (cleanTargetVehicleId === sourceVehicle.id) {
      return res.status(400).json({
        data: null,
        error: 'يرجى اختيار مركبة مختلفة للتبادل بين المركبات',
      });
    }

    if (cleanTargetTireId === sourceTire.id) {
      return res.status(400).json({
        data: null,
        error: 'لا يمكن تبديل العجلة بنفسها',
      });
    }

    const [targetVehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, cleanTargetVehicleId))
      .limit(1);

    if (!targetVehicle) {
      return res.status(404).json({ data: null, error: 'المركبة الأخرى غير موجودة' });
    }

    const [targetTire] = await db
      .select()
      .from(tires)
      .where(eq(tires.id, cleanTargetTireId))
      .limit(1);

    if (
      !targetTire ||
      targetTire.status !== 'mounted' ||
      targetTire.currentVehicleId !== targetVehicle.id ||
      targetTire.currentPosition === null ||
      targetTire.currentPosition === undefined
    ) {
      return res.status(400).json({
        data: null,
        error: 'العجلة المختارة لم تعد مركبة على المركبة المحددة',
      });
    }

    const targetPos = targetTire.currentPosition;
    const [sourceDriver, targetDriver] = await Promise.all([
      resolveDriverInfo(sourceVehicle.driverId),
      resolveDriverInfo(targetVehicle.driverId),
    ]);

    const noteSuffix = cleanCustomNotes ? ` — ${cleanCustomNotes}` : '';

    await db.transaction(async (tx) => {
      // Move sourceTire to targetVehicle @ targetPos
      await tx
        .update(tires)
        .set({
          currentVehicleId: targetVehicle.id,
          currentPosition: targetPos,
        })
        .where(eq(tires.id, sourceTire.id));

      // Move targetTire to sourceVehicle @ sourcePos
      await tx
        .update(tires)
        .set({
          currentVehicleId: sourceVehicle.id,
          currentPosition: sourcePos,
        })
        .where(eq(tires.id, targetTire.id));

      await tx.insert(logs).values([
        {
          id: crypto.randomUUID(),
          vehicleId: sourceVehicle.id,
          positionIndex: sourcePos,
          tireId: targetTire.id,
          tireSerialNumber: targetTire.serialNumber,
          action: 'rotate',
          techId: resolvedTechId,
          techName: resolvedTechName,
          driverId: sourceDriver.driverId,
          driverName: sourceDriver.driverName,
          timestamp: eventDate,
          notes: `تبديل بين مركبتين: تركيب الإطار #${targetTire.serialNumber} (قادم من ${
            targetVehicle.plateNumber
          } - ${formatTirePosition(targetPos, { short: true })}) بدل الإطار #${sourceTire.serialNumber}${noteSuffix}`,
          createdAt: now,
        },
        {
          id: crypto.randomUUID(),
          vehicleId: targetVehicle.id,
          positionIndex: targetPos,
          tireId: sourceTire.id,
          tireSerialNumber: sourceTire.serialNumber,
          action: 'rotate',
          techId: resolvedTechId,
          techName: resolvedTechName,
          driverId: targetDriver.driverId,
          driverName: targetDriver.driverName,
          timestamp: eventDate,
          notes: `تبديل بين مركبتين: تركيب الإطار #${sourceTire.serialNumber} (قادم من ${
            sourceVehicle.plateNumber
          } - ${formatTirePosition(sourcePos, { short: true })}) بدل الإطار #${targetTire.serialNumber}${noteSuffix}`,
          createdAt: now,
        },
      ]);
    });

    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });

    return res.json({
      data: {
        mode: 'other_vehicle',
        swapped: true,
        sourceVehiclePlate: sourceVehicle.plateNumber,
        targetVehiclePlate: targetVehicle.plateNumber,
      },
      error: null,
    });
  } catch (error: any) {
    console.error('Failed to rotate/swap tire position:', error);
    return res.status(500).json({
      data: null,
      error: 'حدث خطأ أثناء تنفيذ عملية تدوير أو تبديل العجلة',
    });
  }
});

// ==========================================
// ADMIN ONLY: SCRAP MOUNTED TIRE & LEAVE POSITION EMPTY
// ==========================================
app.post('/api/tires/:id/scrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res.status(403).json({
        data: null,
        error: 'فقط المسؤول يمكنه إتلاف العجلة وترك الموضع فارغاً',
      });
    }

    const tireId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!tireId) {
      return res.status(400).json({ data: null, error: 'معرف العجلة مطلوب' });
    }

    const { scrapReason, scrapImageUrl, techId, timestamp } = req.body || {};

    const cleanReason =
      typeof scrapReason === 'string' && scrapReason.trim()
        ? scrapReason.trim().slice(0, 500)
        : '';

    const imageValidation = validateUploadUrl(scrapImageUrl, 'scrap');
    if (!imageValidation.valid) {
      return res.status(400).json({
        data: null,
        error: 'رابط صورة العجلة التالفة غير صالح',
      });
    }

    const eventDate = timestamp ? new Date(String(timestamp)) : new Date();
    if (Number.isNaN(eventDate.getTime())) {
      return res.status(400).json({ data: null, error: 'تاريخ الإتلاف غير صالح' });
    }

    const db = getDb();

    let resolvedTechId = req.dbUser.uid;
    let resolvedTechName = req.dbUser.name || req.dbUser.email || 'مسؤول';
    if (typeof techId === 'string' && techId.trim() && techId.trim() !== req.dbUser.uid) {
      const [foundTech] = await db
        .select({ uid: users.uid, name: users.name, email: users.email })
        .from(users)
        .where(eq(users.uid, techId.trim()))
        .limit(1);
      if (foundTech) {
        resolvedTechId = foundTech.uid;
        resolvedTechName = foundTech.name || foundTech.email;
      }
    }

    const [tire] = await db.select().from(tires).where(eq(tires.id, tireId)).limit(1);
    if (!tire) {
      return res.status(404).json({ data: null, error: 'الإطار غير موجود' });
    }

    if (tire.status !== 'mounted' || !tire.currentVehicleId) {
      return res.status(400).json({
        data: null,
        error: 'العجلة المحددة غير مركبة حالياً على أي مركبة',
      });
    }

    const vehicleId = tire.currentVehicleId;
    const positionIndex = tire.currentPosition ?? 0;

    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, vehicleId))
      .limit(1);

    let driverId: string | null = null;
    let driverName: string | null = null;
    if (vehicle?.driverId) {
      const [dr] = await db
        .select({ id: drivers.id, name: drivers.name })
        .from(drivers)
        .where(eq(drivers.id, vehicle.driverId))
        .limit(1);
      if (dr) {
        driverId = dr.id;
        driverName = dr.name;
      }
    }

    const posLabel = formatTirePosition(positionIndex);
    const storedScrapReason = cleanReason || `إتلاف مباشر وترك ${posLabel} فارغاً`;
    const logNotes = cleanReason
      ? `إتلاف العجلة وترك ${posLabel} فارغاً — ${cleanReason}`
      : `إتلاف العجلة وترك ${posLabel} فارغاً دون تركيب عجلة بديلة`;

    const now = new Date();

    const result = await db.transaction(async (tx) => {
      const [updatedTire] = await tx
        .update(tires)
        .set({
          status: 'scrap',
          condition: 'damaged',
          currentVehicleId: null,
          currentPosition: null,
          scrapReason: storedScrapReason,
          scrappedAt: eventDate,
          scrapImageUrl: imageValidation.url,
        })
        .where(eq(tires.id, tire.id))
        .returning();

      const [scrapLog] = await tx
        .insert(logs)
        .values({
          id: crypto.randomUUID(),
          vehicleId,
          positionIndex,
          tireId: tire.id,
          tireSerialNumber: tire.serialNumber,
          action: 'scrap',
          techId: resolvedTechId,
          techName: resolvedTechName,
          driverId,
          driverName,
          timestamp: eventDate,
          notes: logNotes,
          createdAt: now,
        })
        .returning();

      return { updatedTire, scrapLog };
    });

    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });

    return res.json({
      data: {
        tire: result.updatedTire,
        log: result.scrapLog,
      },
      error: null,
    });
  } catch (error: any) {
    console.error('Failed to scrap mounted tire:', error);
    return res.status(500).json({
      data: null,
      error: 'حدث خطأ أثناء إتلاف العجلة',
    });
  }
});

// ==========================================
// ADMIN ONLY: EDIT STOCK TIRE DETAILS
// ==========================================
app.patch('/api/tires/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res.status(403).json({
        data: null,
        error: 'صلاحيات المسؤول مطلوبة لتعديل بيانات العجلة في المخزن',
      });
    }

    const tireId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!tireId) {
      return res.status(400).json({ data: null, error: 'معرف العجلة غير صالح' });
    }

    const { serialNumber, brand, size, condition } = req.body || {};
    const cleanSerial = typeof serialNumber === 'string' ? serialNumber.trim().slice(0, 100) : '';
    const cleanBrand = typeof brand === 'string' ? brand.trim().slice(0, 100) : '';
    const cleanSize = typeof size === 'string' ? size.trim().slice(0, 100) : '';
    const cleanCondition = typeof condition === 'string' ? condition.trim() : '';

    if (!cleanSerial) {
      return res.status(400).json({ data: null, error: 'يرجى إدخال الرقم التسلسلي للعجلة' });
    }
    if (!cleanBrand) {
      return res.status(400).json({ data: null, error: 'يرجى إدخال ماركة العجلة' });
    }
    if (!cleanSize) {
      return res.status(400).json({ data: null, error: 'يرجى إدخال مقاس العجلة' });
    }
    if (cleanCondition && !ALLOWED_TIRE_CONDITIONS.has(cleanCondition)) {
      return res.status(400).json({ data: null, error: 'حالة العجلة المحددة غير صالحة' });
    }

    const db = getDb();
    const [existingTire] = await db.select().from(tires).where(eq(tires.id, tireId)).limit(1);
    if (!existingTire) {
      return res.status(404).json({ data: null, error: 'العجلة المطلوبة غير موجودة' });
    }

    if (existingTire.status !== 'stock') {
      const statusLabel = existingTire.status === 'mounted' ? 'مركبة على مركبة' : 'متلفة';
      return res.status(409).json({
        data: null,
        error: `لا يمكن تعديل هذه العجلة من المخزن لأنها ${statusLabel} حالياً`,
      });
    }

    const otherTires = await db
      .select({ id: tires.id, serialNumber: tires.serialNumber, status: tires.status })
      .from(tires)
      .where(ne(tires.id, tireId));

    const lowerSerial = cleanSerial.toLowerCase();
    const matchedOther = otherTires.find(
      (t) => String(t.serialNumber || '').trim().toLowerCase() === lowerSerial
    );
    if (matchedOther) {
      const otherStatusLabel =
        matchedOther.status === 'mounted'
          ? 'مركب على مركبة'
          : matchedOther.status === 'scrap'
          ? 'في سجل الإتلاف'
          : 'في المخزن';
      return res.status(409).json({
        data: null,
        error: `الرقم التسلسلي "${cleanSerial}" مسجل مسبقاً في قاعدة البيانات (${otherStatusLabel}) ولا يمكن تكراره`,
      });
    }

    const nextCondition = cleanCondition || existingTire.condition || 'new';
    const changes: string[] = [];
    if (existingTire.serialNumber !== cleanSerial) {
      changes.push(`الرقم التسلسلي: ${existingTire.serialNumber} ← ${cleanSerial}`);
    }
    if (existingTire.brand !== cleanBrand) {
      changes.push(`الماركة: ${existingTire.brand} ← ${cleanBrand}`);
    }
    if (existingTire.size !== cleanSize) {
      changes.push(`المقاس: ${existingTire.size} ← ${cleanSize}`);
    }
    if ((existingTire.condition || 'new') !== nextCondition) {
      changes.push(`الحالة: ${existingTire.condition || 'new'} ← ${nextCondition}`);
    }

    if (changes.length === 0) {
      return res.json({ data: existingTire, error: null });
    }

    const adminUid = req.dbUser.uid;
    const adminName = req.dbUser.name || req.dbUser.email || 'مسؤول';
    const now = new Date();

    const updatedTire = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(tires)
        .set({
          serialNumber: cleanSerial,
          brand: cleanBrand,
          size: cleanSize,
          condition: nextCondition,
        })
        .where(eq(tires.id, tireId))
        .returning();

      if (existingTire.receivingVoucherId) {
        await tx
          .update(receivingVoucherItems)
          .set({
            serialNumber: cleanSerial,
            brand: cleanBrand,
            size: cleanSize,
            condition: nextCondition,
          })
          .where(eq(receivingVoucherItems.tireId, tireId));
      }

      await tx.insert(logs).values({
        id: crypto.randomUUID(),
        vehicleId: null,
        positionIndex: 0,
        tireId: row.id,
        tireSerialNumber: row.serialNumber,
        action: 'update',
        techId: adminUid,
        techName: adminName,
        driverId: null,
        driverName: null,
        timestamp: now,
        notes: `تعديل بيانات عجلة في المخزن بواسطة المسؤول (${changes.join(' | ')})`,
        createdAt: now,
      });

      return row;
    });

    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });
    if (existingTire.receivingVoucherId) {
      dbEventEmitter.emit('db_changes', { table: 'receiving_voucher_items', event: 'UPDATE' });
    }

    return res.json({ data: updatedTire, error: null });
  } catch (error: any) {
    console.error('Failed to update stock tire:', error);
    return res.status(500).json({
      data: null,
      error: 'حدث خطأ أثناء تعديل بيانات العجلة',
    });
  }
});

// ==========================================
// ADMIN ONLY: DELETE STOCK TIRE
// ==========================================
app.delete('/api/tires/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res.status(403).json({
        data: null,
        error: 'صلاحيات المسؤول مطلوبة لحذف عجلة من المخزن',
      });
    }

    const tireId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!tireId) {
      return res.status(400).json({ data: null, error: 'معرف العجلة غير صالح' });
    }

    const db = getDb();
    const [existingTire] = await db.select().from(tires).where(eq(tires.id, tireId)).limit(1);
    if (!existingTire) {
      return res.status(404).json({ data: null, error: 'العجلة المطلوبة غير موجودة' });
    }

    if (existingTire.status !== 'stock') {
      const statusLabel = existingTire.status === 'mounted' ? 'مركبة على مركبة' : 'متلفة';
      return res.status(409).json({
        data: null,
        error: `لا يمكن حذف هذه العجلة لأنها ${statusLabel} حالياً. يمكن حذف العجلات الموجودة في المخزن فقط.`,
      });
    }

    const adminUid = req.dbUser.uid;
    const adminName = req.dbUser.name || req.dbUser.email || 'مسؤول';
    const now = new Date();
    let affectedVoucherId: string | null = existingTire.receivingVoucherId || null;

    await db.transaction(async (tx) => {
      const linkedVoucherItems = await tx
        .select({ id: receivingVoucherItems.id, voucherId: receivingVoucherItems.voucherId })
        .from(receivingVoucherItems)
        .where(eq(receivingVoucherItems.tireId, tireId));

      if (linkedVoucherItems.length > 0) {
        affectedVoucherId = linkedVoucherItems[0].voucherId;
        await tx
          .delete(receivingVoucherItems)
          .where(eq(receivingVoucherItems.tireId, tireId));

        const remainingItems = await tx
          .select({ id: receivingVoucherItems.id })
          .from(receivingVoucherItems)
          .where(eq(receivingVoucherItems.voucherId, affectedVoucherId));

        await tx
          .update(receivingVouchers)
          .set({ totalTires: remainingItems.length })
          .where(eq(receivingVouchers.id, affectedVoucherId));
      }

      await tx.delete(tires).where(eq(tires.id, tireId));

      await tx.insert(logs).values({
        id: crypto.randomUUID(),
        vehicleId: null,
        positionIndex: 0,
        tireId: existingTire.id,
        tireSerialNumber: existingTire.serialNumber,
        action: 'delete',
        techId: adminUid,
        techName: adminName,
        driverId: null,
        driverName: null,
        timestamp: now,
        notes: `حذف العجلة #${existingTire.serialNumber} (${existingTire.brand || '-'} · ${existingTire.size || '-'}) نهائياً من المخزن بواسطة المسؤول`,
        createdAt: now,
      });
    });

    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'DELETE' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });
    if (affectedVoucherId) {
      dbEventEmitter.emit('db_changes', { table: 'receiving_vouchers', event: 'UPDATE' });
      dbEventEmitter.emit('db_changes', { table: 'receiving_voucher_items', event: 'DELETE' });
    }

    return res.json({ data: { deletedId: tireId }, error: null });
  } catch (error: any) {
    console.error('Failed to delete stock tire:', error);
    return res.status(500).json({
      data: null,
      error: 'حدث خطأ أثناء حذف العجلة من المخزن',
    });
  }
});

// ==========================================
// ADMIN ONLY: CANCEL SCRAP (RETURN TO STOCK OR REINSTALL ON VEHICLE)
// ==========================================
app.post('/api/tires/:id/cancel-scrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res.status(403).json({
        data: null,
        error: 'صلاحيات المسؤول مطلوبة لإلغاء إتلاف العجلة',
      });
    }

    const tireId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!tireId) {
      return res.status(400).json({ data: null, error: 'معرف العجلة غير صالح' });
    }

    const { destination, condition, vehicleId, positionIndex, mileageAtInstall, reason, timestamp } =
      req.body || {};

    if (destination !== 'stock' && destination !== 'mount') {
      return res.status(400).json({
        data: null,
        error: 'يرجى اختيار وجهة إرجاع العجلة (المخزن أو إعادة التركيب على مركبة)',
      });
    }

    const resolvedCondition =
      typeof condition === 'string' && condition.trim() ? condition.trim() : 'used';
    if (!ALLOWED_TIRE_CONDITIONS.has(resolvedCondition)) {
      return res.status(400).json({ data: null, error: 'حالة العجلة المختارة غير صالحة' });
    }

    const cleanReason =
      typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : null;

    const eventDate = timestamp ? new Date(String(timestamp)) : new Date();
    if (Number.isNaN(eventDate.getTime())) {
      return res.status(400).json({ data: null, error: 'تاريخ العملية غير صالح' });
    }

    const conditionLabelsAr: Record<string, string> = {
      new: 'جديدة',
      used: 'مستعملة',
      worn: 'متآكلة',
      damaged: 'متضررة',
    };
    const conditionAr = conditionLabelsAr[resolvedCondition] || resolvedCondition;

    const db = getDb();
    const [tire] = await db.select().from(tires).where(eq(tires.id, tireId)).limit(1);
    if (!tire) {
      return res.status(404).json({ data: null, error: 'العجلة المطلوبة غير موجودة' });
    }

    if (tire.status !== 'scrap') {
      return res.status(400).json({
        data: null,
        error: 'هذه العجلة ليست في حالة إتلاف حالياً',
      });
    }

    const adminUid = req.dbUser.uid;
    const adminName = req.dbUser.name || req.dbUser.email || 'مسؤول';
    const now = new Date();

    if (destination === 'stock') {
      const noteText = `إلغاء إتلاف العجلة #${tire.serialNumber} وإرجاعها إلى المخزن (الحالة: ${conditionAr})${
        cleanReason ? ` — ${cleanReason}` : ''
      }`;

      const updatedTire = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(tires)
          .set({
            status: 'stock',
            condition: resolvedCondition,
            currentVehicleId: null,
            currentPosition: null,
            scrapReason: null,
            scrappedAt: null,
            scrapImageUrl: null,
          })
          .where(eq(tires.id, tire.id))
          .returning();

        await tx.insert(logs).values({
          id: crypto.randomUUID(),
          vehicleId: null,
          positionIndex: 0,
          tireId: tire.id,
          tireSerialNumber: tire.serialNumber,
          action: 'update',
          techId: adminUid,
          techName: adminName,
          driverId: null,
          driverName: null,
          timestamp: eventDate,
          notes: noteText,
          createdAt: now,
        });

        return row;
      });

      dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
      dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });

      return res.json({
        data: { tire: updatedTire, destination: 'stock' },
        error: null,
      });
    }

    // destination === 'mount'
    const cleanVehicleId = typeof vehicleId === 'string' ? vehicleId.trim() : '';
    if (!cleanVehicleId) {
      return res.status(400).json({
        data: null,
        error: 'يرجى اختيار المركبة المراد إعادة تركيب العجلة عليها',
      });
    }

    const parsedPosition = Number(positionIndex);
    if (!Number.isInteger(parsedPosition)) {
      return res.status(400).json({
        data: null,
        error: 'يرجى اختيار موضع تركيب صالح للعجلة',
      });
    }

    let parsedMileage: number | null = tire.mileageAtInstall ?? null;
    if (mileageAtInstall !== undefined && mileageAtInstall !== null && mileageAtInstall !== '') {
      const numMileage = Number(mileageAtInstall);
      if (!Number.isFinite(numMileage) || numMileage < 0) {
        return res.status(400).json({ data: null, error: 'قراءة العداد المدخلة غير صالحة' });
      }
      parsedMileage = Math.trunc(numMileage);
    }

    const [targetVehicle] = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.id, cleanVehicleId))
      .limit(1);

    if (!targetVehicle) {
      return res.status(404).json({ data: null, error: 'المركبة المختارة غير موجودة' });
    }

    if (!isValidVehiclePosition(targetVehicle.layoutType, parsedPosition)) {
      return res.status(400).json({
        data: null,
        error: 'الموضع المختار غير صالح لمخطط هذه المركبة',
      });
    }

    const [occupant] = await db
      .select({ id: tires.id, serialNumber: tires.serialNumber })
      .from(tires)
      .where(
        and(
          eq(tires.currentVehicleId, targetVehicle.id),
          eq(tires.status, 'mounted'),
          eq(tires.currentPosition, parsedPosition)
        )
      )
      .limit(1);

    if (occupant) {
      return res.status(409).json({
        data: null,
        error: `الموضع المختار مشغول حالياً بالعجلة #${occupant.serialNumber}. يرجى اختيار موضع فارغ.`,
      });
    }

    let driverId: string | null = null;
    let driverName: string | null = null;
    if (targetVehicle.driverId) {
      const [dr] = await db
        .select({ id: drivers.id, name: drivers.name })
        .from(drivers)
        .where(eq(drivers.id, targetVehicle.driverId))
        .limit(1);
      if (dr) {
        driverId = dr.id;
        driverName = dr.name;
      }
    }

    const posLabel = formatTirePosition(parsedPosition);
    const noteText = `إلغاء إتلاف العجلة #${tire.serialNumber} وإعادة تركيبها على المركبة ${targetVehicle.plateNumber} (${posLabel} — الحالة: ${conditionAr})${
      cleanReason ? ` — ${cleanReason}` : ''
    }`;

    const updatedTire = await db.transaction(async (tx) => {
      // Re-verify slot inside transaction to prevent race conditions
      const [slotCheck] = await tx
        .select({ id: tires.id, serialNumber: tires.serialNumber })
        .from(tires)
        .where(
          and(
            eq(tires.currentVehicleId, targetVehicle.id),
            eq(tires.status, 'mounted'),
            eq(tires.currentPosition, parsedPosition)
          )
        )
        .limit(1);

      if (slotCheck) {
        const conflictErr: any = new Error(
          `الموضع المختار مشغول حالياً بالعجلة #${slotCheck.serialNumber}. يرجى اختيار موضع فارغ.`
        );
        conflictErr.statusCode = 409;
        throw conflictErr;
      }

      const [row] = await tx
        .update(tires)
        .set({
          status: 'mounted',
          condition: resolvedCondition,
          currentVehicleId: targetVehicle.id,
          currentPosition: parsedPosition,
          mileageAtInstall: parsedMileage,
          scrapReason: null,
          scrappedAt: null,
          scrapImageUrl: null,
        })
        .where(eq(tires.id, tire.id))
        .returning();

      await tx.insert(logs).values({
        id: crypto.randomUUID(),
        vehicleId: targetVehicle.id,
        positionIndex: parsedPosition,
        tireId: tire.id,
        tireSerialNumber: tire.serialNumber,
        action: 'install',
        techId: adminUid,
        techName: adminName,
        driverId,
        driverName,
        timestamp: eventDate,
        notes: noteText,
        createdAt: now,
      });

      return row;
    });

    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'INSERT' });

    return res.json({
      data: {
        tire: updatedTire,
        destination: 'mount',
        vehicleId: targetVehicle.id,
        vehiclePlate: targetVehicle.plateNumber,
        positionIndex: parsedPosition,
      },
      error: null,
    });
  } catch (error: any) {
    if (error?.statusCode === 409) {
      return res.status(409).json({ data: null, error: error.message });
    }
    console.error('Failed to cancel tire scrap:', error);
    return res.status(500).json({
      data: null,
      error: 'حدث خطأ أثناء إلغاء إتلاف العجلة',
    });
  }
});

// ==========================================
// ADMIN ONLY: REVERT / UNDO TIRE ACTION (AS IF IT NEVER HAPPENED)
// Deletes the target log record and restores the tire's exact previous state
// ==========================================
const REVERTIBLE_LOG_ACTIONS = new Set(['install', 'scrap', 'remove', 'rotate']);

interface ComputedRevertPlan {
  targetLog: typeof logs.$inferSelect;
  tire: typeof tires.$inferSelect;
  targetStatus: 'stock' | 'mounted';
  targetVehicleId: string | null;
  targetVehiclePlate: string | null;
  targetPosition: number | null;
  targetPositionLabel: string | null;
  restoredCondition: string;
  slotOccupied: boolean;
  occupantSerial: string | null;
  canFallbackToStock: boolean;
  summaryAr: string;
}

class RevertConflictError extends Error {
  statusCode: number;
  code: string;
  details?: Record<string, any>;

  constructor(
    message: string,
    statusCode = 409,
    code = 'REVERT_CONFLICT',
    details?: Record<string, any>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

async function computeLogRevertPlan(
  dbOrTx: ReturnType<typeof getDb>,
  logId: string,
  fallbackToStockIfOccupied = false
): Promise<ComputedRevertPlan> {
  const [targetLog] = await dbOrTx.select().from(logs).where(eq(logs.id, logId)).limit(1);
  if (!targetLog) {
    throw new RevertConflictError('السجل المطلوب إلغاؤه غير موجود', 404, 'LOG_NOT_FOUND');
  }

  if (!REVERTIBLE_LOG_ACTIONS.has(targetLog.action)) {
    throw new RevertConflictError(
      'يمكن إلغاء عمليات التركيب أو الإتلاف أو الفك أو التدوير فقط',
      400,
      'ACTION_NOT_REVERTIBLE'
    );
  }

  if (!targetLog.tireId) {
    throw new RevertConflictError(
      'لا يمكن إلغاء هذا السجل لعدم ارتباطه بمعرف عجلة صالح',
      400,
      'MISSING_TIRE_ID'
    );
  }

  const [tire] = await dbOrTx
    .select()
    .from(tires)
    .where(eq(tires.id, targetLog.tireId))
    .limit(1);

  if (!tire) {
    throw new RevertConflictError('العجلة المرتبطة بهذا السجل غير موجودة', 404, 'TIRE_NOT_FOUND');
  }

  // Fetch all state-changing logs for this tire ordered newest-first
  const stateLogs = await dbOrTx
    .select()
    .from(logs)
    .where(
      and(
        eq(logs.tireId, tire.id),
        inArray(logs.action, ['install', 'rotate', 'remove', 'scrap'])
      )
    )
    .orderBy(desc(logs.timestamp), desc(logs.createdAt), desc(logs.id));

  // Verify targetLog is the latest state-changing log for this tire (or matches active state with no newer createdAt)
  const latestByTimestamp = stateLogs[0];
  const latestByCreated = [...stateLogs].sort((a, b) => {
    const cDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (cDiff !== 0) return cDiff;
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  })[0];

  const isLatestLog =
    (latestByTimestamp && latestByTimestamp.id === targetLog.id) ||
    (latestByCreated && latestByCreated.id === targetLog.id);

  if (!isLatestLog) {
    throw new RevertConflictError(
      'لا يمكن إلغاء هذه العملية لوجود عملية أحدث مسجلة على نفس العجلة. يرجى إلغاء أحدث عملية على العجلة أولاً.',
      409,
      'NEWER_ACTION_EXISTS'
    );
  }

  // Verify tire's current status matches the log action being undone
  if ((targetLog.action === 'install' || targetLog.action === 'rotate') && tire.status !== 'mounted') {
    throw new RevertConflictError(
      'العجلة لم تعد في حالة تركيب حالياً، يرجى إلغاء الحالة الحالية لها أولاً',
      409,
      'STATUS_MISMATCH'
    );
  }
  if (targetLog.action === 'scrap' && tire.status !== 'scrap') {
    throw new RevertConflictError(
      'هذه العجلة ليست في حالة إتلاف حالياً',
      409,
      'STATUS_MISMATCH'
    );
  }
  if (targetLog.action === 'remove' && tire.status !== 'stock') {
    throw new RevertConflictError(
      'العجلة لم تعد في المخزن حالياً، يرجى إلغاء العملية الأحدث أولاً',
      409,
      'STATUS_MISMATCH'
    );
  }

  const remainingStateLogs = stateLogs.filter((l) => l.id !== targetLog.id);
  const prevStateLog = remainingStateLogs[0] || null;

  // Resolve original condition when reverting scrap (or returning to stock)
  let restoredCondition = tire.condition || 'used';
  if (targetLog.action === 'scrap' && restoredCondition === 'damaged') {
    const [voucherItem] = await dbOrTx
      .select({ condition: receivingVoucherItems.condition })
      .from(receivingVoucherItems)
      .where(eq(receivingVoucherItems.tireId, tire.id))
      .limit(1);

    const hadPriorMount = remainingStateLogs.some(
      (l) => l.action === 'install' || l.action === 'rotate'
    );
    if (!hadPriorMount && voucherItem?.condition && ALLOWED_TIRE_CONDITIONS.has(voucherItem.condition)) {
      restoredCondition = voucherItem.condition;
    } else {
      restoredCondition = hadPriorMount ? 'used' : 'new';
    }
  } else if (targetLog.action === 'install' && remainingStateLogs.length === 0) {
    const [voucherItem] = await dbOrTx
      .select({ condition: receivingVoucherItems.condition })
      .from(receivingVoucherItems)
      .where(eq(receivingVoucherItems.tireId, tire.id))
      .limit(1);
    if (voucherItem?.condition && ALLOWED_TIRE_CONDITIONS.has(voucherItem.condition)) {
      restoredCondition = voucherItem.condition;
    }
  }

  // Determine desired restored destination
  let desiredStatus: 'stock' | 'mounted' = 'stock';
  let desiredVehicleId: string | null = null;
  let desiredPosition: number | null = null;

  if (targetLog.action === 'install') {
    // Undoing an installation returns tire to prior state (normally stock)
    if (
      prevStateLog &&
      (prevStateLog.action === 'install' || prevStateLog.action === 'rotate') &&
      prevStateLog.vehicleId
    ) {
      desiredStatus = 'mounted';
      desiredVehicleId = prevStateLog.vehicleId;
      desiredPosition = prevStateLog.positionIndex ?? 0;
    } else {
      desiredStatus = 'stock';
    }
  } else if (targetLog.action === 'rotate') {
    // Undoing a rotation/replacement returns tire to its prior vehicle/position or stock
    if (
      prevStateLog &&
      (prevStateLog.action === 'install' || prevStateLog.action === 'rotate') &&
      prevStateLog.vehicleId
    ) {
      desiredStatus = 'mounted';
      desiredVehicleId = prevStateLog.vehicleId;
      desiredPosition = prevStateLog.positionIndex ?? 0;
    } else {
      desiredStatus = 'stock';
    }
  } else if (targetLog.action === 'remove') {
    // Undoing a removal remounts the tire on the vehicle/position from which it was removed
    if (targetLog.vehicleId) {
      desiredStatus = 'mounted';
      desiredVehicleId = targetLog.vehicleId;
      desiredPosition = targetLog.positionIndex ?? 0;
    } else if (
      prevStateLog &&
      (prevStateLog.action === 'install' || prevStateLog.action === 'rotate') &&
      prevStateLog.vehicleId
    ) {
      desiredStatus = 'mounted';
      desiredVehicleId = prevStateLog.vehicleId;
      desiredPosition = prevStateLog.positionIndex ?? 0;
    } else {
      desiredStatus = 'stock';
    }
  } else if (targetLog.action === 'scrap') {
    // Undoing a scrap restores mounted vehicle/position if scrapped from a vehicle, else stock
    if (targetLog.vehicleId) {
      desiredStatus = 'mounted';
      desiredVehicleId = targetLog.vehicleId;
      desiredPosition = targetLog.positionIndex ?? 0;
    } else if (
      prevStateLog &&
      (prevStateLog.action === 'install' || prevStateLog.action === 'rotate') &&
      prevStateLog.vehicleId
    ) {
      desiredStatus = 'mounted';
      desiredVehicleId = prevStateLog.vehicleId;
      desiredPosition = prevStateLog.positionIndex ?? 0;
    } else {
      desiredStatus = 'stock';
    }
  }

  let targetVehiclePlate: string | null = null;
  let targetPositionLabel: string | null = null;
  let slotOccupied = false;
  let occupantSerial: string | null = null;
  const canFallbackToStock = targetLog.action === 'scrap' || targetLog.action === 'rotate';

  if (desiredStatus === 'mounted' && desiredVehicleId && desiredPosition !== null) {
    const [targetVehicle] = await dbOrTx
      .select({ id: vehicles.id, plateNumber: vehicles.plateNumber, layoutType: vehicles.layoutType })
      .from(vehicles)
      .where(eq(vehicles.id, desiredVehicleId))
      .limit(1);

    if (!targetVehicle || !isValidVehiclePosition(targetVehicle.layoutType, desiredPosition)) {
      // Original vehicle no longer exists — fall back to stock cleanly
      desiredStatus = 'stock';
      desiredVehicleId = null;
      desiredPosition = null;
    } else {
      targetVehiclePlate = targetVehicle.plateNumber;
      targetPositionLabel = formatTirePosition(desiredPosition, { short: true });

      const [occupant] = await dbOrTx
        .select({ id: tires.id, serialNumber: tires.serialNumber })
        .from(tires)
        .where(
          and(
            eq(tires.currentVehicleId, targetVehicle.id),
            eq(tires.status, 'mounted'),
            eq(tires.currentPosition, desiredPosition),
            ne(tires.id, tire.id)
          )
        )
        .limit(1);

      if (occupant) {
        slotOccupied = true;
        occupantSerial = occupant.serialNumber;
      }
    }
  }

  // If slot is occupied and fallbackToStockIfOccupied is requested for scrap/rotate, redirect to stock
  if (slotOccupied && fallbackToStockIfOccupied && canFallbackToStock) {
    desiredStatus = 'stock';
    desiredVehicleId = null;
    desiredPosition = null;
    targetVehiclePlate = null;
    targetPositionLabel = null;
    slotOccupied = false;
    occupantSerial = null;
  }

  const summaryAr =
    desiredStatus === 'mounted' && targetVehiclePlate && targetPositionLabel
      ? `إعادة العجلة #${tire.serialNumber} إلى المركبة ${targetVehiclePlate} (${targetPositionLabel}) وحذف السجل نهائياً`
      : `إرجاع العجلة #${tire.serialNumber} إلى المخزن وحذف السجل نهائياً`;

  return {
    targetLog,
    tire,
    targetStatus: desiredStatus,
    targetVehicleId: desiredVehicleId,
    targetVehiclePlate,
    targetPosition: desiredPosition,
    targetPositionLabel,
    restoredCondition,
    slotOccupied,
    occupantSerial,
    canFallbackToStock,
    summaryAr,
  };
}

app.get('/api/admin/logs/:logId/revert-preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res.status(403).json({
        data: null,
        error: 'صلاحيات المسؤول مطلوبة لإلغاء العمليات',
      });
    }

    const logId = typeof req.params.logId === 'string' ? req.params.logId.trim() : '';
    if (!logId) {
      return res.status(400).json({ data: null, error: 'معرف السجل غير صالح' });
    }

    const db = getDb();
    const plan = await computeLogRevertPlan(db, logId, false);

    return res.json({
      data: {
        logId: plan.targetLog.id,
        action: plan.targetLog.action,
        tireId: plan.tire.id,
        tireSerialNumber: plan.tire.serialNumber,
        targetStatus: plan.targetStatus,
        targetVehicleId: plan.targetVehicleId,
        targetVehiclePlate: plan.targetVehiclePlate,
        targetPosition: plan.targetPosition,
        targetPositionLabel: plan.targetPositionLabel,
        restoredCondition: plan.restoredCondition,
        slotOccupied: plan.slotOccupied,
        occupantSerial: plan.occupantSerial,
        canFallbackToStock: plan.canFallbackToStock,
        summaryAr: plan.summaryAr,
      },
      error: null,
    });
  } catch (error: any) {
    if (error instanceof RevertConflictError) {
      return res.status(error.statusCode).json({
        data: null,
        error: error.message,
        code: error.code,
        details: error.details,
      });
    }
    console.error('Failed to preview log revert:', error);
    return res.status(500).json({
      data: null,
      error: 'تعذر فحص إمكانية إلغاء العملية',
    });
  }
});

app.post('/api/admin/logs/:logId/revert', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res.status(403).json({
        data: null,
        error: 'صلاحيات المسؤول مطلوبة لإلغاء العمليات',
      });
    }

    const logId = typeof req.params.logId === 'string' ? req.params.logId.trim() : '';
    if (!logId) {
      return res.status(400).json({ data: null, error: 'معرف السجل غير صالح' });
    }

    const fallbackToStockIfOccupied = Boolean(req.body?.fallbackToStockIfOccupied);
    const db = getDb();

    const result = await db.transaction(async (tx) => {
      const plan = await computeLogRevertPlan(tx as any, logId, fallbackToStockIfOccupied);

      if (plan.slotOccupied) {
        throw new RevertConflictError(
          `الموضع الأصلي (${plan.targetPositionLabel || ''}) في المركبة ${
            plan.targetVehiclePlate || ''
          } مشغول حالياً بالعجلة #${plan.occupantSerial || ''}. يرجى إلغاء تركيب العجلة الشاغلة أولاً${
            plan.canFallbackToStock ? ' أو اختيار إرجاع العجلة إلى المخزن مع حذف السجل.' : '.'
          }`,
          409,
          'SLOT_OCCUPIED',
          {
            occupantSerial: plan.occupantSerial,
            vehiclePlate: plan.targetVehiclePlate,
            positionLabel: plan.targetPositionLabel,
            canFallbackToStock: plan.canFallbackToStock,
          }
        );
      }

      const updateFields: Record<string, any> =
        plan.targetStatus === 'mounted'
          ? {
              status: 'mounted',
              condition: plan.restoredCondition,
              currentVehicleId: plan.targetVehicleId,
              currentPosition: plan.targetPosition,
              scrapReason: null,
              scrappedAt: null,
              scrapImageUrl: null,
            }
          : {
              status: 'stock',
              condition: plan.restoredCondition,
              currentVehicleId: null,
              currentPosition: null,
              mileageAtInstall: plan.targetLog.action === 'install' ? null : plan.tire.mileageAtInstall,
              scrapReason: null,
              scrappedAt: null,
              scrapImageUrl: null,
            };

      const [updatedTire] = await tx
        .update(tires)
        .set(updateFields)
        .where(eq(tires.id, plan.tire.id))
        .returning();

      // Permanently delete the cancelled log record so no trace remains in logs/reports
      await tx.delete(logs).where(eq(logs.id, plan.targetLog.id));

      return {
        updatedTire,
        plan,
      };
    });

    dbEventEmitter.emit('db_changes', { table: 'tires', event: 'UPDATE' });
    dbEventEmitter.emit('db_changes', { table: 'logs', event: 'DELETE' });

    return res.json({
      data: {
        tire: result.updatedTire,
        deletedLogId: result.plan.targetLog.id,
        revertedAction: result.plan.targetLog.action,
        targetStatus: result.plan.targetStatus,
        targetVehicleId: result.plan.targetVehicleId,
        targetVehiclePlate: result.plan.targetVehiclePlate,
        targetPosition: result.plan.targetPosition,
        targetPositionLabel: result.plan.targetPositionLabel,
        summaryAr: result.plan.summaryAr,
      },
      error: null,
    });
  } catch (error: any) {
    if (error instanceof RevertConflictError) {
      return res.status(error.statusCode).json({
        data: null,
        error: error.message,
        code: error.code,
        details: error.details,
      });
    }
    console.error('Failed to revert log action:', error);
    return res.status(500).json({
      data: null,
      error: 'حدث خطأ أثناء إلغاء العملية',
    });
  }
});

// ==========================================
// PROTECTED LOCAL POSTGRESQL QUERY ENDPOINT
// ==========================================
const ALLOWED_TABLES = new Set<TableName>([
  'profiles',
  'drivers',
  'vehicles',
  'tires',
  'logs',
  'receiving_vouchers',
  'receiving_voucher_items',
]);

app.post('/api/db/query', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { table, action, filters, order, limit, single, maybeSingle, payload, upsertOptions } = req.body;

    if (!ALLOWED_TABLES.has(table)) {
      return res.status(400).json({ data: null, error: { message: `Invalid table: ${table}` } });
    }

    if (
      (table === 'receiving_vouchers' || table === 'receiving_voucher_items') &&
      action !== 'select'
    ) {
      return res.status(403).json({
        data: null,
        error: { message: 'يجب إنشاء وصولات الاستلام عبر واجهة الاستلام المخصصة' },
      });
    }

    const isAdminUser = req.dbUser?.role === 'admin';
    let sanitizedPayload = payload;

    if (table === 'logs' && (action === 'update' || action === 'delete')) {
      if (!isAdminUser) {
        return res.status(403).json({
          data: null,
          error: { message: 'صلاحيات المسؤول مطلوبة لتعديل أو حذف السجلات' },
        });
      }
    }

    if (table === 'tires' && action === 'delete') {
      if (!isAdminUser) {
        return res.status(403).json({
          data: null,
          error: { message: 'صلاحيات المسؤول مطلوبة لحذف العجلات' },
        });
      }
    }

    if (table === 'profiles') {
      if (action === 'insert' || action === 'upsert' || action === 'delete') {
        if (!isAdminUser) {
          return res.status(403).json({ data: null, error: { message: 'صلاحيات غير كافية لإدارة الموظفين' } });
        }
      } else if (action === 'update') {
        if (!isAdminUser) {
          const targetsOwnProfile =
            Array.isArray(filters) &&
            filters.length === 1 &&
            filters[0]?.field === 'uid' &&
            filters[0]?.operator === 'eq' &&
            filters[0]?.value === req.dbUser?.uid;
          const payloadKeys = payload && typeof payload === 'object' ? Object.keys(payload) : [];
          const onlyNameUpdate = payloadKeys.length === 1 && payloadKeys[0] === 'name';
          if (!targetsOwnProfile || !onlyNameUpdate) {
            return res.status(403).json({ data: null, error: { message: 'صلاحيات غير كافية لتعديل بيانات الموظفين' } });
          }
          sanitizedPayload = { name: String(payload.name || '') };
        } else if (payload?.role !== undefined) {
          const ALLOWED_ROLES = new Set(['admin', 'tech', 'maintenance_manager']);
          if (!ALLOWED_ROLES.has(String(payload.role))) {
            return res.status(400).json({ data: null, error: { message: 'الصلاحية المحددة غير صالحة' } });
          }
        }
      }
    }

    const normalizeTextKey = (value: unknown) =>
      String(value ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
    const normalizePhoneKey = (value: unknown) =>
      String(value ?? '')
        .replace(/[\s\-().+]/g, '')
        .trim();

    if (table === 'drivers' && action === 'insert') {
      const items = Array.isArray(payload) ? payload : payload ? [payload] : [];
      if (items.length === 0) {
        return res.status(400).json({ data: null, error: { message: 'بيانات السائق مطلوبة' } });
      }

      const dbInstance = getDb();
      const existingDrivers = await dbInstance
        .select({
          id: drivers.id,
          name: drivers.name,
          phone: drivers.phone,
          licenseNumber: drivers.licenseNumber,
        })
        .from(drivers);

      const seenNames = new Set(existingDrivers.map((d) => normalizeTextKey(d.name)).filter(Boolean));
      const seenLicenses = new Set(
        existingDrivers.map((d) => normalizeTextKey(d.licenseNumber)).filter(Boolean)
      );
      const seenPhones = new Set(
        existingDrivers.map((d) => normalizePhoneKey(d.phone)).filter(Boolean)
      );

      for (const item of items) {
        const nameKey = normalizeTextKey(item?.name);
        if (!nameKey) {
          return res.status(400).json({ data: null, error: { message: 'يرجى إدخال اسم السائق' } });
        }
        if (seenNames.has(nameKey)) {
          return res.status(409).json({
            data: null,
            error: { message: 'يوجد سائق مسجل مسبقاً بنفس الاسم' },
          });
        }
        seenNames.add(nameKey);

        const rawLicense = item?.licenseNumber ?? item?.license_number;
        const licenseKey = normalizeTextKey(rawLicense);
        if (licenseKey) {
          if (seenLicenses.has(licenseKey)) {
            return res.status(409).json({
              data: null,
              error: { message: 'يوجد سائق مسجل مسبقاً بنفس رقم الرخصة' },
            });
          }
          seenLicenses.add(licenseKey);
        }

        const phoneKey = normalizePhoneKey(item?.phone);
        if (phoneKey) {
          if (seenPhones.has(phoneKey)) {
            return res.status(409).json({
              data: null,
              error: { message: 'يوجد سائق مسجل مسبقاً بنفس رقم الهاتف' },
            });
          }
          seenPhones.add(phoneKey);
        }
      }
    }

    if (table === 'drivers' && action === 'update') {
      if (!isAdminUser) {
        return res.status(403).json({
          data: null,
          error: { message: 'صلاحيات المسؤول مطلوبة لتعديل معلومات السائق' },
        });
      }

      const idFilter = Array.isArray(filters)
        ? filters.find((f: any) => f?.field === 'id' && f?.operator === 'eq' && typeof f?.value === 'string' && f.value.trim())
        : null;
      if (!idFilter) {
        return res.status(400).json({
          data: null,
          error: { message: 'معرف السائق مطلوب لإتمام التعديل' },
        });
      }

      if (!payload || typeof payload !== 'object') {
        return res.status(400).json({
          data: null,
          error: { message: 'بيانات التعديل غير صالحة' },
        });
      }

      const nextDriverPayload: Record<string, any> = {};
      if (payload.name !== undefined) {
        const cleanName = String(payload.name).trim().slice(0, 150);
        if (!cleanName) {
          return res.status(400).json({
            data: null,
            error: { message: 'يرجى إدخال اسم السائق' },
          });
        }
        nextDriverPayload.name = cleanName;
      }
      if (payload.phone !== undefined) {
        const cleanPhone = payload.phone === null ? null : String(payload.phone).trim().slice(0, 50);
        nextDriverPayload.phone = cleanPhone || null;
      }
      if (payload.licenseNumber !== undefined || payload.license_number !== undefined) {
        const rawLicense = payload.licenseNumber !== undefined ? payload.licenseNumber : payload.license_number;
        const cleanLicense = rawLicense === null ? null : String(rawLicense).trim().slice(0, 100);
        nextDriverPayload.licenseNumber = cleanLicense || null;
      }
      if (payload.notes !== undefined) {
        const cleanNotes = payload.notes === null ? null : String(payload.notes).trim().slice(0, 1000);
        nextDriverPayload.notes = cleanNotes || null;
      }

      const dbInstance = getDb();
      const otherDrivers = await dbInstance
        .select({
          id: drivers.id,
          name: drivers.name,
          phone: drivers.phone,
          licenseNumber: drivers.licenseNumber,
        })
        .from(drivers)
        .where(ne(drivers.id, idFilter.value));

      if (nextDriverPayload.name !== undefined) {
        const targetNameKey = normalizeTextKey(nextDriverPayload.name);
        if (otherDrivers.some((d) => normalizeTextKey(d.name) === targetNameKey)) {
          return res.status(409).json({
            data: null,
            error: { message: 'يوجد سائق آخر مسجل مسبقاً بنفس الاسم' },
          });
        }
      }

      if (nextDriverPayload.licenseNumber) {
        const targetLicenseKey = normalizeTextKey(nextDriverPayload.licenseNumber);
        if (otherDrivers.some((d) => normalizeTextKey(d.licenseNumber) === targetLicenseKey)) {
          return res.status(409).json({
            data: null,
            error: { message: 'يوجد سائق آخر مسجل مسبقاً بنفس رقم الرخصة' },
          });
        }
      }

      if (nextDriverPayload.phone) {
        const targetPhoneKey = normalizePhoneKey(nextDriverPayload.phone);
        if (otherDrivers.some((d) => normalizePhoneKey(d.phone) === targetPhoneKey)) {
          return res.status(409).json({
            data: null,
            error: { message: 'يوجد سائق آخر مسجل مسبقاً بنفس رقم الهاتف' },
          });
        }
      }

      sanitizedPayload = nextDriverPayload;
    }

    if (table === 'vehicles' && action === 'insert') {
      const items = Array.isArray(payload) ? payload : payload ? [payload] : [];
      if (items.length === 0) {
        return res.status(400).json({ data: null, error: { message: 'بيانات المركبة مطلوبة' } });
      }

      const dbInstance = getDb();
      const existingVehicles = await dbInstance
        .select({ id: vehicles.id, plateNumber: vehicles.plateNumber })
        .from(vehicles);
      const seenPlates = new Set(
        existingVehicles.map((v) => normalizeTextKey(v.plateNumber)).filter(Boolean)
      );

      for (const item of items) {
        const rawPlate = item?.plateNumber ?? item?.plate_number;
        const plateKey = normalizeTextKey(rawPlate);
        if (!plateKey) {
          return res.status(400).json({ data: null, error: { message: 'يرجى إدخال رقم اللوحة' } });
        }
        if (seenPlates.has(plateKey)) {
          return res.status(409).json({
            data: null,
            error: { message: 'توجد مركبة مسجلة مسبقاً بنفس رقم اللوحة' },
          });
        }
        seenPlates.add(plateKey);
      }
    }

    if (table === 'vehicles' && action === 'update') {
      const payloadKeys = payload && typeof payload === 'object' ? Object.keys(payload) : [];
      const onlyDriverUpdate =
        payloadKeys.length > 0 &&
        payloadKeys.every((k) => k === 'driverId' || k === 'driver_id');

      if (!onlyDriverUpdate) {
        if (!isAdminUser) {
          return res.status(403).json({
            data: null,
            error: { message: 'صلاحيات المسؤول مطلوبة لتعديل تفاصيل المركبة' },
          });
        }

        const idFilter = Array.isArray(filters)
          ? filters.find((f: any) => f?.field === 'id' && f?.operator === 'eq' && typeof f?.value === 'string' && f.value.trim())
          : null;
        if (!idFilter) {
          return res.status(400).json({
            data: null,
            error: { message: 'معرف المركبة مطلوب لإتمام التعديل' },
          });
        }

        const rawPlate = payload?.plateNumber ?? payload?.plate_number;
        if (rawPlate !== undefined) {
          const plateKey = normalizeTextKey(rawPlate);
          if (!plateKey) {
            return res.status(400).json({
              data: null,
              error: { message: 'يرجى إدخال رقم اللوحة' },
            });
          }

          const dbInstance = getDb();
          const otherVehicles = await dbInstance
            .select({ id: vehicles.id, plateNumber: vehicles.plateNumber })
            .from(vehicles)
            .where(ne(vehicles.id, idFilter.value));

          if (otherVehicles.some((v) => normalizeTextKey(v.plateNumber) === plateKey)) {
            return res.status(409).json({
              data: null,
              error: { message: 'توجد مركبة أخرى مسجلة مسبقاً بنفس رقم اللوحة' },
            });
          }
        }

        const rawLayout = payload?.layoutType ?? payload?.layout_type;
        if (rawLayout !== undefined) {
          const layoutKey = String(rawLayout).trim();
          if (!VEHICLE_LAYOUTS[layoutKey]) {
            return res.status(400).json({
              data: null,
              error: { message: 'مخطط العجلات المختار غير صالح' },
            });
          }

          const newSlotCount = getLayoutTireCount(layoutKey);
          const dbInstance = getDb();
          const mountedOnVehicle = await dbInstance
            .select({ currentPosition: tires.currentPosition })
            .from(tires)
            .where(and(eq(tires.currentVehicleId, idFilter.value), eq(tires.status, 'mounted')));

          const outOfBounds = mountedOnVehicle.some(
            (t) =>
              t.currentPosition !== null &&
              t.currentPosition !== undefined &&
              !isSparePosition(t.currentPosition) &&
              t.currentPosition >= newSlotCount
          );
          if (outOfBounds) {
            return res.status(400).json({
              data: null,
              error: {
                message:
                  'لا يمكن تغيير مخطط العجلات لعدد أقل مع وجود عجلات مركبة في المواضع الإضافية. يرجى فكها أولاً.',
              },
            });
          }
        }
      }
    }

    const result = await executeDbQuery({
      table,
      action,
      filters,
      order,
      limit,
      single,
      maybeSingle,
      payload: sanitizedPayload,
      upsertOptions,
    });

    if (result.notFound) {
      return res.status(404).json({ data: null, error: { message: 'Record not found' } });
    }

    if (action !== 'select') {
      dbEventEmitter.emit('db_changes', { table, event: action.toUpperCase() });
    }

    let responseData = result.data;
    if (table === 'profiles' && action === 'select' && !isAdminUser && responseData) {
      const redactProfile = (row: any) =>
        row && typeof row === 'object'
          ? {
              uid: row.uid,
              id: row.id ?? row.uid,
              name: row.name,
              role: row.role,
              createdAt: row.createdAt,
              created_at: row.created_at,
            }
          : row;
      responseData = Array.isArray(responseData)
        ? responseData.map(redactProfile)
        : redactProfile(responseData);
    }

    return res.json({ data: responseData, error: null });
  } catch (error: any) {
    if (error instanceof RepositoryValidationError) {
      return res.status(error.statusCode).json({ data: null, error: { message: error.message } });
    }
    console.error('PostgreSQL API query error:', error);
    return res.status(500).json({ data: null, error: { message: error.message || 'Database error' } });
  }
});

// ==========================================
// START SERVER
// ==========================================
async function startApp() {
  await ensureLocalPostgresSchema();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Truck Tire Fleet app listening on port ${PORT}`);
  });
}

startApp();
