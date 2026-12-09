import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Vehicle, VehicleLayoutId, VehicleType } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Truck, Search, ChevronRight, Filter } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import {
  VEHICLE_LAYOUTS,
  VEHICLE_TYPE_OPTIONS,
  getVehicleTypeMeta,
  getLayoutsForType,
  getLayoutTireCount,
} from '../constants/vehicleLayouts';
import {
  VEHICLE_BRAND_GROUPS,
  CUSTOM_BRAND_VALUE,
} from '../constants/vehicleBrands';

export default function Vehicles() {
  const { isAdmin, isMaintenanceManager, profile, user } = useAuth();
  const canAddVehicle = isAdmin || isMaintenanceManager;
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterBrand, setFilterBrand] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // New vehicle form state
  const [plateNumber, setPlateNumber] = useState('');
  const [brand, setBrand] = useState('');
  const [customBrand, setCustomBrand] = useState('');
  const [type, setType] = useState<VehicleType>('tractor');
  const [layoutType, setLayoutType] = useState<VehicleLayoutId>('tractor_4x2');
  const [showAllLayouts, setShowAllLayouts] = useState(false);

  const fetchVehicles = async () => {
    try {
      const { data, error } = await supabase
        .from('vehicles')
        .select('*')
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      setVehicles(data.map((v: any) => ({
        ...v,
        plateNumber: v.plateNumber || v.plate_number,
        brand: v.brand || null,
        layoutType: v.layoutType || v.layout_type,
        driverId: v.driverId || v.driver_id,
        createdAt: v.created_at
      })) as Vehicle[]);
    } catch (error) {
      console.error('Error fetching vehicles:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();

    const channel = supabase
      .channel('vehicles_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vehicles' }, () => {
        fetchVehicles();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddVehicle || isSubmitting) return;

    const resolvedBrand =
      brand === CUSTOM_BRAND_VALUE ? customBrand.trim() : brand.trim();

    if (!plateNumber.trim()) {
      setFormError('يرجى إدخال رقم اللوحة');
      return;
    }

    if (brand === CUSTOM_BRAND_VALUE && !resolvedBrand) {
      setFormError('يرجى كتابة اسم الماركة المخصصة');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);

    try {
      const { error } = await supabase
        .from('vehicles')
        .insert([{
          plateNumber: plateNumber.trim(),
          brand: resolvedBrand || null,
          type,
          layoutType,
          created_at: new Date().toISOString()
        }]);
      
      if (error) throw error;
      
      // Log the activity
      const { data: newV } = await supabase.from('vehicles').select('id').eq('plateNumber', plateNumber.trim()).single();
      if (newV && (profile?.uid || user?.id)) {
        const logEntry: any = {
          vehicleId: newV.id,
          positionIndex: 0,
          tireSerialNumber: 'N/A',
          action: 'add',
          techId: profile?.uid || user?.id,
          techName: profile?.name || user?.email?.split('@')[0] || 'مدير',
          timestamp: new Date().toISOString(),
          notes: resolvedBrand
            ? `إضافة مركبة جديدة: ${plateNumber.trim()} (${resolvedBrand})`
            : `إضافة مركبة جديدة: ${plateNumber.trim()}`
        };
        
        const { error: logError } = await supabase.from('logs').insert([logEntry]);
        if (logError) console.error('Error logging vehicle add:', logError);
      }

      await fetchVehicles();
      setIsAddModalOpen(false);
      setPlateNumber('');
      setBrand('');
      setCustomBrand('');
      setFormError(null);
    } catch (error: any) {
      console.error('Error adding vehicle:', error);
      setFormError('حدث خطأ أثناء إضافة المركبة: ' + (error.message || ''));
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

  const filteredVehicles = vehicles.filter(v => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (v.plateNumber || '').toLowerCase().includes(q) ||
      (v.brand || '').toLowerCase().includes(q);
    const matchesType = filterType === 'all' || v.type === filterType;
    const matchesBrand = filterBrand === 'all' || (v.brand || '') === filterBrand;
    return matchesSearch && matchesType && matchesBrand;
  });

  return (
    <div className="space-y-8" dir="rtl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">المركبات والمقطورات</h1>
          <p className="text-slate-500 text-sm">إدارة الشاحنات والمقطورات في الأسطول</p>
        </div>
        
        {canAddVehicle && (
          <button 
            onClick={() => {
              setFormError(null);
              setIsAddModalOpen(true);
            }}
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
              <option key={opt.value} value={opt.value}>{opt.shortLabel}</option>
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
                <option key={b} value={b}>{b}</option>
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
            return (
            <Link 
              key={vehicle.id} 
              to={`/vehicle/${vehicle.id}`}
              className="group block bg-white border border-slate-200 rounded-3xl p-6 hover:border-indigo-300 hover:shadow-xl hover:shadow-indigo-500/5 transition-all relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-2 h-full bg-slate-100 group-hover:bg-indigo-500 transition-colors" />
              
              <div className="flex items-start justify-between mb-4">
                <div className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-600 group-hover:bg-indigo-50 group-hover:text-indigo-600 transition-colors">
                  <Truck className="w-6 h-6" />
                </div>
                <span className={cn(
                  "px-3 py-1 rounded-full text-[10px] font-bold tracking-wider",
                  typeMeta.badgeClass
                )}>
                  {typeMeta.shortLabel}
                </span>
              </div>

              <h3 className="text-2xl font-black text-slate-900 mb-1">{vehicle.plateNumber}</h3>
              {vehicle.brand && (
                <p className="text-xs font-bold text-indigo-700 tracking-wide mb-1">
                  {vehicle.brand}
                </p>
              )}
              <p className="text-slate-500 text-sm mb-6">{VEHICLE_LAYOUTS[vehicle.layoutType]?.name || vehicle.layoutType}</p>

              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <span className="text-xs font-bold text-slate-400 tabular-nums">
                  {totalTires > 0 ? `${totalTires} عجلة` : '-'}
                </span>
                <div className="flex items-center text-indigo-600 text-sm font-bold gap-1 group-hover:gap-2 transition-all">
                  <span>عرض التفاصيل</span>
                  <ChevronRight className="w-4 h-4 rotate-180" />
                </div>
              </div>
            </Link>
            );
          })}
        </div>
      )}

      {/* Add Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl p-7 max-h-[90vh] overflow-y-auto"
              dir="rtl"
            >
              <h2 className="text-2xl font-bold text-slate-900 mb-6">إضافة مركبة جديدة</h2>
              <form onSubmit={handleAddVehicle} className="space-y-5">
                {formError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {formError}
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
                  <label className="block text-sm font-bold text-slate-700 mb-2">الماركة (العلامة التجارية)</label>
                  <select
                    required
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
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">نوع المركبة / المقطورة</label>
                  <select 
                    value={type}
                    onChange={(e) => {
                      const newType = e.target.value as VehicleType;
                      setType(newType);
                      const meta = getVehicleTypeMeta(newType);
                      setLayoutType(meta.defaultLayout);
                    }}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium text-slate-800"
                  >
                    {VEHICLE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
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
                      }
                    }}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium text-slate-800"
                  >
                    {showAllLayouts ? (
                      VEHICLE_TYPE_OPTIONS.map((cat) => {
                        const catLayouts = getLayoutsForType(cat.value);
                        if (catLayouts.length === 0) return null;
                        return (
                          <optgroup key={cat.value} label={cat.label}>
                            {catLayouts.map((l) => (
                              <option key={l.id} value={l.id}>{l.name}</option>
                            ))}
                          </optgroup>
                        );
                      })
                    ) : (
                      getLayoutsForType(type).map((l) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))
                    )}
                  </select>
                </div>

                {/* Live Compact Wheel Layout Preview */}
                {VEHICLE_LAYOUTS[layoutType] && (() => {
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
                            <div key={axle.id} className="flex items-center justify-center gap-2 w-full max-w-[240px]">
                              <div className="flex items-center gap-1">
                                {Array.from({ length: perSide }).map((_, i) => (
                                  <span
                                    key={`l-${i}`}
                                    className={cn(
                                      "w-3 h-5 rounded-sm border",
                                      axle.isSteering
                                        ? "bg-indigo-600 border-indigo-700"
                                        : "bg-slate-800 border-slate-900"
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
                                      "w-3 h-5 rounded-sm border",
                                      axle.isSteering
                                        ? "bg-indigo-600 border-indigo-700"
                                        : "bg-slate-800 border-slate-900"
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
                    disabled={isSubmitting}
                    className="flex-1 bg-indigo-600 text-white font-bold py-3 rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <span>حفظ</span>}
                  </button>
                  <button 
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setIsAddModalOpen(false)}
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
    </div>
  );
}

function cn(...classes: any[]) {
  return classes.filter(Boolean).join(' ');
}
