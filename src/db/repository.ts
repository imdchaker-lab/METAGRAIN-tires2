import crypto from 'crypto';
import { and, asc, desc, eq, inArray, ne, SQL } from 'drizzle-orm';
import { getDb } from './index.ts';
import { drivers, logs, receivingVoucherItems, receivingVouchers, tires, users, vehicles } from './schema.ts';

export type TableName =
  | 'profiles'
  | 'drivers'
  | 'vehicles'
  | 'tires'
  | 'logs'
  | 'receiving_vouchers'
  | 'receiving_voucher_items';

export interface QueryFilter {
  field: string;
  operator: 'eq' | 'neq' | 'in';
  value: any;
}

export interface QueryOrder {
  column: string;
  ascending: boolean;
}

export interface QueryParams {
  table: TableName;
  action: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  filters?: QueryFilter[];
  order?: QueryOrder[];
  limit?: number | null;
  single?: boolean;
  maybeSingle?: boolean;
  payload?: any;
  upsertOptions?: { onConflict?: string };
}

const tableRegistry = {
  profiles: users,
  drivers: drivers,
  vehicles: vehicles,
  tires: tires,
  logs: logs,
  receiving_vouchers: receivingVouchers,
  receiving_voucher_items: receivingVoucherItems,
} as const;

const columnMaps: Record<TableName, Record<string, any>> = {
  profiles: {
    id: users.id,
    uid: users.uid,
    email: users.email,
    name: users.name,
    role: users.role,
    created_at: users.createdAt,
    createdAt: users.createdAt,
  },
  drivers: {
    id: drivers.id,
    name: drivers.name,
    phone: drivers.phone,
    licenseNumber: drivers.licenseNumber,
    license_number: drivers.licenseNumber,
    notes: drivers.notes,
    created_at: drivers.createdAt,
    createdAt: drivers.createdAt,
  },
  vehicles: {
    id: vehicles.id,
    plateNumber: vehicles.plateNumber,
    plate_number: vehicles.plateNumber,
    brand: vehicles.brand,
    type: vehicles.type,
    layoutType: vehicles.layoutType,
    layout_type: vehicles.layoutType,
    driverId: vehicles.driverId,
    driver_id: vehicles.driverId,
    created_at: vehicles.createdAt,
    createdAt: vehicles.createdAt,
  },
  tires: {
    id: tires.id,
    serialNumber: tires.serialNumber,
    serial_number: tires.serialNumber,
    brand: tires.brand,
    size: tires.size,
    status: tires.status,
    condition: tires.condition,
    currentVehicleId: tires.currentVehicleId,
    current_vehicle_id: tires.currentVehicleId,
    currentPosition: tires.currentPosition,
    current_position: tires.currentPosition,
    mileageAtInstall: tires.mileageAtInstall,
    mileage_at_install: tires.mileageAtInstall,
    scrapReason: tires.scrapReason,
    scrap_reason: tires.scrapReason,
    scrappedAt: tires.scrappedAt,
    scrapped_at: tires.scrappedAt,
    scrapImageUrl: tires.scrapImageUrl,
    scrap_image_url: tires.scrapImageUrl,
    receivingVoucherId: tires.receivingVoucherId,
    receiving_voucher_id: tires.receivingVoucherId,
    created_at: tires.createdAt,
    createdAt: tires.createdAt,
  },
  logs: {
    id: logs.id,
    vehicleId: logs.vehicleId,
    vehicle_id: logs.vehicleId,
    positionIndex: logs.positionIndex,
    position_index: logs.positionIndex,
    tireId: logs.tireId,
    tire_id: logs.tireId,
    tireSerialNumber: logs.tireSerialNumber,
    tire_serial_number: logs.tireSerialNumber,
    action: logs.action,
    techId: logs.techId,
    tech_id: logs.techId,
    techName: logs.techName,
    tech_name: logs.techName,
    driverId: logs.driverId,
    driver_id: logs.driverId,
    driverName: logs.driverName,
    driver_name: logs.driverName,
    timestamp: logs.timestamp,
    notes: logs.notes,
    created_at: logs.createdAt,
    createdAt: logs.createdAt,
  },
  receiving_vouchers: {
    id: receivingVouchers.id,
    voucherNumber: receivingVouchers.voucherNumber,
    voucher_number: receivingVouchers.voucherNumber,
    supplierName: receivingVouchers.supplierName,
    supplier_name: receivingVouchers.supplierName,
    supplierPhone: receivingVouchers.supplierPhone,
    supplier_phone: receivingVouchers.supplierPhone,
    invoiceNumber: receivingVouchers.invoiceNumber,
    invoice_number: receivingVouchers.invoiceNumber,
    deliveredBy: receivingVouchers.deliveredBy,
    delivered_by: receivingVouchers.deliveredBy,
    receivedDate: receivingVouchers.receivedDate,
    received_date: receivingVouchers.receivedDate,
    totalTires: receivingVouchers.totalTires,
    total_tires: receivingVouchers.totalTires,
    receivedById: receivingVouchers.receivedById,
    received_by_id: receivingVouchers.receivedById,
    receivedByName: receivingVouchers.receivedByName,
    received_by_name: receivingVouchers.receivedByName,
    receiptImageUrl: receivingVouchers.receiptImageUrl,
    receipt_image_url: receivingVouchers.receiptImageUrl,
    notes: receivingVouchers.notes,
    created_at: receivingVouchers.createdAt,
    createdAt: receivingVouchers.createdAt,
  },
  receiving_voucher_items: {
    id: receivingVoucherItems.id,
    voucherId: receivingVoucherItems.voucherId,
    voucher_id: receivingVoucherItems.voucherId,
    tireId: receivingVoucherItems.tireId,
    tire_id: receivingVoucherItems.tireId,
    serialNumber: receivingVoucherItems.serialNumber,
    serial_number: receivingVoucherItems.serialNumber,
    brand: receivingVoucherItems.brand,
    size: receivingVoucherItems.size,
    condition: receivingVoucherItems.condition,
    created_at: receivingVoucherItems.createdAt,
    createdAt: receivingVoucherItems.createdAt,
  },
};

