import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const stores = pgTable('stores', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  location: text('location'),
  dbName: text('db_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull().default('tech'),
  allowedSystems: text('allowed_systems').notNull().default('both'),
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const drivers = pgTable('drivers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  licenseNumber: text('license_number'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vehicles = pgTable('vehicles', {
  id: text('id').primaryKey(),
  plateNumber: text('plate_number').notNull(),
  brand: text('brand'),
  type: text('type').notNull(),
  layoutType: text('layout_type').notNull(),
  driverId: text('driver_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tires = pgTable('tires', {
  id: text('id').primaryKey(),
  serialNumber: text('serial_number').notNull(),
  brand: text('brand').notNull().default(''),
  size: text('size').notNull().default(''),
  status: text('status').notNull().default('stock'),
  condition: text('condition').notNull().default('new'),
  currentVehicleId: text('current_vehicle_id'),
  currentPosition: integer('current_position'),
  mileageAtInstall: integer('mileage_at_install'),
  scrapReason: text('scrap_reason'),
  scrappedAt: timestamp('scrapped_at'),
  scrapImageUrl: text('scrap_image_url'),
  receivingVoucherId: text('receiving_voucher_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const receivingVouchers = pgTable('receiving_vouchers', {
  id: text('id').primaryKey(),
  voucherNumber: text('voucher_number').notNull().unique(),
  supplierName: text('supplier_name').notNull(),
  supplierPhone: text('supplier_phone'),
  invoiceNumber: text('invoice_number'),
  deliveredBy: text('delivered_by'),
  receivedDate: timestamp('received_date').defaultNow().notNull(),
  totalTires: integer('total_tires').notNull().default(0),
  receivedById: text('received_by_id').notNull(),
  receivedByName: text('received_by_name').notNull(),
  receiptImageUrl: text('receipt_image_url'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const receivingVoucherItems = pgTable('receiving_voucher_items', {
  id: text('id').primaryKey(),
  voucherId: text('voucher_id').notNull(),
  tireId: text('tire_id').notNull(),
  serialNumber: text('serial_number').notNull(),
  brand: text('brand').notNull().default(''),
  size: text('size').notNull().default(''),
  condition: text('condition').notNull().default('new'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const logs = pgTable('logs', {
  id: text('id').primaryKey(),
  vehicleId: text('vehicle_id'),
  positionIndex: integer('position_index').notNull().default(0),
  tireId: text('tire_id'),
  tireSerialNumber: text('tire_serial_number'),
  action: text('action').notNull(),
  techId: text('tech_id').notNull(),
  techName: text('tech_name').notNull(),
  driverId: text('driver_id'),
  driverName: text('driver_name'),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vehiclesRelations = relations(vehicles, ({ many }) => ({
  tires: many(tires),
  logs: many(logs),
}));

export const tiresRelations = relations(tires, ({ one, many }) => ({
  vehicle: one(vehicles, {
    fields: [tires.currentVehicleId],
    references: [vehicles.id],
  }),
  receivingVoucher: one(receivingVouchers, {
    fields: [tires.receivingVoucherId],
    references: [receivingVouchers.id],
  }),
  logs: many(logs),
}));

export const receivingVouchersRelations = relations(receivingVouchers, ({ many }) => ({
  items: many(receivingVoucherItems),
  tires: many(tires),
}));

export const receivingVoucherItemsRelations = relations(receivingVoucherItems, ({ one }) => ({
  voucher: one(receivingVouchers, {
    fields: [receivingVoucherItems.voucherId],
    references: [receivingVouchers.id],
  }),
  tire: one(tires, {
    fields: [receivingVoucherItems.tireId],
    references: [tires.id],
  }),
}));

export const logsRelations = relations(logs, ({ one }) => ({
  vehicle: one(vehicles, {
    fields: [logs.vehicleId],
    references: [vehicles.id],
  }),
  tire: one(tires, {
    fields: [logs.tireId],
    references: [tires.id],
  }),
}));
