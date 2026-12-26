import { useEffect, useMemo, useState } from 'react';
import React from 'react';
import { db } from '../lib/dbClient';
import { Tire, TireCondition, Vehicle } from '../types';
import { Disc, Search, Plus, Filter, PackageOpen, PackageCheck, X, Truck, ArrowLeft, History, Trash2, ScanBarcode, AlertTriangle, Pencil, CheckCircle2, Flame } from 'lucide-react';
import { cn } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { TIRE_CONDITION_OPTIONS, getTireConditionMeta } from '../constants/tireConditions';
import { getVehicleTypeMeta } from '../constants/vehicleLayouts';
import { ALL_TIRE_SIZES, CUSTOM_TIRE_SIZE_VALUE, TIRE_SIZE_GROUPS } from '../constants/tireSizes';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import BarcodeScannerModal from '../components/BarcodeScannerModal';
import ImageUploadField from '../components/ImageUploadField';

export default function Inventory() {
  const { isAdmin, isTech, user, profile } = useAuth();
  const navigate = useNavigate();
  const [tires, setTires] = useState<Tire[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [search, setSearch] = useState('');
  const [conditionFilter, setConditionFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [selectedTireForInstall, setSelectedTireForInstall] = useState<Tire | null>(null);
  const [selectedTireForScrap, setSelectedTireForScrap] = useState<Tire | null>(null);
  const [scrapReason, setScrapReason] = useState('');
  const [scrapImageUrl, setScrapImageUrl] = useState<string | null>(null);
  const [vehicleSearch, setVehicleSearch] = useState('');

  // Admin: Edit & Delete stock tire states
  const [editingTire, setEditingTire] = useState<Tire | null>(null);
  const [editSerialNumber, setEditSerialNumber] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editSize, setEditSize] = useState('');
  const [editCustomSize, setEditCustomSize] = useState('');
  const [editCondition, setEditCondition] = useState<TireCondition>('new');
  const [editFormError, setEditFormError] = useState<string | null>(null);
  const [deletingTire, setDeletingTire] = useState<Tire | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // New tire form state
  const [serialNumber, setSerialNumber] = useState('');
  const [brand, setBrand] = useState('');
  const [size, setSize] = useState('');
  const [customSize, setCustomSize] = useState('');
  const [addFormError, setAddFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [barcodeScannerTarget, setBarcodeScannerTarget] = useState<'add' | 'edit' | null>(null);

  const extraExistingSizes = useMemo(() => {
    const standardSet = new Set(ALL_TIRE_SIZES.map((s) => s.toLowerCase()));
    const extras = new Map<string, string>();
    for (const tire of tires) {
      const trimmed = (tire.size || '').trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!standardSet.has(key) && !extras.has(key)) {
        extras.set(key, trimmed);
      }
    }
    return Array.from(extras.values()).sort((a, b) => a.localeCompare(b));
  }, [tires]);

  const fetchData = async () => {
    try {
      // Fetch vehicles for installation
      const { data: vehicleData } = await db.from('vehicles').select('*');
      if (vehicleData) {
        setVehicles(vehicleData.map((v: any) => ({
          ...v,
          plateNumber: v.plateNumber || v.plate_number,
          layoutType: v.layoutType || v.layout_type,
          driverId: v.driverId || v.driver_id,
          createdAt: v.created_at
        })) as Vehicle[]);
      }

      // Only tires currently in stock (scrapped tires appear in ScrapLog)
      const { data: tireData } = await db
        .from('tires')
        .select('*')
        .eq('status', 'stock');
      if (tireData) {
        setTires(tireData.map((t: any) => ({
          ...t,
          serialNumber: t.serialNumber || t.serial_number,
          condition: (t.condition || 'new') as TireCondition,
          currentVehicleId: t.currentVehicleId || t.current_vehicle_id,
          currentPosition: t.currentPosition ?? t.current_position,
          mileageAtInstall: t.mileageAtInstall || t.mileage_at_install
        })) as Tire[]);
      }
    } catch (error) {
      console.error('Error fetching inventory:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    return db.subscribe(['tires', 'vehicles'], fetchData);
  }, []);

  const handleInstallClick = (tire: Tire) => {
    setSelectedTireForInstall(tire);
    setIsInstallModalOpen(true);
  };

  const handleSelectVehicle = (vehicle: Vehicle) => {
    if (!selectedTireForInstall) return;
    // Navigate to vehicle detail with the tire to be installed passed in state or query param
    navigate(`/vehicle/${vehicle.id}?installTireId=${selectedTireForInstall.id}`);
  };

  const filteredVehicles = vehicles.filter(v => 
    (v.plateNumber || "").toLowerCase().includes(vehicleSearch.toLowerCase())
  );

  const closeAddModal = () => {
    setIsAddModalOpen(false);
    setAddFormError(null);
  };

  const handleAddTire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTech || isSubmitting) return;

    const trimmedSerial = serialNumber.trim();
    const trimmedBrand = brand.trim();
    const resolvedSize =
      size === CUSTOM_TIRE_SIZE_VALUE ? customSize.trim() : size.trim();

    if (!trimmedSerial) {
      setAddFormError('يرجى إدخال الرقم التسلسلي للإطار');
      return;
    }
    if (!trimmedBrand) {
      setAddFormError('يرجى إدخال ماركة الإطار');
      return;
    }
    if (!resolvedSize) {
      setAddFormError(
        size === CUSTOM_TIRE_SIZE_VALUE
          ? 'يرجى كتابة المقاس المخصص للإطار'
          : 'يرجى اختيار مقاس الإطار من القائمة'
      );
      return;
    }

    setAddFormError(null);
    setIsSubmitting(true);
    try {
      const { data: newTire, error } = await db
        .from('tires')
        .insert([{
          serialNumber: trimmedSerial,
          brand: trimmedBrand,
          size: resolvedSize,
          status: 'stock',
          condition: 'new',
          created_at: new Date().toISOString()
        }])
        .select()
        .single();
      
      if (error) throw error;
      
      // Log the activity
      if (user) {
        const logEntry: any = {
          positionIndex: 0,
          tireId: newTire.id,
          tireSerialNumber: trimmedSerial,
          action: 'add',
          techId: user.id,
          techName: profile?.name || user.email?.split('@')[0] || 'مدير',
          timestamp: new Date().toISOString(),
          notes: `إضافة إطار جديد للمخزن: ${trimmedSerial}`
        };
        
        const { error: logError } = await db.from('logs').insert([logEntry]);
        if (logError) console.error('Error logging tire add:', logError);
      }

      await fetchData();
      setIsAddModalOpen(false);
      setSerialNumber('');
      setBrand('');
      setSize('');
      setCustomSize('');
      setAddFormError(null);
    } catch (error: any) {
      console.error('Error adding tire:', error);
      const errMsg = error?.message || '';
      setAddFormError(
        errMsg.includes('الرقم التسلسلي')
          ? errMsg
          : 'حدث خطأ أثناء إضافة الإطار: ' + errMsg
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleScrapTire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTech || !selectedTireForScrap || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const reasonText = scrapReason.trim() || 'إتلاف من المخزن';
      const nowIso = new Date().toISOString();

      const { error } = await db
        .from('tires')
        .update({
          status: 'scrap',
          condition: 'damaged',
          currentVehicleId: null,
          currentPosition: null,
          scrapReason: reasonText,
          scrappedAt: nowIso,
          scrapImageUrl: scrapImageUrl || null,
        })
        .eq('id', selectedTireForScrap.id);

      if (error) throw error;

      if (user) {
        await db.from('logs').insert([
          {
            positionIndex: 0,
            tireId: selectedTireForScrap.id,
            tireSerialNumber: selectedTireForScrap.serialNumber,
            action: 'scrap',
            techId: user.id,
            techName: profile?.name || user.email?.split('@')[0] || 'مدير',
            timestamp: nowIso,
            notes: reasonText,
          },
        ]);
      }

      setSelectedTireForScrap(null);
      setScrapReason('');
      setScrapImageUrl(null);
      await fetchData();
    } catch (error: any) {
      console.error('Error scrapping tire:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConditionChange = async (tire: Tire, newCondition: TireCondition) => {
    if (!isTech) return;
    try {
      const { error } = await db
        .from('tires')
        .update({ condition: newCondition })
        .eq('id', tire.id);

      if (error) throw error;

      const label = getTireConditionMeta(newCondition).label;
      if (user) {
        await db.from('logs').insert([
          {
            positionIndex: 0,
            tireId: tire.id,
            tireSerialNumber: tire.serialNumber,
            action: 'update',
            techId: user.id,
            techName: profile?.name || user.email?.split('@')[0] || 'مدير',
            timestamp: new Date().toISOString(),
            notes: `تغيير حالة العجلة إلى: ${label}`,
          },
        ]);
      }

      await fetchData();
    } catch (error) {
      console.error('Error updating tire condition:', error);
    }
  };

  const showTemporaryNotice = (message: string) => {
    setActionNotice(message);
    window.setTimeout(() => {
      setActionNotice((prev) => (prev === message ? null : prev));
    }, 4500);
  };

  const openEditTireModal = (tire: Tire) => {
    if (!isAdmin) return;
    setEditingTire(tire);
    setEditSerialNumber(tire.serialNumber || '');
    setEditBrand(tire.brand || '');
    const currentSize = (tire.size || '').trim();
    const knownSizes = new Set([
      ...ALL_TIRE_SIZES.map((s) => s.toLowerCase()),
      ...extraExistingSizes.map((s) => s.toLowerCase()),
    ]);
    if (!currentSize) {
      setEditSize('');
      setEditCustomSize('');
    } else if (knownSizes.has(currentSize.toLowerCase())) {
      const exactMatch =
        ALL_TIRE_SIZES.find((s) => s.toLowerCase() === currentSize.toLowerCase()) ||
        extraExistingSizes.find((s) => s.toLowerCase() === currentSize.toLowerCase()) ||
        currentSize;
      setEditSize(exactMatch);
      setEditCustomSize('');
    } else {
      setEditSize(CUSTOM_TIRE_SIZE_VALUE);
      setEditCustomSize(currentSize);
    }
    setEditCondition((tire.condition || 'new') as TireCondition);
    setEditFormError(null);
  };

  const closeEditTireModal = () => {
    if (isSubmitting) return;
    setEditingTire(null);
    setEditFormError(null);
  };

  const handleUpdateStockTire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingTire || isSubmitting) return;

    const trimmedSerial = editSerialNumber.trim();
    const trimmedBrand = editBrand.trim();
    const resolvedSize =
      editSize === CUSTOM_TIRE_SIZE_VALUE ? editCustomSize.trim() : editSize.trim();

    if (!trimmedSerial) {
      setEditFormError('يرجى إدخال الرقم التسلسلي للعجلة');
      return;
    }
    if (!trimmedBrand) {
      setEditFormError('يرجى إدخال ماركة العجلة');
      return;
    }
    if (!resolvedSize) {
      setEditFormError(
        editSize === CUSTOM_TIRE_SIZE_VALUE
          ? 'يرجى كتابة المقاس المخصص للعجلة'
          : 'يرجى اختيار مقاس العجلة'
      );
      return;
    }

    setEditFormError(null);
    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('auth_token') || '';
      const res = await fetch(`/api/tires/${encodeURIComponent(editingTire.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token ? `Bearer ${token}` : '',
        },
        body: JSON.stringify({
          serialNumber: trimmedSerial,
          brand: trimmedBrand,
          size: resolvedSize,
          condition: editCondition,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditFormError(body?.error || 'فشل تعديل بيانات العجلة');
        return;
      }

      setEditingTire(null);
      await fetchData();
      showTemporaryNotice(`تم تعديل بيانات العجلة #${trimmedSerial} بنجاح`);
    } catch (error: any) {
      console.error('Error updating stock tire:', error);
      setEditFormError('حدث خطأ في الاتصال بالخادم أثناء التعديل');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteStockTire = async () => {
    if (!isAdmin || !deletingTire || isSubmitting) return;

    setDeleteError(null);
    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('auth_token') || '';
      const res = await fetch(`/api/tires/${encodeURIComponent(deletingTire.id)}`, {
        method: 'DELETE',
        headers: {
          Authorization: token ? `Bearer ${token}` : '',
        },
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(body?.error || 'فشل حذف العجلة من المخزن');
        return;
      }

      const deletedSerial = deletingTire.serialNumber;
      setDeletingTire(null);
      await fetchData();
      showTemporaryNotice(`تم حذف العجلة #${deletedSerial} من المخزن بنجاح`);
    } catch (error: any) {
      console.error('Error deleting stock tire:', error);
      setDeleteError('حدث خطأ في الاتصال بالخادم أثناء الحذف');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filtered = tires.filter(t => {
    const matchesSearch =
      t.serialNumber?.toLowerCase().includes(search.toLowerCase()) ||
      t.brand?.toLowerCase().includes(search.toLowerCase());
    const matchesCondition =
      conditionFilter === 'all' || (t.condition || 'new') === conditionFilter;
    return matchesSearch && matchesCondition;
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">المخزن</h1>
          <p className="text-slate-500 text-sm">إدارة مخزون العجلات الجديدة والمستخدمة</p>
        </div>
        {isTech && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/receiving')}
              className="bg-white border border-slate-200 text-slate-700 px-4 py-3 rounded-2xl font-bold flex items-center gap-2 hover:bg-slate-50 transition-all text-sm whitespace-nowrap"
            >
              <PackageCheck className="w-5 h-5 text-indigo-600" />
              <span>وصل استلام شحنة</span>
            </button>
            <button 
              onClick={() => {
                setAddFormError(null);
                setIsAddModalOpen(true);
              }}
              className="bg-indigo-600 text-white px-5 py-3 rounded-2xl font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100 whitespace-nowrap"
            >
              <Plus className="w-5 h-5" />
              <span>إضافة إطار للمخزن</span>
            </button>
          </div>
        )}
      </div>

      {actionNotice && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="p-1 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="البحث برقم المسلسل أو الماركة..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-12 pl-4 py-3.5 bg-white border border-slate-200 rounded-[1.5rem] focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all shadow-sm text-sm"
          />
        </div>
        <div className="relative min-w-[170px]">
          <Filter className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
          <select
            value={conditionFilter}
            onChange={(e) => setConditionFilter(e.target.value)}
            className="w-full pr-10 pl-4 py-3.5 bg-white border border-slate-200 rounded-[1.5rem] appearance-none focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all shadow-sm text-sm font-bold text-slate-600"
          >
            <option value="all">كل الحالات</option>
            {TIRE_CONDITION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-slate-500">جاري تحميل المخزون...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-[2rem] p-20 border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400">
           <PackageOpen className="w-16 h-16 mb-4 opacity-50" />
           <p className="font-bold">لا توجد عجلات في المخزن حالياً</p>
           <p className="text-sm">تظهر هنا العجلات التي ليست مركبة على أي شاحنة</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {filtered.map((tire) => {
            const conditionMeta = getTireConditionMeta(tire.condition);
            return (
            <div key={tire.id} className="bg-white border border-slate-200 rounded-[2rem] p-6 shadow-sm group hover:border-indigo-300 hover:shadow-lg hover:shadow-indigo-500/5 transition-all">
              <div className="flex items-start justify-between mb-4">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors duration-300">
                  <Disc className="w-5 h-5" />
                </div>
                <span className={cn(
                  "px-3 py-1 rounded-full text-[10px] font-bold border",
                  conditionMeta.badgeClass
                )}>
                  {conditionMeta.label}
                </span>
              </div>
              
              <h3 className="font-mono font-black text-lg text-slate-900 border-b border-slate-50 pb-2 mb-4 truncate" title={tire.serialNumber}>
                {tire.serialNumber}
              </h3>

              <div className="space-y-2 mb-4">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400 font-bold">الماركة</span>
                  <span className="text-slate-700 font-black">{tire.brand}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400 font-bold">المقاس</span>
                  <span className="text-slate-700 font-black">{tire.size}</span>
                </div>
                {isTech && (
                  <div className="pt-1">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">تغيير الحالة</label>
                    <select
                      value={tire.condition || 'new'}
                      onChange={(e) => handleConditionChange(tire, e.target.value as TireCondition)}
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    >
                      {TIRE_CONDITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {isTech && tire.status === 'stock' && (
                <button 
                  onClick={() => handleInstallClick(tire)}
                  className="w-full py-2.5 bg-slate-50 hover:bg-indigo-50 text-indigo-600 font-bold text-xs rounded-xl border border-slate-100 hover:border-indigo-200 transition-all flex items-center justify-center gap-2 mb-2"
                >
                  <Truck className="w-4 h-4" />
                  <span>تركيب على مركبة</span>
                </button>
              )}

              <div className="flex gap-2">
                <button 
                  onClick={() => navigate(`/tire/${tire.id}`)}
                  className="flex-1 py-2.5 bg-white hover:bg-slate-50 text-slate-500 font-bold text-xs rounded-xl border border-slate-100 transition-all flex items-center justify-center gap-1.5"
                >
                  <History className="w-4 h-4" />
                  <span>السجل</span>
                </button>
                {isTech && tire.status === 'stock' && (
                  <button
                    onClick={() => {
                      setSelectedTireForScrap(tire);
                      setScrapReason('');
                      setScrapImageUrl(null);
                    }}
                    className="px-3 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold text-xs rounded-xl border border-amber-200 transition-all flex items-center justify-center gap-1"
                    title="نقل العجلة إلى سجل الإتلاف"
                  >
                    <Flame className="w-4 h-4" />
                    <span>إتلاف</span>
                  </button>
                )}
              </div>

              {isAdmin && tire.status === 'stock' && (
                <div className="flex gap-2 mt-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEditTireModal(tire)}
                    className="flex-1 py-2 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 font-bold text-xs rounded-xl border border-indigo-100 transition-all flex items-center justify-center gap-1.5"
                    title="تعديل بيانات العجلة (صلاحية المسؤول)"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingTire(tire);
                      setDeleteError(null);
                    }}
                    className="flex-1 py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs rounded-xl border border-rose-100 transition-all flex items-center justify-center gap-1.5"
                    title="حذف العجلة نهائياً من المخزن (صلاحية المسؤول)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      {/* Add Tire Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeAddModal}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl p-8 max-h-[90vh] overflow-y-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                    <Plus className="w-5 h-5" />
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">إضافة إطار جديد</h2>
                </div>
                <button onClick={closeAddModal} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              <form onSubmit={handleAddTire} className="space-y-6">
                {addFormError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{addFormError}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">رقم التسلسل (Serial Number)</label>
                  <div className="flex gap-2">
                    <input 
                      required
                      value={serialNumber}
                      onChange={(e) => setSerialNumber(e.target.value)}
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-mono"
                      placeholder="مثال: DOT 4H8X"
                    />
                    <button
                      type="button"
                      onClick={() => setBarcodeScannerTarget('add')}
                      className="px-3.5 py-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-2xl font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      title="مسح الرقم التسلسلي بالباركود"
                    >
                      <ScanBarcode className="w-4 h-4" />
                      <span>مسح</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">الماركة (Brand)</label>
                  <input 
                    required
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                    placeholder="مثل: Michelin"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">المقاس (Size)</label>
                  <select
                    required
                    value={size}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setSize(nextValue);
                      setAddFormError(null);
                      if (nextValue !== CUSTOM_TIRE_SIZE_VALUE) {
                        setCustomSize('');
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium text-slate-800"
                  >
                    <option value="">اختر مقاس الإطار...</option>
                    {TIRE_SIZE_GROUPS.map((group) => (
                      <optgroup key={group.id} label={group.label}>
                        {group.sizes.map((tireSize) => (
                          <option key={tireSize} value={tireSize}>
                            {tireSize}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {extraExistingSizes.length > 0 && (
                      <optgroup label="مقاسات إضافية مسجلة في المخزن">
                        {extraExistingSizes.map((tireSize) => (
                          <option key={tireSize} value={tireSize}>
                            {tireSize}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <option value={CUSTOM_TIRE_SIZE_VALUE}>أخرى (إضافة قياس يدوياً)</option>
                  </select>
                  {size === CUSTOM_TIRE_SIZE_VALUE && (
                    <input
                      type="text"
                      required
                      autoFocus
                      value={customSize}
                      onChange={(e) => {
                        setCustomSize(e.target.value);
                        setAddFormError(null);
                      }}
                      className="mt-2.5 w-full bg-white border border-slate-300 rounded-2xl px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-mono text-left"
                      dir="ltr"
                      placeholder="315/80 R22.5"
                    />
                  )}
                </div>

                <button 
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold py-4 rounded-2xl transition-all shadow-xl shadow-indigo-600/20 flex items-center justify-center gap-2"
                >
                  {isSubmitting ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <span>إضافة للمخزون</span>}
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Vehicle Selection Modal */}
      <AnimatePresence>
        {isInstallModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsInstallModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-lg bg-white rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
              dir="rtl"
            >
              <div className="p-8 border-b border-slate-50 flex items-center justify-between sticky top-0 bg-white z-10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">اختر المركبة للتركيب</h2>
                    <p className="text-xs text-slate-500 font-medium truncate w-40">تركيب إطار #{selectedTireForInstall?.serialNumber}</p>
                  </div>
                </div>
                <button onClick={() => setIsInstallModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              <div className="p-6 bg-slate-50 border-b border-slate-100">
                <div className="relative">
                  <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                  <input 
                    type="text"
                    placeholder="البحث برقم اللوحة..."
                    value={vehicleSearch}
                    onChange={(e) => setVehicleSearch(e.target.value)}
                    className="w-full pr-10 pl-4 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2 bg-slate-50/50">
                {filteredVehicles.length > 0 ? (
                  filteredVehicles.map(v => (
                    <button
                      key={v.id}
                      onClick={() => handleSelectVehicle(v)}
                      className="w-full group p-4 bg-white border border-slate-100 rounded-2xl flex items-center justify-between hover:border-indigo-300 hover:shadow-md transition-all text-right"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center text-slate-400 group-hover:bg-indigo-50 group-hover:text-indigo-600 transition-colors">
                          <Truck className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="font-black text-slate-900">{v.plateNumber}</p>
                          <p className="text-[10px] text-slate-400 font-bold">{getVehicleTypeMeta(v.type).shortLabel}</p>
                        </div>
                      </div>
                      <ArrowLeft className="w-5 h-5 text-slate-300 group-hover:text-indigo-500 group-hover:-translate-x-2 transition-all rotate-180" />
                    </button>
                  ))
                ) : (
                  <div className="p-8 text-center text-slate-400">
                    <p className="font-bold">لا توجد مركبات تطابق البحث</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Scrap Tire Confirmation Modal */}
      <AnimatePresence>
        {selectedTireForScrap && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedTireForScrap(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl p-8"
              dir="rtl"
            >
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-rose-600 rounded-xl flex items-center justify-center text-white">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">إتلاف إطار</h2>
                    <p className="text-xs text-slate-500 font-mono">#{selectedTireForScrap.serialNumber}</p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedTireForScrap(null)}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              <form onSubmit={handleScrapTire} className="space-y-5">
                <p className="text-sm text-slate-600">
                  سيتم نقل هذا الإطار من المخزن إلى <span className="font-bold text-rose-600">سجل الإتلاف</span> ولن يكون متاحاً للتركيب.
                </p>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">سبب الإتلاف (اختياري)</label>
                  <input
                    type="text"
                    value={scrapReason}
                    onChange={(e) => setScrapReason(e.target.value)}
                    placeholder="مثال: تآكل كامل / تلف جانبي / انفجار"
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-rose-500 focus:outline-none transition-all text-sm"
                  />
                </div>

                <ImageUploadField
                  category="scrap"
                  value={scrapImageUrl}
                  onChange={setScrapImageUrl}
                  label="صور العجلة التالفة (اختياري)"
                  emptyActionText="رفع أو التقاط صور للعجلة التالفة"
                  accent="rose"
                  compact
                  multiple
                />

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTireForScrap(null);
                      setScrapImageUrl(null);
                    }}
                    className="flex-1 py-3.5 rounded-2xl font-bold border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-3.5 rounded-2xl font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition-all shadow-lg shadow-rose-600/20"
                  >
                    {isSubmitting ? 'جاري التنفيذ...' : 'تأكيد الإتلاف'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Admin: Edit Stock Tire Modal */}
      <AnimatePresence>
        {editingTire && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeEditTireModal}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl p-8 max-h-[90vh] overflow-y-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                    <Pencil className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">تعديل بيانات العجلة</h2>
                    <p className="text-xs text-slate-500 font-mono">#{editingTire.serialNumber}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeEditTireModal}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              <form onSubmit={handleUpdateStockTire} className="space-y-5">
                {editFormError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{editFormError}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">رقم التسلسل (Serial Number)</label>
                  <div className="flex gap-2">
                    <input
                      required
                      value={editSerialNumber}
                      onChange={(e) => setEditSerialNumber(e.target.value)}
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setBarcodeScannerTarget('edit')}
                      className="px-3.5 py-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-2xl font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      title="مسح الرقم التسلسلي بالباركود"
                    >
                      <ScanBarcode className="w-4 h-4" />
                      <span>مسح</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">الماركة (Brand)</label>
                  <input
                    required
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">المقاس (Size)</label>
                  <select
                    required
                    value={editSize}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setEditSize(nextValue);
                      setEditFormError(null);
                      if (nextValue !== CUSTOM_TIRE_SIZE_VALUE) {
                        setEditCustomSize('');
                      }
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-medium text-slate-800"
                  >
                    <option value="">اختر مقاس الإطار...</option>
                    {TIRE_SIZE_GROUPS.map((group) => (
                      <optgroup key={group.id} label={group.label}>
                        {group.sizes.map((tireSize) => (
                          <option key={tireSize} value={tireSize}>
                            {tireSize}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {extraExistingSizes.length > 0 && (
                      <optgroup label="مقاسات إضافية مسجلة في المخزن">
                        {extraExistingSizes.map((tireSize) => (
                          <option key={tireSize} value={tireSize}>
                            {tireSize}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <option value={CUSTOM_TIRE_SIZE_VALUE}>أخرى (إضافة قياس يدوياً)</option>
                  </select>
                  {editSize === CUSTOM_TIRE_SIZE_VALUE && (
                    <input
                      type="text"
                      required
                      value={editCustomSize}
                      onChange={(e) => {
                        setEditCustomSize(e.target.value);
                        setEditFormError(null);
                      }}
                      className="mt-2.5 w-full bg-white border border-slate-300 rounded-2xl px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-mono text-left"
                      dir="ltr"
                      placeholder="315/80 R22.5"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 mr-2">حالة العجلة</label>
                  <select
                    value={editCondition}
                    onChange={(e) => setEditCondition(e.target.value as TireCondition)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-all text-sm font-bold text-slate-700"
                  >
                    {TIRE_CONDITION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={closeEditTireModal}
                    className="flex-1 py-3.5 rounded-2xl font-bold border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-3.5 rounded-2xl font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white transition-all shadow-lg shadow-indigo-600/20"
                  >
                    {isSubmitting ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Admin: Delete Stock Tire Confirmation Modal */}
      <AnimatePresence>
        {deletingTire && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isSubmitting && setDeletingTire(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl p-8"
              dir="rtl"
            >
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-rose-600 rounded-xl flex items-center justify-center text-white">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">حذف العجلة نهائياً</h2>
                    <p className="text-xs text-slate-500 font-mono">#{deletingTire.serialNumber}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setDeletingTire(null)}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              <div className="space-y-5">
                {deleteError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{deleteError}</span>
                  </div>
                )}

                <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-100 text-sm text-slate-700 leading-relaxed">
                  هل أنت متأكد من حذف العجلة{' '}
                  <span className="font-mono font-black text-rose-700">#{deletingTire.serialNumber}</span>{' '}
                  ({deletingTire.brand} · {deletingTire.size}) نهائياً من المخزن؟ لا يمكن التراجع عن هذا الإجراء، وسيتم توثيق عملية الحذف في سجل العمليات.
                </div>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setDeletingTire(null)}
                    className="flex-1 py-3.5 rounded-2xl font-bold border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDeleteStockTire}
                    className="flex-1 py-3.5 rounded-2xl font-bold bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition-all shadow-lg shadow-rose-600/20"
                  >
                    {isSubmitting ? 'جاري الحذف...' : 'تأكيد الحذف النهائي'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <BarcodeScannerModal
        isOpen={barcodeScannerTarget !== null}
        onClose={() => setBarcodeScannerTarget(null)}
        title="مسح الرقم التسلسلي للإطار"
        subtitle="امسح باركود الإطار لإدراج رقمه التسلسلي تلقائياً"
        onScan={(code) => {
          if (barcodeScannerTarget === 'edit') {
            setEditSerialNumber(code);
          } else {
            setSerialNumber(code);
          }
          setBarcodeScannerTarget(null);
        }}
      />
    </div>
  );
}