function buildWhereClause(table: TableName, filters?: QueryFilter[]): SQL | undefined {
  if (!filters || filters.length === 0) return undefined;
  const cols = columnMaps[table];
  const conditions: SQL[] = [];

  for (const filter of filters) {
    const col = cols[filter.field];
    if (!col) continue;

    if (filter.operator === 'eq') {
      conditions.push(eq(col, filter.value));
    } else if (filter.operator === 'neq') {
      conditions.push(ne(col, filter.value));
    } else if (filter.operator === 'in') {
      if (Array.isArray(filter.value) && filter.value.length > 0) {
        conditions.push(inArray(col, filter.value));
      } else {
        return eq(col, '__NO_MATCH__');
      }
    }
  }

  if (conditions.length === 0) return undefined;
  return conditions.length === 1 ? conditions[0] : and(...conditions);
}

function serializeRow(table: TableName, row: any) {
  if (!row) return row;
  const out: any = { ...row };
  delete out.passwordHash;
  if (out.createdAt instanceof Date) {
    out.createdAt = out.createdAt.toISOString();
    out.created_at = out.createdAt;
  }
  if (out.timestamp instanceof Date) {
    out.timestamp = out.timestamp.toISOString();
  }
  if (out.scrappedAt instanceof Date) {
    out.scrappedAt = out.scrappedAt.toISOString();
    out.scrapped_at = out.scrappedAt;
  }
  if (out.receivedDate instanceof Date) {
    out.receivedDate = out.receivedDate.toISOString();
    out.received_date = out.receivedDate;
  }
  if (table === 'profiles' && out.uid) {
    out.id = out.uid;
  }
  return out;
}

const SAFE_UPLOAD_URL_REGEX = /^\/api\/uploads\/(voucher|scrap)_[a-f0-9-]{36}\.(jpg|png|webp)$/;

