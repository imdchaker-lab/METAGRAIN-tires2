import { VehicleLayout, VehicleLayoutId, VehicleType } from '../types';

export type VehicleCategoryGroup = 'vehicle' | 'trailer';

export interface VehicleTypeMeta {
  value: VehicleType;
  group: VehicleCategoryGroup;
  label: string;
  shortLabel: string;
  badgeClass: string;
  defaultLayout: VehicleLayoutId;
}

export const VEHICLE_TYPE_GROUPS: Array<{
  id: VehicleCategoryGroup;
  label: string;
  shortLabel: string;
}> = [
  {
    id: 'vehicle',
    label: 'المركبات (رؤوس تريلا، شاحنات، حافلات، سيارات ومعدات)',
    shortLabel: 'المركبات',
  },
  {
    id: 'trailer',
    label: 'المقطورات (أنصاف مقطورات، صهريجية، كاملة ولوابد)',
    shortLabel: 'المقطورات',
  },
];

export const VEHICLE_TYPE_OPTIONS: VehicleTypeMeta[] = [
  // ── المركبات (Vehicles) ───────────────────────────────────────────
  {
    value: 'tractor',
    group: 'vehicle',
    label: 'رأس تريلا / جرار طرقي (Tractor)',
    shortLabel: 'رأس تريلا',
    badgeClass: 'bg-indigo-100 text-indigo-700',
    defaultLayout: 'tractor_4x2',
  },
  {
    value: 'truck',
    group: 'vehicle',
    label: 'شاحنة / دينّا / قلاب / صهريج (Truck)',
    shortLabel: 'شاحنة',
    badgeClass: 'bg-blue-100 text-blue-700',
    defaultLayout: 'truck_4x2',
  },
  {
    value: 'bus',
    group: 'vehicle',
    label: 'حافلة / باص نقل (Bus / Coach)',
    shortLabel: 'حافلة / باص',
    badgeClass: 'bg-violet-100 text-violet-700',
    defaultLayout: 'bus_4x2',
  },
  {
    value: 'van',
    group: 'vehicle',
    label: 'فان / بيك أب / نقل خفيف (Van / Pickup)',
    shortLabel: 'فان / بيك أب',
    badgeClass: 'bg-sky-100 text-sky-700',
    defaultLayout: 'van_4x2',
  },
  {
    value: 'car',
    group: 'vehicle',
    label: 'سيارة / مركبة خفيفة (Car / SUV)',
    shortLabel: 'سيارة خفيفة',
    badgeClass: 'bg-slate-100 text-slate-700',
    defaultLayout: 'car_4x2',
  },
  {
    value: 'equipment',
    group: 'vehicle',
    label: 'معدات ثقيلة وآليات (شيول / كرين / فوركلفت)',
    shortLabel: 'معدة ثقيلة',
    badgeClass: 'bg-orange-100 text-orange-800',
    defaultLayout: 'equipment_loader_4x4',
  },
  // ── المقطورات (Trailers) ──────────────────────────────────────────
  {
    value: 'trailer',
    group: 'trailer',
    label: 'نصف مقطورة / سطحة / براد (Semi-Trailer)',
    shortLabel: 'نصف مقطورة',
    badgeClass: 'bg-emerald-100 text-emerald-700',
    defaultLayout: 'trailer_3axle',
  },
  {
    value: 'tanker_trailer',
    group: 'trailer',
    label: 'نصف مقطورة صهريجية (Tanker Semi-Trailer)',
    shortLabel: 'نصف مقطورة صهريجية',
    badgeClass: 'bg-cyan-100 text-cyan-800',
    defaultLayout: 'tanker_trailer_3axle',
  },
  {
    value: 'full_trailer',
    group: 'trailer',
    label: 'مقطورة كاملة / تريلا جر (Full Trailer)',
    shortLabel: 'مقطورة كاملة',
    badgeClass: 'bg-teal-100 text-teal-700',
    defaultLayout: 'full_trailer_2axle_dual',
  },
  {
    value: 'lowbed',
    group: 'trailer',
    label: 'لوابد / مقطورة نقل ثقيل (Lowbed)',
    shortLabel: 'لوابد',
    badgeClass: 'bg-amber-100 text-amber-800',
    defaultLayout: 'lowbed_3axle_dual',
  },
];

export function getVehicleTypesByGroup(group: VehicleCategoryGroup): VehicleTypeMeta[] {
  return VEHICLE_TYPE_OPTIONS.filter((opt) => opt.group === group);
}

