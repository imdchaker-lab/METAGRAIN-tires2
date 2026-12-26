import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/dbClient';
import { useAuth } from '../contexts/AuthContext';
import { Tire, TireCondition, TireLog, Vehicle } from '../types';
import { getTireConditionMeta } from '../constants/tireConditions';
import { formatTirePosition } from '../constants/vehicleLayouts';
import { Trash2, Search, Disc, Clock, User, Truck, History, AlertOctagon, Camera, Eye, X, RotateCcw, CheckCircle2, Undo2 } from 'lucide-react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import ImageLightboxModal from '../components/ImageLightboxModal';
import ImageUploadField from '../components/ImageUploadField';
import CancelScrapModal, { CancelScrapResult } from '../components/CancelScrapModal';
import RevertActionModal, { RevertLogTarget } from '../components/RevertActionModal';
import { parseImageUrls } from '../lib/imageUrls';

export default function ScrapLog() {
  const navigate = useNavigate();
  const { isAdmin, isTech } = useAuth();
  const [scrappedTires, setScrappedTires] = useState<Tire[]>([]);
  const [scrapLogsByTireId, setScrapLogsByTireId] = useState<Record<string, TireLog>>({});
  const [vehiclesById, setVehiclesById] = useState<Record<string, Vehicle>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [lightboxImage, setLightboxImage] = useState<{
    urls: string[];
    title: string;
    subtitle?: string;
  } | null>(null);
  const [editingPhotoTire, setEditingPhotoTire] = useState<Tire | null>(null);
  const [draftPhotoUrl, setDraftPhotoUrl] = useState<string | null>(null);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [cancelScrapTire, setCancelScrapTire] = useState<Tire | null>(null);
  const [revertTarget, setRevertTarget] = useState<RevertLogTarget | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    message: string;
    vehicleId?: string;
  } | null>(null);

  const fetchScrapData = async () => {
    try {
      const [{ data: tiresData }, { data: logsData }, { data: vehiclesData }] = await Promise.all([
        db.from('tires').select('*').eq('status', 'scrap').order('created_at', { ascending: false }),
        db.from('logs').select('*').eq('action', 'scrap').order('timestamp', { ascending: false }),
        db.from('vehicles').select('*'),
      ]);

      if (tiresData) {
        const mappedTires = tiresData.map((t: any) => ({
          ...t,
          serialNumber: t.serialNumber || t.serial_number,
          condition: (t.condition || 'damaged') as TireCondition,
          currentVehicleId: t.currentVehicleId || t.current_vehicle_id,
          currentPosition: t.currentPosition ?? t.current_position,
          mileageAtInstall: t.mileageAtInstall || t.mileage_at_install,
          scrapReason: t.scrapReason ?? t.scrap_reason ?? null,
          scrappedAt: t.scrappedAt ?? t.scrapped_at ?? null,
          scrapImageUrl: t.scrapImageUrl ?? t.scrap_image_url ?? null,
          createdAt: t.createdAt ?? t.created_at,
        })) as Tire[];

        mappedTires.sort((a, b) => {
          const dateA = new Date(a.scrappedAt || a.createdAt || 0).getTime();
          const dateB = new Date(b.scrappedAt || b.createdAt || 0).getTime();
          return dateB - dateA;
        });

        setScrappedTires(mappedTires);
      }

      if (logsData) {
        const map: Record<string, TireLog> = {};
        logsData.forEach((l: any) => {
          const tireId = l.tireId || l.tire_id;
          if (tireId && !map[tireId]) {
            map[tireId] = {
              ...l,
              vehicleId: l.vehicleId || l.vehicle_id,
              positionIndex: l.positionIndex ?? l.position_index ?? 0,
              tireId,
              tireSerialNumber: l.tireSerialNumber || l.tire_serial_number,
              techId: l.techId || l.tech_id,
              techName: l.techName || l.tech_name,
              driverId: l.driverId || l.driver_id,
              driverName: l.driverName || l.driver_name,
            } as TireLog;
          }
        });
        setScrapLogsByTireId(map);
      }

      if (vehiclesData) {
        const vMap: Record<string, Vehicle> = {};
        vehiclesData.forEach((v: any) => {
          vMap[v.id] = {
            ...v,
            plateNumber: v.plateNumber || v.plate_number,
            layoutType: v.layoutType || v.layout_type,
            driverId: v.driverId || v.driver_id,
            createdAt: v.createdAt || v.created_at,
          } as Vehicle;
        });
        setVehiclesById(vMap);
      }
    } catch (error) {
      console.error('Error fetching scrap log:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchScrapData();

    return db.subscribe(['tires', 'logs'], fetchScrapData);
  }, []);

  const handleSaveScrapPhoto = async () => {
    if (!editingPhotoTire || !isTech || savingPhoto) return;
    setSavingPhoto(true);
    try {
      const { error } = await db
        .from('tires')
        .update({ scrapImageUrl: draftPhotoUrl || null })
        .eq('id', editingPhotoTire.id);

      if (error) throw error;
      setEditingPhotoTire(null);
      setDraftPhotoUrl(null);
      await fetchScrapData();
    } catch (err) {
      console.error('Failed to update scrap photo:', err);
    } finally {
      setSavingPhoto(false);
    }
  };

  const now = new Date();
  const thisMonthCount = scrappedTires.filter((tire) => {
    const scrapLog = scrapLogsByTireId[tire.id];
    const dateVal = tire.scrappedAt || scrapLog?.timestamp || tire.createdAt;
    if (!dateVal) return false;
    const d = new Date(dateVal);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;

  const latestScrapDate = (() => {
    if (scrappedTires.length === 0) return '-';
    const first = scrappedTires[0];
    const raw = first.scrappedAt || scrapLogsByTireId[first.id]?.timestamp || first.createdAt;
    return raw ? format(new Date(raw), 'yyyy/MM/dd') : '-';
  })();

  const filtered = scrappedTires.filter((tire) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const scrapLog = scrapLogsByTireId[tire.id];
    const reason = tire.scrapReason || scrapLog?.notes || '';
    const plate = scrapLog?.vehicleId ? vehiclesById[scrapLog.vehicleId]?.plateNumber || '' : '';
    return (
      tire.serialNumber?.toLowerCase().includes(q) ||
      tire.brand?.toLowerCase().includes(q) ||
      tire.size?.toLowerCase().includes(q) ||
      reason.toLowerCase().includes(q) ||
      plate.toLowerCase().includes(q) ||
      scrapLog?.techName?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8" dir="rtl">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">سجل الإتلاف</h1>
          <p className="text-slate-500 text-sm">متابعة جميع العجلات التي تم إتلافها وخروجها من الخدمة</p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="البحث برقم العجلة، الماركة، أو السبب..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pr-10 pl-4 py-3 bg-white border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all shadow-sm text-sm"
          />
        </div>
      </div>

      {actionNotice && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-bold flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionNotice.message}</span>
          </div>
          <div className="flex items-center gap-2">
            {actionNotice.vehicleId && (
              <button
                type="button"
                onClick={() => navigate(`/vehicle/${actionNotice.vehicleId}`)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
              >
                عرض المركبة
              </button>
            )}
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="p-1 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Trash2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-400">إجمالي العجلات المتلفة</p>
            <p className="text-2xl font-black text-slate-900">{scrappedTires.length}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertOctagon className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-400">إتلافات هذا الشهر</p>
            <p className="text-2xl font-black text-slate-900">{thisMonthCount}</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-400">آخر عملية إتلاف</p>
            <p className="text-lg font-black text-slate-900">{latestScrapDate}</p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">رقم العجلة</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">الحالة</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">الماركة والمقاس</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">المصدر</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">القائم بالإتلاف</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">سبب / ملاحظات الإتلاف</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">صور العجلة التالفة</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">تاريخ الإتلاف</th>
                <th className="px-6 py-4 text-sm font-bold text-slate-700">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-slate-500">
                    جاري تحميل سجل الإتلاف...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-16 text-center text-slate-400">
                    <Trash2 className="w-12 h-12 mx-auto mb-3 opacity-25" />
                    <p className="font-bold">
                      {search ? 'لم يتم العثور على عجلات متلفة تطابق بحثك' : 'لا توجد عجلات متلفة مسجلة حالياً'}
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((tire) => {
                  const scrapLog = scrapLogsByTireId[tire.id];
                  const sourceVehicle = scrapLog?.vehicleId ? vehiclesById[scrapLog.vehicleId] : null;
                  const scrapDate = tire.scrappedAt || scrapLog?.timestamp || tire.createdAt;
                  const reasonText = tire.scrapReason || scrapLog?.notes || 'إتلاف لعدم الصلاحية';
                  const conditionMeta = getTireConditionMeta(tire.condition || 'damaged');
                  const scrapImages = parseImageUrls(tire.scrapImageUrl);

                  return (
                    <tr key={tire.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                            <Disc className="w-4 h-4" />
                          </div>
                          <span className="font-mono font-bold text-slate-900">#{tire.serialNumber}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-3 py-1 rounded-full text-xs font-bold border ${conditionMeta.badgeClass}`}>
                          {conditionMeta.label}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm font-bold text-slate-800">{tire.brand || '-'}</div>
                        <div className="text-xs text-slate-500">{tire.size || '-'}</div>
                      </td>
                      <td className="px-6 py-4">
                        {sourceVehicle ? (
                          <button
                            onClick={() => navigate(`/vehicle/${sourceVehicle.id}`)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100 transition-colors"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{sourceVehicle.plateNumber}</span>
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-slate-500">المخزن</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2 text-sm text-slate-700">
                          <User className="w-4 h-4 text-slate-400" />
                          <span className="font-medium">{scrapLog?.techName || 'غير مسجل'}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm text-slate-600 max-w-xs truncate" title={reasonText}>
                          {reasonText}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        {scrapImages.length > 0 ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  urls: scrapImages,
                                  title: `صور العجلة التالفة #${tire.serialNumber}`,
                                  subtitle: `${tire.brand || '-'} · ${tire.size || '-'} — ${reasonText}`,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition-colors whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>
                                {scrapImages.length > 1
                                  ? `عرض الصور (${scrapImages.length})`
                                  : 'عرض الصورة'}
                              </span>
                            </button>
                            {isTech && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPhotoTire(tire);
                                  setDraftPhotoUrl(tire.scrapImageUrl || null);
                                }}
                                className="text-[11px] font-semibold text-slate-500 hover:text-indigo-600 transition-colors whitespace-nowrap"
                              >
                                إضافة / تعديل
                              </button>
                            )}
                          </div>
                        ) : isTech ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPhotoTire(tire);
                              setDraftPhotoUrl(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 text-slate-500 hover:border-rose-300 hover:text-rose-600 hover:bg-rose-50/50 text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>إرفاق صور</span>
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 text-xs text-slate-500">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {scrapDate ? format(new Date(scrapDate), 'PPP p', { locale: ar }) : '-'}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          {isAdmin && scrapLog && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevertTarget({
                                  logId: scrapLog.id,
                                  action: 'scrap',
                                  tireSerialNumber: tire.serialNumber,
                                  timestamp: scrapLog.timestamp || tire.scrappedAt,
                                  notes: tire.scrapReason || scrapLog.notes,
                                  vehiclePlate: sourceVehicle?.plateNumber || null,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors"
                              title="إلغاء الإتلاف وحذف أثره نهائياً من السجل كأنه لم يحدث"
                            >
                              <Undo2 className="w-3.5 h-3.5" />
                              <span>إلغاء (حذف السجل)</span>
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setCancelScrapTire(tire)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors"
                              title="استرجاع العجلة وتحديد وجهة مخصصة (المخزن أو مركبة أخرى)"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>استرجاع مخصص</span>
                            </button>
                          )}
                          <button
                            onClick={() => navigate(`/tire/${tire.id}`)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-600 text-xs font-bold transition-colors"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>التفاصيل</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attach / Update Damaged Tire Photo Modal */}
      {editingPhotoTire && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
          <div
            onClick={() => !savingPhoto && setEditingPhotoTire(null)}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
          />
          <div className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">صور العجلة التالفة</h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  #{editingPhotoTire.serialNumber} · {editingPhotoTire.brand}
                </p>
              </div>
              <button
                type="button"
                disabled={savingPhoto}
                onClick={() => setEditingPhotoTire(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ImageUploadField
              category="scrap"
              value={draftPhotoUrl}
              onChange={setDraftPhotoUrl}
              label="صور العجلة التالفة"
              emptyActionText="اختيار أو التقاط صور للعجلة التالفة"
              accent="rose"
              multiple
            />

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={savingPhoto}
                onClick={() => setEditingPhotoTire(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingPhoto}
                onClick={handleSaveScrapPhoto}
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-xl transition-colors"
              >
                {savingPhoto ? 'جاري الحفظ...' : 'حفظ الصور'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ImageLightboxModal
        imageUrls={lightboxImage?.urls || null}
        title={lightboxImage?.title}
        subtitle={lightboxImage?.subtitle}
        onClose={() => setLightboxImage(null)}
      />

      <CancelScrapModal
        tire={cancelScrapTire}
        scrapLog={cancelScrapTire ? scrapLogsByTireId[cancelScrapTire.id] || null : null}
        vehicles={Object.values(vehiclesById)}
        onClose={() => setCancelScrapTire(null)}
        onSuccess={(result: CancelScrapResult) => {
          const serial = cancelScrapTire?.serialNumber || '';
          const message =
            result.destination === 'mount'
              ? `تم إلغاء إتلاف العجلة #${serial} وإعادة تركيبها على المركبة ${result.vehiclePlate || ''} (${formatTirePosition(result.positionIndex, { short: true })})`
              : `تم إلغاء إتلاف العجلة #${serial} وإرجاعها إلى المخزن بنجاح`;
          setActionNotice({ message, vehicleId: result.vehicleId });
          fetchScrapData();
        }}
      />

      <RevertActionModal
        target={revertTarget}
        onClose={() => setRevertTarget(null)}
        onReverted={(result) => {
          setActionNotice({
            message: result.summaryAr,
            vehicleId: result.targetVehicleId || undefined,
          });
          fetchScrapData();
        }}
      />
    </div>
  );
}