function sanitizeUploadUrl(value: unknown, expectedCategory?: 'voucher' | 'scrap'): string | null {
  if (value === null || value === undefined || value === '') return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const match = SAFE_UPLOAD_URL_REGEX.exec(trimmed);
  if (!match) {
    throw new Error('رابط الصورة غير صالح');
  }
  if (expectedCategory && match[1] !== expectedCategory) {
    throw new Error('فئة رابط الصورة غير مطابقة');
  }
  return trimmed;
}

function normalizeInsertPayload(table: TableName, item: any) {
  const createdAt = item.createdAt || item.created_at ? new Date(item.createdAt || item.created_at) : new Date();

  if (table === 'profiles') {
    const email = String(item.email || '').toLowerCase();
    return {
      uid: item.uid || crypto.randomUUID(),
      username: item.username ? String(item.username).toLowerCase() : null,
      email,
      name: String(item.name || ''),
      role: String(item.role || 'tech'),
      createdAt,
    };
  }

  if (table === 'drivers') {
    return {
      id: item.id || crypto.randomUUID(),
      name: String(item.name || ''),
      phone: item.phone ?? null,
      licenseNumber: item.licenseNumber ?? item.license_number ?? null,
      notes: item.notes ?? null,
      createdAt,
    };
  }

  if (table === 'vehicles') {
    const cleanBrand = item.brand !== undefined && item.brand !== null ? String(item.brand).trim().slice(0, 100) : null;
    return {
      id: item.id || crypto.randomUUID(),
      plateNumber: String(item.plateNumber || item.plate_number || '').trim().slice(0, 100),
      brand: cleanBrand || null,
      type: String(item.type || 'tractor'),
      layoutType: String(item.layoutType || item.layout_type || 'tractor_4x2'),
      driverId: item.driverId ?? item.driver_id ?? null,
      createdAt,
    };
  }

  if (table === 'tires') {
    return {
      id: item.id || crypto.randomUUID(),
      serialNumber: String(item.serialNumber || item.serial_number || ''),
      brand: String(item.brand || ''),
      size: String(item.size || ''),
      status: String(item.status || 'stock'),
      condition: String(item.condition || 'new'),
      currentVehicleId: item.currentVehicleId ?? item.current_vehicle_id ?? null,
      currentPosition: item.currentPosition ?? item.current_position ?? null,
      mileageAtInstall: item.mileageAtInstall ?? item.mileage_at_install ?? null,
      scrapReason: item.scrapReason ?? item.scrap_reason ?? null,
      scrappedAt: item.scrappedAt || item.scrapped_at ? new Date(item.scrappedAt || item.scrapped_at) : null,
      scrapImageUrl: sanitizeUploadUrl(item.scrapImageUrl ?? item.scrap_image_url, 'scrap'),
      receivingVoucherId: item.receivingVoucherId ?? item.receiving_voucher_id ?? null,
      createdAt,
    };
  }

  if (table === 'receiving_vouchers') {
    return {
      id: item.id || crypto.randomUUID(),
      voucherNumber: String(item.voucherNumber || item.voucher_number || ''),
      supplierName: String(item.supplierName || item.supplier_name || ''),
      supplierPhone: item.supplierPhone ?? item.supplier_phone ?? null,
      invoiceNumber: item.invoiceNumber ?? item.invoice_number ?? null,
      deliveredBy: item.deliveredBy ?? item.delivered_by ?? null,
      receivedDate: item.receivedDate || item.received_date ? new Date(item.receivedDate || item.received_date) : new Date(),
      totalTires: Number(item.totalTires ?? item.total_tires ?? 0),
      receivedById: String(item.receivedById ?? item.received_by_id ?? ''),
      receivedByName: String(item.receivedByName ?? item.received_by_name ?? ''),
      receiptImageUrl: sanitizeUploadUrl(item.receiptImageUrl ?? item.receipt_image_url, 'voucher'),
      notes: item.notes ?? null,
      createdAt,
    };
  }

  if (table === 'receiving_voucher_items') {
    return {
      id: item.id || crypto.randomUUID(),
      voucherId: String(item.voucherId || item.voucher_id || ''),
      tireId: String(item.tireId || item.tire_id || ''),
      serialNumber: String(item.serialNumber || item.serial_number || ''),
      brand: String(item.brand || ''),
      size: String(item.size || ''),
      condition: String(item.condition || 'new'),
      createdAt,
    };
  }

  // logs
  return {
    id: item.id || crypto.randomUUID(),
    vehicleId: item.vehicleId ?? item.vehicle_id ?? null,
    positionIndex: Number(item.positionIndex ?? item.position_index ?? 0),
    tireId: item.tireId ?? item.tire_id ?? null,
    tireSerialNumber: item.tireSerialNumber ?? item.tire_serial_number ?? null,
    action: String(item.action || 'update'),
    techId: String(item.techId ?? item.tech_id ?? ''),
    techName: String(item.techName ?? item.tech_name ?? ''),
    driverId: item.driverId ?? item.driver_id ?? null,
    driverName: item.driverName ?? item.driver_name ?? null,
    timestamp: item.timestamp ? new Date(item.timestamp) : new Date(),
    notes: item.notes ?? null,
    createdAt,
  };
}