export function getVehicleTypeMeta(type?: string | null): VehicleTypeMeta {
  return (
    VEHICLE_TYPE_OPTIONS.find((opt) => opt.value === type) || VEHICLE_TYPE_OPTIONS[0]
  );
}

export const VEHICLE_LAYOUTS: Record<string, VehicleLayout> = {
  // ── Tractor Heads (رأس تريلا / جرار طرقي) ──────────────────────────
  tractor_4x2: {
    id: 'tractor_4x2',
    category: 'tractor',
    name: 'رأس تريلا 4x2 (محورين · 6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  tractor_4x4: {
    id: 'tractor_4x4',
    category: 'tractor',
    name: 'رأس تريلا 4x4 دفع رباعي (محورين · 6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  tractor_6x2: {
    id: 'tractor_6x2',
    category: 'tractor',
    name: 'رأس تريلا 6x2 (3 محاور، دبل + مفرد · 8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
  tractor_6x2_twin_steer: {
    id: 'tractor_6x2_twin_steer',
    category: 'tractor',
    name: 'رأس تريلا 6x2 (محورين توجيه + دبل · 8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  tractor_6x4: {
    id: 'tractor_6x4',
    category: 'tractor',
    name: 'رأس تريلا 6x4 (3 محاور، محورين دبل · 10 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  tractor_6x6: {
    id: 'tractor_6x6',
    category: 'tractor',
    name: 'رأس تريلا 6x6 دفع سداسي (3 محاور · 10 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  tractor_8x4: {
    id: 'tractor_8x4',
    category: 'tractor',
    name: 'رأس تريلا ثقيل 8x4 (محورين توجيه + محورين دبل · 12 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },
  tractor_8x6: {
    id: 'tractor_8x6',
    category: 'tractor',
    name: 'رأس تريلا ثقيل 8x6 (4 محاور · 12 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },
  tractor_8x8: {
    id: 'tractor_8x8',
    category: 'tractor',
    name: 'رأس تريلا ثقيل 8x8 دفع كامل (4 محاور · 12 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },

  // ── Rigid Trucks (شاحنات / دينّا / قلاب / صهريج / خلاطة) ─────────────
  truck_4x2_single: {
    id: 'truck_4x2_single',
    category: 'truck',
    name: 'شاحنة خفيفة 4x2 مفرد (محورين · 4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  truck_4x2: {
    id: 'truck_4x2',
    category: 'truck',
    name: 'شاحنة / دينّا 4x2 (خلفي مزدوج · 6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  truck_4x4: {
    id: 'truck_4x4',
    category: 'truck',
    name: 'شاحنة 4x4 دفع رباعي (6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  truck_6x2: {
    id: 'truck_6x2',
    category: 'truck',
    name: 'شاحنة 6x2 (3 محاور، دبل + مفرد · 8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
  truck_6x2_twin_steer: {
    id: 'truck_6x2_twin_steer',
    category: 'truck',
    name: 'شاحنة 6x2 (محورين توجيه + دبل · 8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  truck_6x4: {
    id: 'truck_6x4',
    category: 'truck',
    name: 'شاحنة / قلاب / خلاطة 6x4 (3 محاور · 10 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  truck_6x6: {
    id: 'truck_6x6',
    category: 'truck',
    name: 'شاحنة 6x6 طرق وعرة (3 محاور · 10 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  truck_8x4: {
    id: 'truck_8x4',
    category: 'truck',
    name: 'شاحنة / قلاب / خلاطة 8x4 (محورين توجيه · 12 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },
  truck_8x6: {
    id: 'truck_8x6',
    category: 'truck',
    name: 'شاحنة ثقيلة 8x6 (4 محاور · 12 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },
  truck_8x8: {
    id: 'truck_8x8',
    category: 'truck',
    name: 'شاحنة ثقيلة 8x8 دفع كامل (4 محاور · 12 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },
  truck_10x4: {
    id: 'truck_10x4',
    category: 'truck',
    name: 'شاحنة ثقيلة 10x4 (5 محاور · 14 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
      { id: 4, tireCount: 2, isSteering: false },
    ],
  },
  truck_10x6: {
    id: 'truck_10x6',
    category: 'truck',
    name: 'شاحنة ثقيلة 10x6 (5 محاور · 16 عجلة)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
      { id: 4, tireCount: 4, isSteering: false },
    ],
  },

  // ── Semi-Trailers (نصف مقطورة: سطحة، براد، صهريج، قلاب، حاوية) ──────
  trailer_1axle: {
    id: 'trailer_1axle',
    category: 'trailer',
    name: 'نصف مقطورة محور واحد مفرد (2 عجلة)',
    axles: [{ id: 0, tireCount: 2, isSteering: false }],
  },
  trailer_1axle_dual: {
    id: 'trailer_1axle_dual',
    category: 'trailer',
    name: 'نصف مقطورة محور واحد مزدوج (4 عجلات)',
    axles: [{ id: 0, tireCount: 4, isSteering: false }],
  },
  trailer_2axle: {
    id: 'trailer_2axle',
    category: 'trailer',
    name: 'نصف مقطورة محورين مفرد (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  trailer_2axle_dual: {
    id: 'trailer_2axle_dual',
    category: 'trailer',
    name: 'نصف مقطورة محورين جنط مزدوج (8 عجلات)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  trailer_3axle: {
    id: 'trailer_3axle',
    category: 'trailer',
    name: 'نصف مقطورة 3 محاور مفرد / سوبر سنجل (6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
  trailer_3axle_dual: {
    id: 'trailer_3axle_dual',
    category: 'trailer',
    name: 'نصف مقطورة 3 محاور جنط مزدوج (12 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  trailer_4axle: {
    id: 'trailer_4axle',
    category: 'trailer',
    name: 'نصف مقطورة 4 محاور مفرد (8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
      { id: 3, tireCount: 2, isSteering: false },
    ],
  },
  trailer_4axle_dual: {
    id: 'trailer_4axle_dual',
    category: 'trailer',
    name: 'نصف مقطورة 4 محاور جنط مزدوج (16 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },
  trailer_5axle: {
    id: 'trailer_5axle',
    category: 'trailer',
    name: 'نصف مقطورة 5 محاور مفرد (10 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
      { id: 3, tireCount: 2, isSteering: false },
      { id: 4, tireCount: 2, isSteering: false },
    ],
  },
  trailer_5axle_dual: {
    id: 'trailer_5axle_dual',
    category: 'trailer',
    name: 'نصف مقطورة 5 محاور جنط مزدوج (20 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
      { id: 4, tireCount: 4, isSteering: false },
    ],
  },
  trailer_6axle_dual: {
    id: 'trailer_6axle_dual',
    category: 'trailer',
    name: 'نصف مقطورة 6 محاور جنط مزدوج (24 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
      { id: 4, tireCount: 4, isSteering: false },
      { id: 5, tireCount: 4, isSteering: false },
    ],
  },

  // ── Tanker Semi-Trailers (نصف مقطورة صهريجية) ────────────────────────
  tanker_trailer_2axle: {
    id: 'tanker_trailer_2axle',
    category: 'tanker_trailer',
    name: 'نصف مقطورة صهريجية محورين مفرد (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  tanker_trailer_2axle_dual: {
    id: 'tanker_trailer_2axle_dual',
    category: 'tanker_trailer',
    name: 'نصف مقطورة صهريجية محورين جنط مزدوج (8 عجلات)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  tanker_trailer_3axle: {
    id: 'tanker_trailer_3axle',
    category: 'tanker_trailer',
    name: 'نصف مقطورة صهريجية 3 محاور مفرد / سوبر سنجل (6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
  tanker_trailer_3axle_dual: {
    id: 'tanker_trailer_3axle_dual',
    category: 'tanker_trailer',
    name: 'نصف مقطورة صهريجية 3 محاور جنط مزدوج (12 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  tanker_trailer_4axle: {
    id: 'tanker_trailer_4axle',
    category: 'tanker_trailer',
    name: 'نصف مقطورة صهريجية 4 محاور مفرد (8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
      { id: 3, tireCount: 2, isSteering: false },
    ],
  },
  tanker_trailer_4axle_dual: {
    id: 'tanker_trailer_4axle_dual',
    category: 'tanker_trailer',
    name: 'نصف مقطورة صهريجية 4 محاور جنط مزدوج (16 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },

  // ── Full / Drawbar Trailers (مقطورة كاملة / تريلا جر) ───────────────
  full_trailer_2axle: {
    id: 'full_trailer_2axle',
    category: 'full_trailer',
    name: 'مقطورة كاملة محورين مفرد (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  full_trailer_2axle_dual: {
    id: 'full_trailer_2axle_dual',
    category: 'full_trailer',
    name: 'مقطورة كاملة محورين مزدوج (8 عجلات)',
    axles: [
      { id: 0, tireCount: 4, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  full_trailer_3axle: {
    id: 'full_trailer_3axle',
    category: 'full_trailer',
    name: 'مقطورة كاملة 3 محاور مفرد (6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
  full_trailer_3axle_dual: {
    id: 'full_trailer_3axle_dual',
    category: 'full_trailer',
    name: 'مقطورة كاملة 3 محاور مزدوج (12 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  full_trailer_4axle_dual: {
    id: 'full_trailer_4axle_dual',
    category: 'full_trailer',
    name: 'مقطورة كاملة 4 محاور مزدوج (16 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: true },
      { id: 1, tireCount: 4, isSteering: true },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },

  // ── Lowbed / Heavy Haul Trailers (لوابد / نقل ثقيل) ─────────────────
  lowbed_2axle_dual: {
    id: 'lowbed_2axle_dual',
    category: 'lowbed',
    name: 'لوابد محورين جنط مزدوج (8 عجلات)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  lowbed_3axle_dual: {
    id: 'lowbed_3axle_dual',
    category: 'lowbed',
    name: 'لوابد 3 محاور جنط مزدوج (12 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },
  lowbed_4axle_dual: {
    id: 'lowbed_4axle_dual',
    category: 'lowbed',
    name: 'لوابد 4 محاور جنط مزدوج (16 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
    ],
  },
  lowbed_5axle_dual: {
    id: 'lowbed_5axle_dual',
    category: 'lowbed',
    name: 'لوابد 5 محاور جنط مزدوج (20 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
      { id: 4, tireCount: 4, isSteering: false },
    ],
  },
  lowbed_6axle_dual: {
    id: 'lowbed_6axle_dual',
    category: 'lowbed',
    name: 'لوابد 6 محاور جنط مزدوج (24 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
      { id: 4, tireCount: 4, isSteering: false },
      { id: 5, tireCount: 4, isSteering: false },
    ],
  },
  lowbed_8axle_dual: {
    id: 'lowbed_8axle_dual',
    category: 'lowbed',
    name: 'لوابد ثقيل 8 محاور جنط مزدوج (32 عجلة)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
      { id: 3, tireCount: 4, isSteering: false },
      { id: 4, tireCount: 4, isSteering: false },
      { id: 5, tireCount: 4, isSteering: false },
      { id: 6, tireCount: 4, isSteering: false },
      { id: 7, tireCount: 4, isSteering: false },
    ],
  },

  // ── Buses & Coaches (حافلات وباصات) ─────────────────────────────────
  bus_minibus_4x2: {
    id: 'bus_minibus_4x2',
    category: 'bus',
    name: 'ميني باص / كوستر مفرد (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  bus_4x2: {
    id: 'bus_4x2',
    category: 'bus',
    name: 'باص / حافلة 4x2 (خلفي مزدوج · 6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  bus_6x2: {
    id: 'bus_6x2',
    category: 'bus',
    name: 'حافلة سياحية 6x2 (3 محاور · 8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
  bus_articulated_6x2: {
    id: 'bus_articulated_6x2',
    category: 'bus',
    name: 'حافلة مفصلية 3 محاور (10 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
      { id: 2, tireCount: 4, isSteering: false },
    ],
  },

  // ── Vans & Pickups (فان / بيك أب / نقل خفيف) ───────────────────────
  van_4x2: {
    id: 'van_4x2',
    category: 'van',
    name: 'فان / بيك أب 4x2 مفرد (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  van_4x2_dual: {
    id: 'van_4x2_dual',
    category: 'van',
    name: 'فان / بيك أب دبل خلفي (6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 4, isSteering: false },
    ],
  },
  van_4x4: {
    id: 'van_4x4',
    category: 'van',
    name: 'بيك أب / فان دفع رباعي 4x4 (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },

  // ── Passenger Cars & SUVs (سيارات خفيفة ودفع رباعي) ─────────────────
  car_4x2: {
    id: 'car_4x2',
    category: 'car',
    name: 'سيارة صالون / سيدان (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  car_suv_4x4: {
    id: 'car_suv_4x4',
    category: 'car',
    name: 'سيارة دفع رباعي SUV (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },

  // ── Heavy Equipment (معدات ثقيلة وآليات) ────────────────────────────
  equipment_loader_4x4: {
    id: 'equipment_loader_4x4',
    category: 'equipment',
    name: 'شيول / لودر / جرافة (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
    ],
  },
  equipment_forklift_4: {
    id: 'equipment_forklift_4',
    category: 'equipment',
    name: 'رافعة شوكية / فوركلفت (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: false },
      { id: 1, tireCount: 2, isSteering: true },
    ],
  },
  equipment_forklift_6: {
    id: 'equipment_forklift_6',
    category: 'equipment',
    name: 'رافعة شوكية ثقيلة أمامي مزدوج (6 عجلات)',
    axles: [
      { id: 0, tireCount: 4, isSteering: false },
      { id: 1, tireCount: 2, isSteering: true },
    ],
  },
  equipment_grader_6x4: {
    id: 'equipment_grader_6x4',
    category: 'equipment',
    name: 'جريدر / ممهدة طرق (3 محاور · 6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
  equipment_crane_2axle: {
    id: 'equipment_crane_2axle',
    category: 'equipment',
    name: 'رافعة متحركة / كرين محورين (4 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
    ],
  },
  equipment_crane_3axle: {
    id: 'equipment_crane_3axle',
    category: 'equipment',
    name: 'رافعة متحركة / كرين 3 محاور (6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: true },
    ],
  },
  equipment_crane_4axle: {
    id: 'equipment_crane_4axle',
    category: 'equipment',
    name: 'رافعة متحركة / كرين 4 محاور (8 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 2, isSteering: false },
      { id: 3, tireCount: 2, isSteering: true },
    ],
  },
  equipment_crane_5axle: {
    id: 'equipment_crane_5axle',
    category: 'equipment',
    name: 'رافعة متحركة / كرين 5 محاور (10 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: true },
      { id: 2, tireCount: 2, isSteering: false },
      { id: 3, tireCount: 2, isSteering: false },
      { id: 4, tireCount: 2, isSteering: true },
    ],
  },
  equipment_dump_6x6: {
    id: 'equipment_dump_6x6',
    category: 'equipment',
    name: 'قلاب مفصلي ثقيل 6x6 (3 محاور · 6 عجلات)',
    axles: [
      { id: 0, tireCount: 2, isSteering: true },
      { id: 1, tireCount: 2, isSteering: false },
      { id: 2, tireCount: 2, isSteering: false },
    ],
  },
};

export function getLayoutsForType(type: VehicleType): VehicleLayout[] {
  return Object.values(VEHICLE_LAYOUTS).filter((layout) => layout.category === type);
}

export function getLayoutTireCount(layoutId?: string | null): number {
  if (!layoutId) return 0;
  const layout = VEHICLE_LAYOUTS[layoutId];
  if (!layout) return 0;
  return layout.axles.reduce((sum, axle) => sum + axle.tireCount, 0);
}

/**
 * Dedicated position indices for vehicle spare tires (100 = Spare 1, 101 = Spare 2, ...).
 * Keeping spare indices at >= 100 guarantees zero collisions with any axle layout
 * even if a vehicle's layout is later changed.
 */
export const SPARE_POSITION_BASE = 100;
export const DEFAULT_SPARE_COUNT = 2;
export const MAX_SPARE_COUNT = 4;

export function isSparePosition(pos?: number | null): boolean {
  return (
    typeof pos === 'number' &&
    Number.isInteger(pos) &&
    pos >= SPARE_POSITION_BASE &&
    pos < SPARE_POSITION_BASE + MAX_SPARE_COUNT
  );
}

export function getSpareSlotNumber(pos: number): number {
  return pos - SPARE_POSITION_BASE + 1;
}

export function getSparePositionIndices(count = DEFAULT_SPARE_COUNT): number[] {
  const safeCount = Math.max(1, Math.min(MAX_SPARE_COUNT, count));
  return Array.from({ length: safeCount }, (_, i) => SPARE_POSITION_BASE + i);
}

export function isValidVehiclePosition(
  layoutId: string | null | undefined,
  pos: number
): boolean {
  if (!Number.isInteger(pos)) return false;
  if (isSparePosition(pos)) return true;
  const axleSlots = getLayoutTireCount(layoutId);
  return pos >= 0 && pos < axleSlots;
}

export function formatTirePosition(
  pos?: number | null,
  options?: { short?: boolean }
): string {
  if (pos === null || pos === undefined || !Number.isFinite(pos)) return '-';
  if (isSparePosition(pos)) {
    const spareNo = getSpareSlotNumber(pos);
    return options?.short ? `احتياطي ${spareNo}` : `العجلة الاحتياطية ${spareNo}`;
  }
  return options?.short ? `موضع ${pos + 1}` : `الموضع ${pos + 1}`;
}
