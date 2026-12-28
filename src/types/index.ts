export type TireCondition = 'new' | 'used' | 'worn' | 'damaged';

export interface Tire {
  id: string;
  serialNumber: string;
  brand: string;
  size: string;
  status: 'mounted' | 'stock' | 'scrap';
  condition?: TireCondition;
  currentVehicleId?: string;
  currentPosition?: number; // 0-indexed position in layout
  mileageAtInstall?: number;
  scrapReason?: string | null;
  scrappedAt?: string | null;
  scrapImageUrl?: string | null;
  receivingVoucherId?: string | null;
  createdAt?: string;
  created_at?: string;
}

export interface ReceivingVoucherItem {
  id: string;
  voucherId: string;
  tireId: string;
  serialNumber: string;
  brand: string;
  size: string;
  condition: TireCondition;
  currentStatus?: 'mounted' | 'stock' | 'scrap' | null;
  currentVehicleId?: string | null;
  createdAt?: string;
}

export interface ReceivingVoucher {
  id: string;
  voucherNumber: string;
  supplierName: string;
  supplierPhone?: string | null;
  invoiceNumber?: string | null;
  deliveredBy?: string | null;
  receivedDate: string;
  totalTires: number;
  receivedById: string;
  receivedByName: string;
  receiptImageUrl?: string | null;
  notes?: string | null;
  createdAt?: string;
  items?: ReceivingVoucherItem[];
}

export type VehicleType =
  | 'tractor'
  | 'truck'
  | 'trailer'
  | 'tanker_trailer'
  | 'full_trailer'
  | 'lowbed'
  | 'bus'
  | 'van'
  | 'car'
  | 'equipment';

export interface Vehicle {
  id: string;
  plateNumber: string;
  brand?: string | null;
  type: VehicleType;
  layoutType: VehicleLayoutId;
  driverId?: string;
  createdAt: string;
}

export interface TireLog {
  id: string;
  vehicleId: string;
  positionIndex: number;
  tireId: string;
  tireSerialNumber?: string; // Serial number at the time of log
  action: 'install' | 'remove' | 'rotate' | 'add' | 'delete' | 'update' | 'scrap';
  techId: string;
  techName: string;
  driverId?: string;
  driverName?: string;
  timestamp: string; // ISO string
  notes?: string;
}

export interface UserProfile {
  uid: string;
  username?: string | null;
  name: string;
  email: string;
  role: 'admin' | 'tech' | 'maintenance_manager';
  allowedSystems?: 'both' | 'tires' | 'maintenance';
  createdAt?: string; // ISO string
  created_at?: string;
}

export interface Driver {
  id: string;
  name: string;
  phone?: string | null;
  licenseNumber?: string | null;
  notes?: string | null;
  createdAt?: string;
  created_at?: string;
}

export type VehicleLayoutId =
  // Tractor heads (رأس تريلا / جرار طرقي)
  | 'tractor_4x2'
  | 'tractor_4x4'
  | 'tractor_6x2'
  | 'tractor_6x2_twin_steer'
  | 'tractor_6x4'
  | 'tractor_6x6'
  | 'tractor_8x4'
  | 'tractor_8x6'
  | 'tractor_8x8'
  // Rigid trucks (شاحنات / دينّا / قلاب / صهريج / خلاطة)
  | 'truck_4x2_single'
  | 'truck_4x2'
  | 'truck_4x4'
  | 'truck_6x2'
  | 'truck_6x2_twin_steer'
  | 'truck_6x4'
  | 'truck_6x6'
  | 'truck_8x4'
  | 'truck_8x6'
  | 'truck_8x8'
  | 'truck_10x4'
  | 'truck_10x6'
  // Semi-trailers (نصف مقطورة: سطحة، براد، صهريج، قلاب، حاوية)
  | 'trailer_1axle'
  | 'trailer_1axle_dual'
  | 'trailer_2axle'
  | 'trailer_2axle_dual'
  | 'trailer_3axle'
  | 'trailer_3axle_dual'
  | 'trailer_4axle'
  | 'trailer_4axle_dual'
  | 'trailer_5axle'
  | 'trailer_5axle_dual'
  | 'trailer_6axle_dual'
  // Tanker semi-trailers (نصف مقطورة صهريجية)
  | 'tanker_trailer_2axle'
  | 'tanker_trailer_2axle_dual'
  | 'tanker_trailer_3axle'
  | 'tanker_trailer_3axle_dual'
  | 'tanker_trailer_4axle'
  | 'tanker_trailer_4axle_dual'
  // Full / Drawbar trailers (مقطورة كاملة / تريلا جر)
  | 'full_trailer_2axle'
  | 'full_trailer_2axle_dual'
  | 'full_trailer_3axle'
  | 'full_trailer_3axle_dual'
  | 'full_trailer_4axle_dual'
  // Lowbed / Heavy haul trailers (لوابد / نقل ثقيل)
  | 'lowbed_2axle_dual'
  | 'lowbed_3axle_dual'
  | 'lowbed_4axle_dual'
  | 'lowbed_5axle_dual'
  | 'lowbed_6axle_dual'
  | 'lowbed_8axle_dual'
  // Buses & Coaches (حافلات وباصات)
  | 'bus_minibus_4x2'
  | 'bus_4x2'
  | 'bus_6x2'
  | 'bus_articulated_6x2'
  // Vans & Pickups (فان / بيك أب / نقل خفيف)
  | 'van_4x2'
  | 'van_4x2_dual'
  | 'van_4x4'
  // Passenger Cars & SUVs (سيارات خفيفة ودفع رباعي)
  | 'car_4x2'
  | 'car_suv_4x4'
  // Heavy Equipment (معدات ثقيلة وآليات)
  | 'equipment_loader_4x4'
  | 'equipment_forklift_4'
  | 'equipment_forklift_6'
  | 'equipment_grader_6x4'
  | 'equipment_crane_2axle'
  | 'equipment_crane_3axle'
  | 'equipment_crane_4axle'
  | 'equipment_crane_5axle'
  | 'equipment_dump_6x6';

export interface Axle {
  id: number;
  tireCount: number; // 2 for single wheels, 4 for dual wheels
  isSteering: boolean;
}

export interface VehicleLayout {
  id: VehicleLayoutId;
  category: VehicleType;
  name: string;
  axles: Axle[];
}
