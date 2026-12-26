import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db } from '../lib/dbClient';
import { Tire, TireCondition, TireLog, Vehicle } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { TIRE_CONDITION_OPTIONS, getTireConditionMeta } from '../constants/tireConditions';
import { formatTirePosition } from '../constants/vehicleLayouts';
import { History, ArrowRight, Truck, Calendar, User, Disc, ChevronLeft, Search, Eye, Pencil, RotateCcw, Camera, X, Undo2, CheckCircle2 } from 'lucide-react';
import { motion } from 'motion/react';
import { format } from 'date-fns';
import ImageLightboxModal from '../components/ImageLightboxModal';
import ImageUploadField from '../components/ImageUploadField';
import EditInstallDateModal, { EditInstallDateTarget } from '../components/EditInstallDateModal';
import CancelScrapModal from '../components/CancelScrapModal';
import RevertActionModal, { RevertLogTarget } from '../components/RevertActionModal';
import { getLatestRevertibleLogIds, getRevertActionTitle } from '../lib/revertLogAction';
import { parseImageUrls } from '../lib/imageUrls';

export default function TireHistory() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isTech, isAdmin, user, profile } = useAuth();
  const [tire, setTire] = useState<Tire | null>(null);
  const [logs, setLogs] = useState<TireLog[]>([]);
  const [vehicles, setVehicles] = useState<Record<string, Vehicle>>({});
  const [loading, setLoading] = useState(true);
  const [scrapPhotoIndex, setScrapPhotoIndex] = useState<number | null>(null);
  const [isEditingScrapPhotos, setIsEditingScrapPhotos] = useState(false);
  const [draftScrapPhotos, setDraftScrapPhotos] = useState<string | null>(null);
  const [savingScrapPhotos, setSavingScrapPhotos] = useState(false);
  const [editInstallDateTarget, setEditInstallDateTarget] = useState<EditInstallDateTarget | null>(null);
  const [showCancelScrapModal, setShowCancelScrapModal] = useState(false);
  const [revertTarget, setRevertTarget] = useState<RevertLogTarget | null>(null);
  const [revertNotice, setRevertNotice] = useState<string | null>(null);

  const latestRevertibleIds = useMemo(() => getLatestRevertibleLogIds(logs), [logs]);
  const latestRevertibleLog = useMemo(
    () => logs.find((l) => latestRevertibleIds.has(l.id)) || null,
    [logs, latestRevertibleIds]
  );

  const fetchData = useCallback(async () => {
    if (!id) return;
    // Fetch tire details
    const { data: tireData } = await db
      .from('tires')
      .select('*')
      .eq('id', id)
      .single();
    
    if (tireData) {
      setTire({
        ...tireData,
        serialNumber: tireData.serialNumber || tireData.serial_number,
        condition: (tireData.condition || 'new') as TireCondition,
        currentVehicleId: tireData.currentVehicleId || tireData.current_vehicle_id,
        currentPosition: tireData.currentPosition ?? tireData.current_position,
        mileageAtInstall: tireData.mileageAtInstall || tireData.mileage_at_install,
        scrapReason: tireData.scrapReason ?? tireData.scrap_reason ?? null,
        scrappedAt: tireData.scrappedAt ?? tireData.scrapped_at ?? null,
        scrapImageUrl: tireData.scrapImageUrl ?? tireData.scrap_image_url ?? null,
      } as Tire);
    }
    setLoading(false);

    // Fetch tire logs
    const { data: logData } = await db
      .from('logs')
      .select('*')
      .eq('tireId', id)
      .order('timestamp', { ascending: false });
    
    if (logData) {
      const logList = logData.map((l: any) => ({
        ...l,
        vehicleId: l.vehicleId || l.vehicle_id,
        positionIndex: l.positionIndex ?? l.position_index ?? 0,
        tireId: l.tireId || l.tire_id,
        tireSerialNumber: l.tireSerialNumber || l.tire_serial_number,
        techId: l.techId || l.tech_id,
        techName: l.techName || l.tech_name,
        driverId: l.driverId || l.driver_id,
        driverName: l.driverName || l.driver_name
      })) as TireLog[];
      setLogs(logList);

      // Fetch unique vehicles mentioned in logs (skip warehouse/null vehicle IDs)
      const vehicleIds = Array.from(
        new Set(
          logList
            .map(l => l.vehicleId)
            .filter((v): v is string => Boolean(v) && v !== '00000000-0000-0000-0000-000000000000')
        )
      );
      if (vehicleIds.length > 0) {
        const { data: vehicleData } = await db
          .from('vehicles')
          .select('*')
          .in('id', vehicleIds);
        
        if (vehicleData) {
          const vehicleMap: Record<string, Vehicle> = {};
          vehicleData.forEach((v: any) => {
            vehicleMap[v.id] = {
              ...v,
              plateNumber: v.plateNumber || v.plate_number,
              layoutType: v.layoutType || v.layout_type,
              driverId: v.driverId || v.driver_id,
              createdAt: v.created_at
            } as Vehicle;
          });
          setVehicles(vehicleMap);
        }
      }
    }
  }, [id]);

  useEffect(() => {
    fetchData();

    return db.subscribe(['tires', 'logs'], fetchData);
  }, [fetchData]);

  const handleConditionChange = async (newCondition: TireCondition) => {
    if (!tire || !isTech) return;
    try {
      const { error } = await db
        .from('tires')
        .update({ condition: newCondition })
        .eq('id', tire.id);

      if (error) throw error;

      setTire({ ...tire, condition: newCondition });

      if (user) {
        await db.from('logs').insert([
          {
            vehicleId: tire.currentVehicleId || null,
            positionIndex: tire.currentPosition ?? 0,
            tireId: tire.id,
            tireSerialNumber: tire.serialNumber,
            action: 'update',
            techId: user.id,
            techName: profile?.name || user.email?.split('@')[0] || 'مدير',
            timestamp: new Date().toISOString(),
            notes: `تغيير حالة العجلة إلى: ${getTireConditionMeta(newCondition).label}`,
          },
        ]);
      }
    } catch (error) {
      console.error('Error updating tire condition:', error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!tire) {
    return (
      <div className="text-center p-12 bg-white rounded-3xl border border-slate-200">
        <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4 text-slate-400">
          <Search className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-800">لم يتم العثور على الإطار</h2>
        <button onClick={() => navigate(-1)} className="mt-4 text-indigo-600 font-bold flex items-center justify-center gap-2 mx-auto">
          <ArrowRight className="w-4 h-4" />
          <span>العودة للخلف</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8" dir="rtl">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 hover:bg-slate-100 rounded-xl transition-colors">
            <ArrowRight className="w-6 h-6 text-slate-600 shadow-sm" />
          </button>
          <div>
            <div className="flex items-center gap-2 text-slate-500 text-sm mb-1">
              <span>المخزن</span>
              <ChevronLeft className="w-4 h-4" />
              <span>سجل الإطار</span>
            </div>
            <h1 className="text-3xl font-black text-slate-900 leading-none">الإطار: #{tire.serialNumber}</h1>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {isAdmin && latestRevertibleLog && (
            <button
              type="button"
              onClick={() =>
                setRevertTarget({
                  logId: latestRevertibleLog.id,
                  action: latestRevertibleLog.action,
                  tireSerialNumber: tire.serialNumber,
                  timestamp: latestRevertibleLog.timestamp,
                  notes: latestRevertibleLog.notes,
                })
              }
              title="إلغاء آخر عملية وإزالة أثرها من السجل كأنها لم تحدث"
              className="px-4 py-2 rounded-2xl font-bold text-sm bg-rose-600 hover:bg-rose-700 text-white shadow-md shadow-rose-600/20 flex items-center gap-2 transition-colors"
            >
              <Undo2 className="w-4 h-4" />
              <span>{getRevertActionTitle(latestRevertibleLog.action)} (كأنه لم يحدث)</span>
            </button>
          )}
          {isAdmin && tire.status === 'scrap' && (
            <button
              type="button"
              onClick={() => setShowCancelScrapModal(true)}
              className="px-4 py-2 rounded-2xl font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 flex items-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>استرجاع مخصص</span>
            </button>
          )}
          <div className={cn(
            "px-6 py-2 rounded-2xl font-bold text-sm shadow-sm border",
            tire.status === 'mounted' ? "bg-emerald-50 text-emerald-700 border-emerald-100" :
            tire.status === 'stock' ? "bg-blue-50 text-blue-700 border-blue-100" :
            "bg-rose-50 text-rose-700 border-rose-200"
          )}>
            {tire.status === 'mounted' ? 'مركب حالياً' : tire.status === 'stock' ? 'في المخزن' : 'متلف (سكراب)'}
          </div>
        </div>
      </div>

      {revertNotice && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{revertNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setRevertNotice(null)}
            className="p-1 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Basic Stats Card */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 pb-4 border-b border-slate-50">
            <Disc className="w-5 h-5 text-indigo-500" />
            <span>بيانات الإطار الأساسية</span>
          </h2>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-slate-50 p-4 rounded-2xl">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">الماركة</p>
              <p className="font-black text-slate-900">{tire.brand}</p>
            </div>
            <div className="bg-slate-50 p-4 rounded-2xl">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">المقاس</p>
              <p className="font-black text-slate-900">{tire.size}</p>
            </div>
            <div className="bg-slate-50 p-4 rounded-2xl col-span-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">حالة العجلة</p>
              <div className="flex items-center justify-between gap-3">
                <span className={cn(
                  "px-3 py-1 rounded-full text-xs font-bold border",
                  getTireConditionMeta(tire.condition).badgeClass
                )}>
                  {getTireConditionMeta(tire.condition).label}
                </span>
                {isTech && (
                  <select
                    value={tire.condition || 'new'}
                    onChange={(e) => handleConditionChange(e.target.value as TireCondition)}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    {TIRE_CONDITION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <div className="bg-slate-50 p-4 rounded-2xl col-span-2">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">تاريخ الإضافة</p>
              <p className="font-black text-slate-900">
                {(tire.createdAt || tire.created_at) ? format(new Date(tire.createdAt || tire.created_at || ''), 'yyyy/MM/dd') : '-'}
              </p>
            </div>
            {(() => {
              const installLogs = logs
                .filter((l) => l.action === 'install' || l.action === 'rotate')
                .sort((a, b) => {
                  const aCreated = new Date((a as any).createdAt || (a as any).created_at || a.timestamp || 0).getTime();
                  const bCreated = new Date((b as any).createdAt || (b as any).created_at || b.timestamp || 0).getTime();
                  return bCreated - aCreated;
                });
              const latestInstallLog = installLogs[0] || null;
              if (!latestInstallLog && tire.status !== 'mounted') return null;
              const ts = latestInstallLog?.timestamp || tire.createdAt || tire.created_at;
              return (
                <div className="bg-indigo-50/70 border border-indigo-100 p-4 rounded-2xl col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest mb-1">تاريخ آخر تركيب</p>
                      <p className="font-black text-slate-900 tabular-nums">
                        {ts && !Number.isNaN(new Date(ts).getTime())
                          ? format(new Date(ts), 'yyyy/MM/dd - HH:mm')
                          : '-'}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditInstallDateTarget({
                            tireId: tire.id,
                            tireSerialNumber: tire.serialNumber,
                            logId: latestInstallLog?.id || null,
                            currentTimestamp: ts || null,
                            positionLabel:
                              latestInstallLog
                                ? formatTirePosition(latestInstallLog.positionIndex, { short: true })
                                : tire.currentPosition !== null && tire.currentPosition !== undefined
                                ? formatTirePosition(tire.currentPosition, { short: true })
                                : undefined,
                          })
                        }
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>تعديل التاريخ</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
            {(() => {
              const scrapImages = parseImageUrls(tire.scrapImageUrl);
              if (scrapImages.length === 0 && !(tire.status === 'scrap' && isTech)) {
                return null;
              }
              return (
                <div className="bg-rose-50/60 border border-rose-100 p-4 rounded-2xl col-span-2 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-rose-800">
                        {scrapImages.length > 1
                          ? `صور العجلة التالفة (${scrapImages.length})`
                          : 'صور العجلة التالفة'}
                      </p>
                      {tire.scrapReason && (
                        <p className="text-xs text-rose-700 mt-0.5">السبب: {tire.scrapReason}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {scrapImages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setScrapPhotoIndex(0)}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>
                            {scrapImages.length > 1
                              ? `عرض الصور (${scrapImages.length})`
                              : 'عرض الصورة'}
                          </span>
                        </button>
                      )}
                      {isTech && tire.status === 'scrap' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftScrapPhotos(tire.scrapImageUrl || null);
                            setIsEditingScrapPhotos(true);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{scrapImages.length > 0 ? 'إضافة / تعديل' : 'إرفاق صور'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {scrapImages.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {scrapImages.map((url, idx) => (
                        <button
                          key={`${url}-${idx}`}
                          type="button"
                          onClick={() => setScrapPhotoIndex(idx)}
                          className="group relative aspect-square rounded-xl overflow-hidden border border-rose-200 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                          title={`معاينة الصورة ${idx + 1}`}
                        >
                          <img
                            src={url}
                            alt={`صورة العجلة التالفة ${idx + 1}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            referrerPolicy="no-referrer"
                          />
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-bold bg-slate-900/75 text-white rounded">
                            {idx + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Timeline Content */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-50 bg-slate-50/50">
              <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                <History className="w-5 h-5 text-indigo-600" />
                <span>التسلسل الزمني لتحركات الإطار</span>
              </h2>
            </div>

            <div className="p-8">
              {logs.length > 0 ? (
                <div className="relative space-y-8 before:absolute before:right-6 before:top-4 before:bottom-4 before:w-0.5 before:bg-slate-100">
                  {logs.map((log, idx) => (
                    <motion.div 
                      key={log.id} 
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.05 }}
                      className="relative pr-14"
                    >
                      {/* Timeline Dot */}
                      <div className={cn(
                        "absolute right-3.5 top-0 w-6 h-6 rounded-full border-4 border-white shadow-sm ring-2 ring-slate-100 flex items-center justify-center",
                        log.action === 'install' || log.action === 'add' ? "bg-emerald-500" : 
                        log.action === 'remove' || log.action === 'delete' || log.action === 'scrap' ? "bg-red-500" :
                        log.action === 'rotate' ? "bg-amber-500" : "bg-blue-500"
                      )} />

                      <div className="bg-white border border-slate-100 rounded-2xl p-6 hover:shadow-md transition-shadow">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-slate-50 rounded-lg">
                              <Calendar className="w-4 h-4 text-indigo-600" />
                            </div>
                            <div>
                              <p className="text-sm font-black text-slate-900">
                                {log.timestamp ? format(new Date(log.timestamp), 'yyyy/MM/dd - HH:mm') : '-'}
                              </p>
                            </div>
                          </div>
                          
                          <div className="flex items-center gap-2 flex-wrap">
                            {isAdmin && latestRevertibleIds.has(log.id) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevertTarget({
                                    logId: log.id,
                                    action: log.action,
                                    tireSerialNumber: tire.serialNumber,
                                    timestamp: log.timestamp,
                                    notes: log.notes,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors"
                                title="إلغاء هذه العملية وحذفها من السجل كأنها لم تحدث"
                              >
                                <Undo2 className="w-3 h-3" />
                                <span>إلغاء العملية</span>
                              </button>
                            )}
                            {isAdmin && (log.action === 'install' || log.action === 'rotate') && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditInstallDateTarget({
                                    tireId: tire.id,
                                    tireSerialNumber: tire.serialNumber,
                                    logId: log.id,
                                    currentTimestamp: log.timestamp,
                                    positionLabel: formatTirePosition(log.positionIndex, { short: true }),
                                    actionLabel: log.action === 'rotate' ? 'تدوير / استبدال' : 'تركيب',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>تعديل تاريخ التركيب</span>
                              </button>
                            )}
                            <div className={cn(
                              "px-3 py-1 rounded-lg text-xs font-bold w-fit",
                              log.action === 'install' || log.action === 'add' ? "bg-emerald-100 text-emerald-700" : 
                              log.action === 'remove' || log.action === 'delete' || log.action === 'scrap' ? "bg-red-100 text-red-700" :
                              log.action === 'rotate' ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"
                            )}>
                              {log.action === 'install' ? 'تركيب' :
                               log.action === 'remove' ? 'فك' :
                               log.action === 'scrap' ? 'إتلاف' :
                               log.action === 'rotate' ? 'تدوير' :
                               log.action === 'add' ? 'إضافة' :
                               log.action === 'delete' ? 'حذف' : 'تحديث'}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div className="flex items-start gap-4 p-4 bg-slate-50 rounded-xl">
                            <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-indigo-600 shrink-0">
                              <Truck className="w-5 h-5" />
                            </div>
                            <div>
                              {!log.vehicleId || log.vehicleId === '00000000-0000-0000-0000-000000000000' ? (
                                <>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">الموقع</p>
                                  <p className="font-bold text-slate-900">المخزن</p>
                                  <p className="text-xs text-slate-500 font-medium">عملية مخزن</p>
                                </>
                              ) : (
                                <>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">المركبة والموضع</p>
                                  <p className="font-bold text-slate-900">{vehicles[log.vehicleId]?.plateNumber || 'مركبة غير متوفرة'}</p>
                                  <p className="text-xs text-slate-500 font-medium">{formatTirePosition(log.positionIndex)}</p>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-start gap-4 p-4 bg-slate-50 rounded-xl">
                            <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-slate-400 shrink-0">
                              <User className="w-5 h-5" />
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">القائم بالإجراء</p>
                              <p className="font-bold text-slate-900">{log.techName}</p>
                              <p className="text-xs text-slate-500 font-medium italic">{log.notes || 'لا توجد ملاحظات'}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              ) : (
                <div className="p-12 text-center text-slate-400">
                  <History className="mx-auto w-12 h-12 mb-4 opacity-20" />
                  <p className="font-bold">لا يوجد سجل حركات لهذا الإطار</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <ImageLightboxModal
        imageUrls={scrapPhotoIndex !== null ? parseImageUrls(tire.scrapImageUrl) : null}
        initialIndex={scrapPhotoIndex ?? 0}
        title={`صور العجلة التالفة #${tire.serialNumber}`}
        subtitle={`${tire.brand} · ${tire.size}${tire.scrapReason ? ` — ${tire.scrapReason}` : ''}`}
        onClose={() => setScrapPhotoIndex(null)}
      />
      {isEditingScrapPhotos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
          <div
            onClick={() => !savingScrapPhotos && setIsEditingScrapPhotos(false)}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
          />
          <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">صور العجلة التالفة</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  #{tire.serialNumber} · {tire.brand}
                </p>
              </div>
              <button
                type="button"
                disabled={savingScrapPhotos}
                onClick={() => setIsEditingScrapPhotos(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ImageUploadField
              category="scrap"
              value={draftScrapPhotos}
              onChange={setDraftScrapPhotos}
              label="صور العجلة التالفة"
              emptyActionText="اختيار أو التقاط صور للعجلة التالفة"
              accent="rose"
              multiple
            />

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={savingScrapPhotos}
                onClick={() => setIsEditingScrapPhotos(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingScrapPhotos}
                onClick={async () => {
                  if (!isTech || savingScrapPhotos) return;
                  setSavingScrapPhotos(true);
                  try {
                    const { error } = await db
                      .from('tires')
                      .update({ scrapImageUrl: draftScrapPhotos || null })
                      .eq('id', tire.id);
                    if (error) throw error;
                    setIsEditingScrapPhotos(false);
                    await fetchData();
                  } catch (err) {
                    console.error('Failed to update scrap photos:', err);
                  } finally {
                    setSavingScrapPhotos(false);
                  }
                }}
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors"
              >
                {savingScrapPhotos ? 'جاري الحفظ...' : 'حفظ الصور'}
              </button>
            </div>
          </div>
        </div>
      )}
      <EditInstallDateModal
        target={editInstallDateTarget}
        onClose={() => setEditInstallDateTarget(null)}
        onSaved={fetchData}
      />
      <CancelScrapModal
        tire={showCancelScrapModal && tire.status === 'scrap' ? tire : null}
        scrapLog={logs.find((l) => l.action === 'scrap') || null}
        onClose={() => setShowCancelScrapModal(false)}
        onSuccess={() => {
          setShowCancelScrapModal(false);
          fetchData();
        }}
      />
      <RevertActionModal
        target={revertTarget}
        onClose={() => setRevertTarget(null)}
        onReverted={(result) => {
          setRevertNotice(result.summaryAr);
          fetchData();
        }}
      />
    </div>
  );
}

function cn(...classes: any[]) {
  return classes.filter(Boolean).join(' ');
}
