import React, { useEffect, useMemo, useState } from 'react';
import { db } from '../lib/dbClient';
import { Tire, TireCondition, TireLog, Vehicle } from '../types';
import { TIRE_CONDITION_OPTIONS } from '../constants/tireConditions';
import {
  formatTirePosition,
  getLayoutTireCount,
  getSparePositionIndices,
  getVehicleTypeMeta,
  isSparePosition,
} from '../constants/vehicleLayouts';
import {
  RotateCcw,
  Package,
  Truck,
  X,
  Search,
  AlertTriangle,
  CheckCircle2,
  Disc,
  Lock,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';

export interface CancelScrapResult {
  destination: 'stock' | 'mount';
  vehicleId?: string;
  vehiclePlate?: string;
  positionIndex?: number;
}

interface CancelScrapModalProps {
  tire: Tire | null;
  scrapLog?: TireLog | null;
  vehicles?: Vehicle[];
  onClose: () => void;
  onSuccess: (result: CancelScrapResult) => void;
}

export default function CancelScrapModal({
  tire,
  scrapLog,
  vehicles: providedVehicles,
  onClose,
  onSuccess,
}: CancelScrapModalProps) {
  const [destination, setDestination] = useState<'stock' | 'mount'>('stock');
  const [condition, setCondition] = useState<TireCondition>('used');
  const [reason, setReason] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [selectedPosition, setSelectedPosition] = useState<number | null>(null);
  const [mileageAtInstall, setMileageAtInstall] = useState<string>('');
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [vehiclesList, setVehiclesList] = useState<Vehicle[]>([]);
  const [mountedTires, setMountedTires] = useState<Tire[]>([]);
  const [loadingFleet, setLoadingFleet] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const originalVehicleId = scrapLog?.vehicleId || null;
  const originalPosition =
    scrapLog && scrapLog.vehicleId ? (scrapLog.positionIndex ?? null) : null;

  // Reset form and load vehicles + mounted tires when modal opens
  useEffect(() => {
    if (!tire) return;

    setDestination('stock');
    setCondition('used');
    setReason('');
    setMileageAtInstall(
      tire.mileageAtInstall !== undefined && tire.mileageAtInstall !== null
        ? String(tire.mileageAtInstall)
        : ''
    );
    setVehicleSearch('');
    setErrorMsg(null);
    setSelectedVehicleId(originalVehicleId || '');
    setSelectedPosition(null);

    let active = true;
    const loadFleet = async () => {
      setLoadingFleet(true);
      try {
        const [{ data: mountedData }, vehiclesRes] = await Promise.all([
          db.from('tires').select('*').eq('status', 'mounted'),
          providedVehicles && providedVehicles.length > 0
            ? Promise.resolve({ data: providedVehicles })
            : db.from('vehicles').select('*'),
        ]);

        if (!active) return;

        const mappedMounted = (mountedData || []).map((t: any) => ({
          ...t,
          serialNumber: t.serialNumber || t.serial_number,
          currentVehicleId: t.currentVehicleId || t.current_vehicle_id,
          currentPosition: t.currentPosition ?? t.current_position,
        })) as Tire[];
        setMountedTires(mappedMounted);

        const mappedVehicles = (vehiclesRes.data || []).map((v: any) => ({
          ...v,
          plateNumber: v.plateNumber || v.plate_number,
          layoutType: v.layoutType || v.layout_type,
          driverId: v.driverId || v.driver_id,
          createdAt: v.createdAt || v.created_at,
        })) as Vehicle[];
        setVehiclesList(mappedVehicles);

        // Pre-select original vehicle if it exists
        if (originalVehicleId && mappedVehicles.some((v) => v.id === originalVehicleId)) {
          setSelectedVehicleId(originalVehicleId);
        } else {
          setSelectedVehicleId('');
        }
      } catch (err) {
        console.error('Failed to load fleet data for cancel scrap:', err);
      } finally {
        if (active) setLoadingFleet(false);
      }
    };

    loadFleet();
    return () => {
      active = false;
    };
  }, [tire, originalVehicleId, providedVehicles]);

  const mountedByVehicleAndPos = useMemo(() => {
    const map = new Map<string, Map<number, Tire>>();
    for (const mt of mountedTires) {
      if (!mt.currentVehicleId || mt.currentPosition === null || mt.currentPosition === undefined) {
        continue;
      }
      let posMap = map.get(mt.currentVehicleId);
      if (!posMap) {
        posMap = new Map<number, Tire>();
        map.set(mt.currentVehicleId, posMap);
      }
      posMap.set(mt.currentPosition, mt);
    }
    return map;
  }, [mountedTires]);

  const selectedVehicle = useMemo(
    () => vehiclesList.find((v) => v.id === selectedVehicleId) || null,
    [vehiclesList, selectedVehicleId]
  );

  const positionSlots = useMemo(() => {
    if (!selectedVehicle) return [];
    const axleCount = getLayoutTireCount(selectedVehicle.layoutType);
    const axleIndices = Array.from({ length: axleCount }, (_, idx) => idx);
    const spareIndices = getSparePositionIndices();
    const allIndices = [...axleIndices, ...spareIndices];
    const occupiedMap = mountedByVehicleAndPos.get(selectedVehicle.id) || new Map<number, Tire>();

    return allIndices.map((pos) => {
      const occupant = occupiedMap.get(pos) || null;
      const isOriginalSlot =
        originalVehicleId === selectedVehicle.id && originalPosition === pos;
      return {
        pos,
        label: formatTirePosition(pos, { short: true }),
        fullLabel: formatTirePosition(pos),
        isSpare: isSparePosition(pos),
        occupant,
        isOriginalSlot,
      };
    });
  }, [selectedVehicle, mountedByVehicleAndPos, originalVehicleId, originalPosition]);

  // Auto-select original position (if empty) or first empty position when vehicle changes
  useEffect(() => {
    if (!selectedVehicle) {
      setSelectedPosition(null);
      return;
    }

    const originalSlot = positionSlots.find((s) => s.isOriginalSlot && !s.occupant);
    if (originalSlot) {
      setSelectedPosition(originalSlot.pos);
      return;
    }

    // Keep current selectedPosition if still valid & empty on this vehicle
    if (
      selectedPosition !== null &&
      positionSlots.some((s) => s.pos === selectedPosition && !s.occupant)
    ) {
      return;
    }

    const firstEmpty = positionSlots.find((s) => !s.occupant);
    setSelectedPosition(firstEmpty ? firstEmpty.pos : null);
  }, [selectedVehicle, positionSlots]);

  const filteredVehicles = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    const list = q
      ? vehiclesList.filter(
          (v) =>
            (v.plateNumber || '').toLowerCase().includes(q) ||
            (v.brand || '').toLowerCase().includes(q)
        )
      : vehiclesList;

    // Sort original vehicle to top
    return [...list].sort((a, b) => {
      if (a.id === originalVehicleId) return -1;
      if (b.id === originalVehicleId) return 1;
      return (a.plateNumber || '').localeCompare(b.plateNumber || '');
    });
  }, [vehiclesList, vehicleSearch, originalVehicleId]);

  const getEmptySlotCount = (vehicle: Vehicle) => {
    const total = getLayoutTireCount(vehicle.layoutType) + getSparePositionIndices().length;
    const occupied = mountedByVehicleAndPos.get(vehicle.id)?.size || 0;
    return Math.max(0, total - occupied);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tire || submitting) return;

    setErrorMsg(null);

    if (destination === 'mount') {
      if (!selectedVehicleId) {
        setErrorMsg('يرجى اختيار المركبة المراد إعادة تركيب العجلة عليها');
        return;
      }
      if (selectedPosition === null) {
        setErrorMsg('يرجى اختيار موضع فارغ لتركيب العجلة');
        return;
      }
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem('auth_token') || '';
      const res = await fetch(`/api/tires/${encodeURIComponent(tire.id)}/cancel-scrap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token ? `Bearer ${token}` : '',
        },
        body: JSON.stringify({
          destination,
          condition,
          reason: reason.trim() || undefined,
          vehicleId: destination === 'mount' ? selectedVehicleId : undefined,
          positionIndex: destination === 'mount' ? selectedPosition : undefined,
          mileageAtInstall:
            destination === 'mount' && mileageAtInstall.trim()
              ? Number(mileageAtInstall.trim())
              : undefined,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(body?.error || 'تعذر إلغاء إتلاف العجلة، يرجى المحاولة مرة أخرى');
        return;
      }

      onSuccess({
        destination,
        vehicleId: body?.data?.vehicleId,
        vehiclePlate: body?.data?.vehiclePlate,
        positionIndex: body?.data?.positionIndex,
      });
      onClose();
    } catch (err: any) {
      console.error('Cancel scrap failed:', err);
      setErrorMsg('حدث خطأ في الاتصال بالخادم أثناء تنفيذ العملية');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {tire && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !submitting && onClose()}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
          />
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 16 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 16 }}
            className="relative z-10 w-full max-w-2xl bg-white rounded-[2rem] shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900">إلغاء إتلاف العجلة</h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5 flex items-center gap-1.5">
                    <span className="font-mono font-bold text-slate-800">#{tire.serialNumber}</span>
                    <span>·</span>
                    <span>{tire.brand || '-'}</span>
                    <span>·</span>
                    <span>{tire.size || '-'}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Destination Selection */}
              <div className="space-y-2.5">
                <label className="text-xs font-black text-slate-700 block">
                  اختر مكان إرجاع العجلة بعد إلغاء الإتلاف
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDestination('stock');
                      setErrorMsg(null);
                    }}
                    className={cn(
                      'p-4 rounded-2xl border-2 text-right transition-all flex items-start gap-3',
                      destination === 'stock'
                        ? 'border-indigo-600 bg-indigo-50/70 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                        destination === 'stock'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-500'
                      )}
                    >
                      <Package className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-black text-sm text-slate-900">إرجاع إلى المخزن</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        إعادة العجلة إلى قائمة المخزون لتصبح متاحة للتركيب لاحقاً
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDestination('mount');
                      setErrorMsg(null);
                    }}
                    className={cn(
                      'p-4 rounded-2xl border-2 text-right transition-all flex items-start gap-3',
                      destination === 'mount'
                        ? 'border-emerald-600 bg-emerald-50/70 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    )}
                  >
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                        destination === 'mount'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-500'
                      )}
                    >
                      <Truck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-black text-sm text-slate-900">إعادة تركيب على مركبة</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        تحديد المركبة والموضع الفارغ وإعادة تركيب العجلة مباشرة
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Mount Options */}
              {destination === 'mount' && (
                <div className="space-y-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-black text-slate-700">
                        1. اختر المركبة / المقطورة
                      </label>
                      {originalVehicleId && (
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-lg">
                          تم تمييز المركبة السابقة للعجلة
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={vehicleSearch}
                        onChange={(e) => setVehicleSearch(e.target.value)}
                        placeholder="ابحث برقم اللوحة أو الماركة..."
                        className="w-full pr-10 pl-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>

                    {loadingFleet ? (
                      <div className="py-6 text-center text-xs text-slate-400 font-bold">
                        جاري تحميل المركبات والمواضع المتاحة...
                      </div>
                    ) : filteredVehicles.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400 font-bold">
                        لا توجد مركبات مطابقة للبحث
                      </div>
                    ) : (
                      <div className="max-h-44 overflow-y-auto space-y-1.5 pl-1">
                        {filteredVehicles.map((v) => {
                          const emptySlots = getEmptySlotCount(v);
                          const isSelected = selectedVehicleId === v.id;
                          const isOriginal = v.id === originalVehicleId;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setSelectedVehicleId(v.id);
                                setErrorMsg(null);
                              }}
                              className={cn(
                                'w-full px-3.5 py-2.5 rounded-xl border text-right flex items-center justify-between gap-3 transition-all',
                                isSelected
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-300'
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Truck
                                  className={cn(
                                    'w-4 h-4 shrink-0',
                                    isSelected ? 'text-white' : 'text-slate-400'
                                  )}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-black text-xs">{v.plateNumber}</span>
                                    {isOriginal && (
                                      <span
                                        className={cn(
                                          'text-[10px] font-bold px-2 py-0.5 rounded-md',
                                          isSelected
                                            ? 'bg-white/20 text-white'
                                            : 'bg-amber-100 text-amber-800'
                                        )}
                                      >
                                        المركبة السابقة
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    className={cn(
                                      'text-[10px] font-semibold block',
                                      isSelected ? 'text-emerald-100' : 'text-slate-400'
                                    )}
                                  >
                                    {getVehicleTypeMeta(v.type).shortLabel}
                                    {v.brand ? ` · ${v.brand}` : ''}
                                  </span>
                                </div>
                              </div>
                              <span
                                className={cn(
                                  'text-[11px] font-bold px-2.5 py-1 rounded-lg shrink-0',
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : emptySlots > 0
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-rose-50 text-rose-600'
                                )}
                              >
                                {emptySlots > 0 ? `${emptySlots} موضع فارغ` : 'ممتلئة'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Position Selector */}
                  {selectedVehicle && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-200">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-black text-slate-700">
                          2. اختر الموضع الفارغ على المركبة ({selectedVehicle.plateNumber})
                        </label>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {positionSlots.map((slot) => {
                          const isOccupied = Boolean(slot.occupant);
                          const isChosen = selectedPosition === slot.pos;
                          return (
                            <button
                              key={slot.pos}
                              type="button"
                              disabled={isOccupied}
                              onClick={() => {
                                setSelectedPosition(slot.pos);
                                setErrorMsg(null);
                              }}
                              className={cn(
                                'p-2.5 rounded-xl border text-right transition-all flex flex-col gap-1',
                                isOccupied
                                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-75'
                                  : isChosen
                                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-emerald-400'
                              )}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-black">{slot.label}</span>
                                {isOccupied ? (
                                  <Lock className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                                ) : isChosen ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-white" />
                                ) : (
                                  <Disc className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                                )}
                              </div>
                              {isOccupied ? (
                                <span className="text-[10px] font-mono truncate">
                                  مشغول: #{slot.occupant?.serialNumber}
                                </span>
                              ) : (
                                <span
                                  className={cn(
                                    'text-[10px] font-bold',
                                    isChosen ? 'text-emerald-100' : 'text-emerald-600'
                                  )}
                                >
                                  {slot.isOriginalSlot ? 'فارغ · الموضع السابق' : 'فارغ ومتاح'}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {positionSlots.every((s) => Boolean(s.occupant)) && (
                        <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 p-3 rounded-xl">
                          جميع مواضع هذه المركبة مشغولة حالياً. يرجى اختيار مركبة أخرى أو إرجاع العجلة إلى المخزن.
                        </p>
                      )}

                      <div className="pt-1">
                        <label className="text-xs font-bold text-slate-600 block mb-1">
                          قراءة العداد عند إعادة التركيب (اختياري)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={mileageAtInstall}
                          onChange={(e) => setMileageAtInstall(e.target.value)}
                          placeholder="مثال: 185000"
                          className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Condition & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 block">
                    حالة العجلة بعد إلغاء الإتلاف
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as TireCondition)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    {TIRE_CONDITION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 block">
                    سبب إلغاء الإتلاف (اختياري)
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="مثال: إتلاف بالخطأ / صالحة للخدمة"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="px-5 py-3 rounded-2xl text-sm font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  disabled={
                    submitting ||
                    (destination === 'mount' && (!selectedVehicleId || selectedPosition === null))
                  }
                  className={cn(
                    'px-6 py-3 rounded-2xl text-sm font-bold text-white transition-all shadow-lg flex items-center gap-2 disabled:opacity-50',
                    destination === 'mount'
                      ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                      : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20'
                  )}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'جاري التنفيذ...'
                      : destination === 'mount'
                      ? 'إلغاء الإتلاف وإعادة التركيب'
                      : 'إلغاء الإتلاف وإرجاع للمخزن'}
                  </span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