function normalizeUpdatePayload(table: TableName, payload: any) {
  const out: Record<string, any> = {};
  if (!payload || typeof payload !== 'object') return out;

  if (table === 'profiles') {
    if (payload.name !== undefined) out.name = payload.name;
    if (payload.email !== undefined) out.email = String(payload.email).toLowerCase();
    if (payload.role !== undefined) out.role = payload.role;
  } else if (table === 'drivers') {
    if (payload.name !== undefined) out.name = payload.name;
    if (payload.phone !== undefined) out.phone = payload.phone;
    if (payload.licenseNumber !== undefined || payload.license_number !== undefined) {
      out.licenseNumber = payload.licenseNumber !== undefined ? payload.licenseNumber : payload.license_number;
    }
    if (payload.notes !== undefined) out.notes = payload.notes;
  } else if (table === 'vehicles') {
    if (payload.plateNumber !== undefined || payload.plate_number !== undefined) {
      out.plateNumber = String(payload.plateNumber ?? payload.plate_number).trim().slice(0, 100);
    }
    if (payload.brand !== undefined) {
      const cleanBrand = payload.brand === null ? null : String(payload.brand).trim().slice(0, 100);
      out.brand = cleanBrand || null;
    }
    if (payload.type !== undefined) out.type = payload.type;
    if (payload.layoutType !== undefined || payload.layout_type !== undefined) {
      out.layoutType = payload.layoutType ?? payload.layout_type;
    }
    if (payload.driverId !== undefined || payload.driver_id !== undefined) {
      out.driverId = payload.driverId !== undefined ? payload.driverId : payload.driver_id;
    }
  } else if (table === 'tires') {
    if (payload.serialNumber !== undefined || payload.serial_number !== undefined) {
      out.serialNumber = payload.serialNumber ?? payload.serial_number;
    }
    if (payload.brand !== undefined) out.brand = payload.brand;
    if (payload.size !== undefined) out.size = payload.size;
    if (payload.status !== undefined) out.status = payload.status;
    if (payload.condition !== undefined) out.condition = payload.condition;
    if (payload.currentVehicleId !== undefined || payload.current_vehicle_id !== undefined) {
      out.currentVehicleId = payload.currentVehicleId !== undefined ? payload.currentVehicleId : payload.current_vehicle_id;
    }
    if (payload.currentPosition !== undefined || payload.current_position !== undefined) {
      out.currentPosition = payload.currentPosition !== undefined ? payload.currentPosition : payload.current_position;
    }
    if (payload.mileageAtInstall !== undefined || payload.mileage_at_install !== undefined) {
      out.mileageAtInstall = payload.mileageAtInstall !== undefined ? payload.mileageAtInstall : payload.mileage_at_install;
    }
    if (payload.scrapReason !== undefined || payload.scrap_reason !== undefined) {
      out.scrapReason = payload.scrapReason !== undefined ? payload.scrapReason : payload.scrap_reason;
    }
    if (payload.scrappedAt !== undefined || payload.scrapped_at !== undefined) {
      const rawDate = payload.scrappedAt !== undefined ? payload.scrappedAt : payload.scrapped_at;
      out.scrappedAt = rawDate ? new Date(rawDate) : null;
    }
    if (payload.scrapImageUrl !== undefined || payload.scrap_image_url !== undefined) {
      const rawImg = payload.scrapImageUrl !== undefined ? payload.scrapImageUrl : payload.scrap_image_url;
      out.scrapImageUrl = sanitizeUploadUrl(rawImg, 'scrap');
    }
  } else if (table === 'logs') {
    if (payload.notes !== undefined) out.notes = payload.notes;
    if (payload.action !== undefined) out.action = payload.action;
  }

  return out;
}

