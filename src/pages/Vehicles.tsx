import React, { useEffect, useState } from 'react';
import { db } from '../lib/dbClient';
import { Driver, Vehicle } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Truck, Search, ChevronRight, Filter, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  VEHICLE_LAYOUTS,
  VEHICLE_TYPE_OPTIONS,
  getVehicleTypeMeta,
  getLayoutTireCount,
  isSparePosition,
} from '../constants/vehicleLayouts';
import VehicleFormModal, { VehicleFormValues } from '../components/VehicleFormModal';

interface MountedTireSummary {
  count: number;
  spareCount: number;
  minRequiredSlots: number;
}

export default function Vehicles() {
  const { isAdmin, isMaintenanceManager, profile, user } = useAuth();
  const canAddVehicle = isAdmin || isMaintenanceManager;
  const canEditVehicle = isAdmin;

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [mountedSummaryByVehicle, setMountedSummaryByVehicle] = useState<
    Record<string, MountedTireSummary>
  >({});

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterBrand, setFilterBrand] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchVehicles = async () => {
    try {
      const [vehiclesRes, driversRes, mountedTiresRes] = await Promise.all([
        db.from('vehicles').select('*').order('created_at', { ascending: false }),
        db.from('drivers').select('*').order('created_at', { ascending: false }),
        db.from('tires').select('*').eq('status', 'mounted'),
      ]);

      if (vehiclesRes.error) throw vehiclesRes.error;
      setVehicles(
        (vehiclesRes.data || []).map((v: any) => ({
          ...v,
          plateNumber: v.plateNumber || v.plate_number,
          brand: v.brand || null,
          layoutType: v.layoutType || v.layout_type,
          driverId: v.driverId || v.driver_id,
          createdAt: v.createdAt || v.created_at,
        })) as Vehicle[]
      );

      if (driversRes.data) {
        setDrivers(
          driversRes.data.map((d: any) => ({
            ...d,
            licenseNumber: d.licenseNumber ?? d.license_number ?? null,
            createdAt: d.createdAt ?? d.created_at,
          })) as Driver[]
        );
      }

      if (mountedTiresRes.data) {
        const summary: Record<string, MountedTireSummary> = {};
        for (const t of mountedTiresRes.data as any[]) {
          const vId = t.currentVehicleId || t.current_vehicle_id;
          if (!vId) continue;
          const pos =
            t.currentPosition !== undefined && t.currentPosition !== null
              ? Number(t.currentPosition)
              : t.current_position !== undefined && t.current_position !== null
              ? Number(t.current_position)
              : -1;
          const current = summary[vId] || { count: 0, spareCount: 0, minRequiredSlots: 0 };
          current.count += 1;
          if (isSparePosition(pos)) {
            current.spareCount += 1;
          } else if (Number.isFinite(pos) && pos >= 0) {
            current.minRequiredSlots = Math.max(current.minRequiredSlots, pos + 1);
          }
          summary[vId] = current;
        }
        setMountedSummaryByVehicle(summary);
      }
    } catch (error) {
      console.error('Error fetching vehicles:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();

    return db.subscribe(['vehicles', 'drivers', 'tires'], fetchVehicles);
  }, []);

  const openAddModal = () => {
    setEditingVehicle(null);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (vehicle: Vehicle) => {
    if (!canEditVehicle) return;
    setEditingVehicle(vehicle);
    setFormError(null);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    setEditingVehicle(null);
    setFormError(null);
  };

  const handleSaveVehicle = async (values: VehicleFormValues) => {
    if (isSubmitting) return;
    if (editingVehicle ? !canEditVehicle : !canAddVehicle) return;

    const normalizePlate = (v?: string | null) =>
      String(v ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();

    const targetPlateKey = normalizePlate(values.plateNumber);
    const hasDuplicatePlate = vehicles.some(
      (v) =>
        (!editingVehicle || v.id !== editingVehicle.id) &&
        normalizePlate(v.plateNumber) === targetPlateKey
    );

    if (hasDuplicatePlate) {
      setFormError(
        editingVehicle
          ? 'توجد مركبة أخرى مسجلة مسبقاً بنفس رقم اللوحة'
          : 'توجد مركبة مسجلة مسبقاً بنفس رقم اللوحة'
      );
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    try {
      if (editingVehicle) {
        const { error } = await db
          .from('vehicles')
          .update({
            plateNumber: values.plateNumber,
            brand: values.brand,
            type: values.type,
            layoutType: values.layoutType,
            driverId: values.driverId ?? null,
          })
          .eq('id', editingVehicle.id);

        if (error) throw error;

        if (profile?.uid || user?.id) {
          const changes: string[] = [];
          if (editingVehicle.plateNumber !== values.plateNumber) {
            changes.push(`اللوحة: ${editingVehicle.plateNumber} ← ${values.plateNumber}`);
          }
          if ((editingVehicle.brand || '') !== (values.brand || '')) {
            changes.push(`الماركة: ${values.brand || 'بدون'}`);
          }
          if (editingVehicle.layoutType !== values.layoutType) {
            changes.push(
              `المخطط: ${VEHICLE_LAYOUTS[values.layoutType]?.name || values.layoutType}`
            );
          }
          const logEntry: any = {
            vehicleId: editingVehicle.id,
            positionIndex: 0,
            tireSerialNumber: 'N/A',
            action: 'update',
            techId: profile?.uid || user?.id,
            techName: profile?.name || user?.email?.split('@')[0] || 'مدير',
            timestamp: new Date().toISOString(),
            notes:
              changes.length > 0
                ? `تعديل تفاصيل المركبة ${values.plateNumber} (${changes.join(' · ')})`
                : `تعديل تفاصيل المركبة: ${values.plateNumber}`,
          };

          const { error: logError } = await db.from('logs').insert([logEntry]);
          if (logError) console.error('Error logging vehicle update:', logError);
        }
      } else {
        const { error } = await db.from('vehicles').insert([
          {
            plateNumber: values.plateNumber,
            brand: values.brand,
            type: values.type,
            layoutType: values.layoutType,
            driverId: values.driverId ?? null,
            created_at: new Date().toISOString(),
          },
        ]);

        if (error) throw error;

        const { data: newV } = await db
          .from('vehicles')
          .select('id')
          .eq('plateNumber', values.plateNumber)
          .single();

        if (newV && (profile?.uid || user?.id)) {
          const logEntry: any = {
            vehicleId: newV.id,
            positionIndex: 0,
            tireSerialNumber: 'N/A',
            action: 'add',
            techId: profile?.uid || user?.id,
            techName: profile?.name || user?.email?.split('@')[0] || 'مدير',
            timestamp: new Date().toISOString(),
            notes: values.brand
              ? `إضافة مركبة جديدة: ${values.plateNumber} (${values.brand})`
              : `إضافة مركبة جديدة: ${values.plateNumber}`,
          };

          const { error: logError } = await db.from('logs').insert([logEntry]);
          if (logError) console.error('Error logging vehicle add:', logError);
        }
      }

      await fetchVehicles();
      setIsModalOpen(false);
      setEditingVehicle(null);
      setFormError(null);
    } catch (error: any) {
      console.error('Error saving vehicle:', error);
      setFormError(
        error.message ||
          (editingVehicle
            ? 'حدث خطأ أثناء تعديل تفاصيل المركبة'
            : 'حدث خطأ أثناء إضافة المركبة')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const availableFleetBrands = Array.from(
    new Set<string>(
      vehicles
        .map((v) => v.brand?.trim())
        .filter((b): b is string => Boolean(b))
    )
  ).sort((a, b) => a.localeCompare(b));

  const filteredVehicles = vehicles.filter((v) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (v.plateNumber || '').toLowerCase().includes(q) ||
      (v.brand || '').toLowerCase().includes(q);
    const matchesType = filterType === 'all' || v.type === filterType;
    const matchesBrand = filterBrand === 'all' || (v.brand || '') === filterBrand;
    return matchesSearch && matchesType && matchesBrand;
  });

  const editingSummary = editingVehicle ? mountedSummaryByVehicle[editingVehicle.id] : undefined;

  return (
    <div className="space-y-8" dir="rtl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">المركبات والمقطورات</h1>
          <p className="text-slate-500 text-sm">إدارة الشاحنات والمقطورات في الأسطول</p>
        </div>

        {canAddVehicle && (
          <button
            type="button"
            onClick={openAddModal}
            className="bg-indigo-600 text-white px-5 py-3 rounded-2xl font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-600/20"
          >
            <Plus className="w-5 h-5" />
            <span>إضافة مركبة</span>
          </button>
        )}
      </div>

      <div className="flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
          <input
            type="text"
            placeholder="البحث برقم اللوحة أو الماركة..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-12 pl-4 py-3 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all shadow-sm text-sm"
          />
        </div>

        <div className="relative min-w-[190px]">
          <Filter className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full pr-10 pl-4 py-3 bg-white border border-slate-200 rounded-2xl appearance-none focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all shadow-sm text-sm font-bold text-slate-600"
          >
            <option value="all">كل الأنواع</option>
            {VEHICLE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.shortLabel}
              </option>
            ))}
          </select>
        </div>

        {availableFleetBrands.length > 0 && (
          <div className="relative min-w-[180px]">
            <Filter className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
            <select
              value={filterBrand}
              onChange={(e) => setFilterBrand(e.target.value)}
              className="w-full pr-10 pl-4 py-3 bg-white border border-slate-200 rounded-2xl appearance-none focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all shadow-sm text-sm font-bold text-slate-600"
            >
              <option value="all">كل الماركات</option>
              {availableFleetBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="text-center py-20 text-slate-500">جاري تحميل البيانات...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredVehicles.map((vehicle) => {
            const typeMeta = getVehicleTypeMeta(vehicle.type);
            const totalTires = getLayoutTireCount(vehicle.layoutType);
            const assignedDriver = vehicle.driverId
              ? drivers.find((d) => d.id === vehicle.driverId)
              : null;
            return (
              <div
                key={vehicle.id}
                className="group bg-white border border-slate-200 rounded-3xl p-6 hover:border-indigo-300 hover:shadow-xl hover:shadow-indigo-500/5 transition-all relative overflow-hidden flex flex-col"
              >
                <div className="absolute top-0 left-0 w-2 h-full bg-slate-100 group-hover:bg-indigo-500 transition-colors" />

                <div className="flex items-start justify-between gap-2 mb-4">
                  <Link
                    to={`/vehicle/${vehicle.id}`}
                    className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-600 group-hover:bg-indigo-50 group-hover:text-indigo-600 transition-colors shrink-0"
                    aria-label={`فتح تفاصيل المركبة ${vehicle.plateNumber}`}
                  >
                    <Truck className="w-6 h-6" />
                  </Link>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'px-3 py-1 rounded-full text-[10px] font-bold tracking-wider',
                        typeMeta.badgeClass
                      )}
                    >
                      {typeMeta.shortLabel}
                    </span>
                    {canEditVehicle && (
                      <button
                        type="button"
                        onClick={() => openEditModal(vehicle)}
                        title="تعديل تفاصيل المركبة"
                        className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <Link to={`/vehicle/${vehicle.id}`} className="block flex-1">
                  <h3 className="text-2xl font-black text-slate-900 mb-1">{vehicle.plateNumber}</h3>
                  {vehicle.brand && (
                    <p className="text-xs font-bold text-indigo-700 tracking-wide mb-1">
                      {vehicle.brand}
                    </p>
                  )}
                  <p className="text-slate-500 text-sm mb-3">
                    {VEHICLE_LAYOUTS[vehicle.layoutType]?.name || vehicle.layoutType}
                  </p>
                  {assignedDriver && (
                    <p className="text-xs font-semibold text-slate-600 mb-4 truncate">
                      السائق: {assignedDriver.name}
                    </p>
                  )}
                </Link>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-400 tabular-nums">
                    {totalTires > 0 ? `${totalTires} عجلة` : '-'}
                    {(mountedSummaryByVehicle[vehicle.id]?.spareCount || 0) > 0
                      ? ` · ${mountedSummaryByVehicle[vehicle.id].spareCount} احتياطي`
                      : ''}
                  </span>
                  <Link
                    to={`/vehicle/${vehicle.id}`}
                    className="flex items-center text-indigo-600 text-sm font-bold gap-1 group-hover:gap-2 transition-all"
                  >
                    <span>عرض التفاصيل</span>
                    <ChevronRight className="w-4 h-4 rotate-180" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <VehicleFormModal
        isOpen={isModalOpen}
        mode={editingVehicle ? 'edit' : 'add'}
        initialVehicle={editingVehicle}
        drivers={drivers}
        mountedTireCount={editingSummary?.count || 0}
        minRequiredSlots={editingSummary?.minRequiredSlots || 0}
        isSubmitting={isSubmitting}
        error={formError}
        onClose={closeModal}
        onSubmit={handleSaveVehicle}
      />
    </div>
  );
}

function cn(...classes: any[]) {
  return classes.filter(Boolean).join(' ');
}
