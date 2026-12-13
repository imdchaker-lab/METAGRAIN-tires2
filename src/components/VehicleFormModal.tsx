import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, Container, Pencil, Plus, Truck, User, X } from 'lucide-react';
import { Driver, Vehicle, VehicleLayoutId, VehicleType } from '../types';
import {
  VEHICLE_LAYOUTS,
  VEHICLE_TYPE_GROUPS,
  VehicleCategoryGroup,
  getVehicleTypeMeta,
  getVehicleTypesByGroup,
  getLayoutsForType,
  getLayoutTireCount,
} from '../constants/vehicleLayouts';
import {
  ALL_VEHICLE_BRANDS,
  VEHICLE_BRAND_GROUPS,
  CUSTOM_BRAND_VALUE,
} from '../constants/vehicleBrands';

export interface VehicleFormValues {
  plateNumber: string;
  brand: string | null;
  type: VehicleType;
  layoutType: VehicleLayoutId;
  driverId?: string | null;
}

interface VehicleFormModalProps {
  isOpen: boolean;
  mode: 'add' | 'edit';
  initialVehicle?: Vehicle | null;
  drivers?: Driver[];
  /** Highest mounted tire position index + 1 (i.e. minimum required wheel slots to avoid orphaning mounted tires) */
  minRequiredSlots?: number;
  mountedTireCount?: number;
  isSubmitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (values: VehicleFormValues) => Promise<void> | void;
}

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