export async function executeDbQuery(params: QueryParams) {
  const { table, action, filters, order, limit, single, maybeSingle, payload } = params;
  const targetTable = tableRegistry[table];

  if (!targetTable) {
    throw new Error(`Unsupported table: ${table}`);
  }

  try {
    const db = getDb();
    if (action === 'select') {
      const whereClause = buildWhereClause(table, filters);
      const cols = columnMaps[table];

      const orderClauses: SQL[] = [];
      if (order && Array.isArray(order) && order.length > 0) {
        for (const o of order) {
          const col = cols[o.column];
          if (col) {
            orderClauses.push(o.ascending ? asc(col) : desc(col));
          }
        }
      } else if (cols.createdAt) {
        orderClauses.push(desc(cols.createdAt));
      }

      let query = db.select().from(targetTable as any).$dynamic();
      if (whereClause) query = query.where(whereClause);
      if (orderClauses.length > 0) query = query.orderBy(...orderClauses);
      if (limit && Number.isFinite(limit)) query = query.limit(limit);

      const rows = await query;
      const serialized = rows.map((r: any) => serializeRow(table, r));

      if (single) {
        if (serialized.length === 0) {
          return { data: null, notFound: true };
        }
        return { data: serialized[0], notFound: false };
      }

      if (maybeSingle) {
        return { data: serialized[0] || null, notFound: false };
      }

      return { data: serialized, notFound: false };
    }

    if (action === 'insert') {
      const items = Array.isArray(payload) ? payload : [payload];
      const values = items.map((item) => normalizeInsertPayload(table, item));
      const inserted = (await db.insert(targetTable as any).values(values).returning()) as any[];
      const serialized = inserted.map((r: any) => serializeRow(table, r));

      if (single) {
        return { data: serialized[0] || null, notFound: false };
      }
      return { data: serialized, notFound: false };
    }

    if (action === 'update') {
      const whereClause = buildWhereClause(table, filters);
      const updates = normalizeUpdatePayload(table, payload);
      if (Object.keys(updates).length === 0) {
        return { data: [], notFound: false };
      }

      let query = db.update(targetTable as any).set(updates).$dynamic();
      if (whereClause) query = query.where(whereClause);
      const updated = (await query.returning()) as any[];
      return { data: updated.map((r: any) => serializeRow(table, r)), notFound: false };
    }

    if (action === 'upsert') {
      if (table !== 'profiles') {
        throw new Error('Upsert is only supported for profiles');
      }
      const val = normalizeInsertPayload('profiles', payload) as {
        uid: string;
        username: string | null;
        email: string;
        name: string;
        role: string;
        createdAt: Date;
      };
      const upserted = await db
        .insert(users)
        .values(val)
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: val.email,
            name: val.name,
            role: val.role,
          },
        })
        .returning();
      return { data: serializeRow('profiles', upserted[0]), notFound: false };
    }

    if (action === 'delete') {
      const whereClause = buildWhereClause(table, filters);
      let query = db.delete(targetTable as any).$dynamic();
      if (whereClause) query = query.where(whereClause);
      const deleted = (await query.returning()) as any[];
      return { data: deleted.map((r: any) => serializeRow(table, r)), notFound: false };
    }

    throw new Error(`Unsupported action: ${action}`);
  } catch (error) {
    console.error(`PostgreSQL query failed (${table}.${action}):`, error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