export default function VehicleFormModal({
  isOpen,
  mode,
  initialVehicle,
  drivers,
  minRequiredSlots = 0,
  mountedTireCount = 0,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}: VehicleFormModalProps) {
  const [plateNumber, setPlateNumber] = useState('');
  const [brand, setBrand] = useState('');
  const [customBrand, setCustomBrand] = useState('');
  const [categoryGroup, setCategoryGroup] = useState<VehicleCategoryGroup>('vehicle');
  const [type, setType] = useState<VehicleType>('tractor');
  const [layoutType, setLayoutType] = useState<VehicleLayoutId>('tractor_4x2');
  const [driverId, setDriverId] = useState<string>('');
  const [showAllLayouts, setShowAllLayouts] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLocalError(null);
    setShowAllLayouts(false);

    if (mode === 'edit' && initialVehicle) {
      setPlateNumber(initialVehicle.plateNumber || '');
      const existingBrand = (initialVehicle.brand || '').trim();
      if (!existingBrand) {
        setBrand('');
        setCustomBrand('');
      } else if (ALL_VEHICLE_BRANDS.includes(existingBrand)) {
        setBrand(existingBrand);
        setCustomBrand('');
      } else {
        setBrand(CUSTOM_BRAND_VALUE);
        setCustomBrand(existingBrand);
      }
      const existingType = initialVehicle.type || 'tractor';
      const existingMeta = getVehicleTypeMeta(existingType);
      setCategoryGroup(existingMeta.group);
      setType(existingType);
      setLayoutType(initialVehicle.layoutType || existingMeta.defaultLayout);
      setDriverId(initialVehicle.driverId || '');
    } else {
      setPlateNumber('');
      setBrand('');
      setCustomBrand('');
      setCategoryGroup('vehicle');
      setType('tractor');
      setLayoutType('tractor_4x2');
      setDriverId('');
    }
  }, [isOpen, mode, initialVehicle]);

  const groupTypeOptions = getVehicleTypesByGroup(categoryGroup);

  const handleSelectCategoryGroup = (nextGroup: VehicleCategoryGroup) => {
    setCategoryGroup(nextGroup);
    const currentMeta = getVehicleTypeMeta(type);
    if (currentMeta.group !== nextGroup) {
      const nextOptions = getVehicleTypesByGroup(nextGroup);
      if (nextOptions.length > 0) {
        setType(nextOptions[0].value);
        setLayoutType(nextOptions[0].defaultLayout);
      }
    }
  };

  const selectedLayoutSlots = getLayoutTireCount(layoutType);
  const isLayoutTooSmall =
    mode === 'edit' && minRequiredSlots > 0 && selectedLayoutSlots < minRequiredSlots;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedPlate = plateNumber.trim();
    if (!trimmedPlate) {
      setLocalError('يرجى إدخال رقم اللوحة');
      return;
    }

    const resolvedBrand =
      brand === CUSTOM_BRAND_VALUE ? customBrand.trim() : brand.trim();

    if (brand === CUSTOM_BRAND_VALUE && !resolvedBrand) {
      setLocalError('يرجى كتابة اسم الماركة المخصصة');
      return;
    }

    if (isLayoutTooSmall) {
      setLocalError(
        `لا يمكن اختيار مخطط بعدد (${selectedLayoutSlots}) عجلات لوجود عجلات مركبة حتى الموضع رقم ${minRequiredSlots}. يرجى فك العجلات الزائدة أولاً.`
      );
      return;
    }

    setLocalError(null);

    const payload: VehicleFormValues = {
      plateNumber: trimmedPlate,
      brand: resolvedBrand || null,
      type,
      layoutType,
    };

    if (drivers !== undefined) {
      payload.driverId = driverId ? driverId : null;
    }

    await onSubmit(payload);
  };

  const displayError = localError || error;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !isSubmitting && onClose()}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 12 }}
            className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl p-7 max-h-[90vh] overflow-y-auto"
            dir="rtl"
          >
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shrink-0">
                  {mode === 'edit' ? <Pencil className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {mode === 'edit' ? 'تعديل تفاصيل المركبة' : 'إضافة مركبة جديدة'}
                  </h2>
                  {mode === 'edit' && initialVehicle && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      اللوحة الحالية: <span className="font-bold text-slate-700">{initialVehicle.plateNumber}</span>
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {displayError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{displayError}</span>
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">رقم اللوحة</label>
                <input
                  required
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all"
                  placeholder="مثال: 1234 أ ب ج"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  الماركة (العلامة التجارية)
                </label>
                <select
                  required={mode === 'add'}
                  value={brand}
                  onChange={(e) => {
                    setBrand(e.target.value);
                    if (e.target.value !== CUSTOM_BRAND_VALUE) {
                      setCustomBrand('');
                    }
                  }}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium text-slate-800"
                >
                  <option value="">اختر ماركة المركبة أو المقطورة...</option>
                  {VEHICLE_BRAND_GROUPS.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.brands.map((brandName) => (
                        <option key={brandName} value={brandName}>
                          {brandName}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value={CUSTOM_BRAND_VALUE}>أخرى (إدخال ماركة يدوياً)</option>
                </select>
                {brand === CUSTOM_BRAND_VALUE && (
                  <input
                    type="text"
                    required
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    placeholder="اكتب اسم الماركة..."
                    className="mt-2.5 w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                  />
                )}
              </div>

              <div className="space-y-3">
                <label className="block text-sm font-bold text-slate-700">
                  التصنيف والنوع (مركبة أم مقطورة)
                </label>

                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                  {VEHICLE_TYPE_GROUPS.map((grp) => {
                    const active = categoryGroup === grp.id;
                    const count = getVehicleTypesByGroup(grp.id).length;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => handleSelectCategoryGroup(grp.id)}
                        className={cn(
                          'py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2',
                          active
                            ? grp.id === 'trailer'
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                        )}
                      >
                        {grp.id === 'trailer' ? (
                          <Container className="w-4 h-4 shrink-0" />
                        ) : (
                          <Truck className="w-4 h-4 shrink-0" />
                        )}
                        <span>{grp.shortLabel}</span>
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums',
                            active ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                          )}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">
                    {categoryGroup === 'trailer' ? 'نوع المقطورة' : 'نوع المركبة'}
                  </label>
                  <select
                    value={type}
                    onChange={(e) => {
                      const newType = e.target.value as VehicleType;
                      const meta = getVehicleTypeMeta(newType);
                      setCategoryGroup(meta.group);
                      setType(newType);
                      setLayoutType(meta.defaultLayout);
                    }}
                    className={cn(
                      'w-full px-4 py-3 bg-slate-50 border rounded-xl focus:ring-2 focus:outline-none transition-all text-sm font-medium text-slate-800',
                      categoryGroup === 'trailer'
                        ? 'border-emerald-200 focus:ring-emerald-500'
                        : 'border-slate-200 focus:ring-indigo-500'
                    )}
                  >
                    {groupTypeOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-bold text-slate-700">مخطط العجلات</label>
                  <button
                    type="button"
                    onClick={() => setShowAllLayouts((prev) => !prev)}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    {showAllLayouts ? 'عرض مخططات النوع المختار فقط' : 'عرض جميع المخططات'}
                  </button>
                </div>
                <select
                  value={layoutType}
                  onChange={(e) => {
                    const chosenId = e.target.value as VehicleLayoutId;
                    setLayoutType(chosenId);
                    const chosenLayout = VEHICLE_LAYOUTS[chosenId];
                    if (chosenLayout && chosenLayout.category !== type) {
                      setType(chosenLayout.category);
                      setCategoryGroup(getVehicleTypeMeta(chosenLayout.category).group);
                    }
                  }}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium text-slate-800"
                >
                  {showAllLayouts
                    ? VEHICLE_TYPE_GROUPS.flatMap((grp) =>
                        getVehicleTypesByGroup(grp.id).map((cat) => {
                          const catLayouts = getLayoutsForType(cat.value);
                          if (catLayouts.length === 0) return null;
                          return (
                            <optgroup key={cat.value} label={`${grp.shortLabel} — ${cat.label}`}>
                              {catLayouts.map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.name}
                                </option>
                              ))}
                            </optgroup>
                          );
                        })
                      )
                    : getLayoutsForType(type).map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                </select>

                {mode === 'edit' && mountedTireCount > 0 && (
                  <p
                    className={cn(
                      'mt-2 text-xs font-medium flex items-center gap-1.5',
                      isLayoutTooSmall ? 'text-rose-600 font-bold' : 'text-slate-500'
                    )}
                  >
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isLayoutTooSmall
                        ? `تنبيه: يوجد ${mountedTireCount} عجلة مركبة (حتى الموضع ${minRequiredSlots})، والمخطط المختار يتسع لـ ${selectedLayoutSlots} عجلة فقط.`
                        : `يوجد حالياً ${mountedTireCount} عجلة مركبة على هذه المركبة.`}
                    </span>
                  </p>
                )}
              </div>

              {drivers !== undefined && (
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    السائق المعين (اختياري)
                  </label>
                  <div className="relative">
                    <User className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                    <select
                      value={driverId}
                      onChange={(e) => setDriverId(e.target.value)}
                      className="w-full pr-10 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium text-slate-800"
                    >
                      <option value="">بدون سائق معين</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                          {d.phone ? ` — ${d.phone}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    يمكن تعيين نفس السائق لأكثر من مركبة أو مقطورة في نفس الوقت
                  </p>
                </div>
              )}

              {/* Live Compact Wheel Layout Preview */}
              {VEHICLE_LAYOUTS[layoutType] &&
                (() => {
                  const previewLayout = VEHICLE_LAYOUTS[layoutType];
                  const totalWheels = getLayoutTireCount(layoutType);
                  const steeringCount = previewLayout.axles.filter((a) => a.isSteering).length;
                  return (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700">معاينة مخطط العجلات</span>
                        <span className="text-slate-500 tabular-nums">
                          {previewLayout.axles.length} محاور · {totalWheels} عجلة
                          {steeringCount > 0 ? ` · ${steeringCount} توجيه` : ''}
                        </span>
                      </div>
                      <div className="flex flex-col items-center gap-2 py-2">
                        {previewLayout.axles.map((axle, idx) => {
                          const perSide = axle.tireCount / 2;
                          return (
                            <div
                              key={axle.id}
                              className="flex items-center justify-center gap-2 w-full max-w-[240px]"
                            >
                              <div className="flex items-center gap-1">
                                {Array.from({ length: perSide }).map((_, i) => (
                                  <span
                                    key={`l-${i}`}
                                    className={cn(
                                      'w-3 h-5 rounded-sm border',
                                      axle.isSteering
                                        ? 'bg-indigo-600 border-indigo-700'
                                        : 'bg-slate-800 border-slate-900'
                                    )}
                                  />
                                ))}
                              </div>
                              <div className="flex-1 h-1.5 bg-slate-300 rounded-full relative flex items-center justify-center">
                                <span className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[9px] font-bold text-slate-500 tabular-nums leading-none">
                                  {idx + 1}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                {Array.from({ length: perSide }).map((_, i) => (
                                  <span
                                    key={`r-${i}`}
                                    className={cn(
                                      'w-3 h-5 rounded-sm border',
                                      axle.isSteering
                                        ? 'bg-indigo-600 border-indigo-700'
                                        : 'bg-slate-800 border-slate-900'
                                    )}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

              <div className="flex gap-4 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || isLayoutTooSmall}
                  className="flex-1 bg-indigo-600 text-white font-bold py-3 rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-lg shadow-indigo-100 flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <span>{mode === 'edit' ? 'حفظ التعديلات' : 'حفظ'}</span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="flex-1 bg-slate-100 text-slate-600 font-bold py-3 rounded-xl hover:bg-slate-200 transition-all"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
