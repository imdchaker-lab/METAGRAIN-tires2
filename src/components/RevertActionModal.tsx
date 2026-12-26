import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import {
  AlertTriangle,
  Loader2,
  Package,
  ShieldCheck,
  Trash2,
  Truck,
  Undo2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  RevertLogPreview,
  RevertLogResult,
  executeRevertLogAction,
  fetchRevertLogPreview,
  getLogActionArabicName,
  getRevertActionTitle,
} from '../lib/revertLogAction';

export interface RevertLogTarget {
  logId: string;
  action: string;
  tireSerialNumber?: string | null;
  timestamp?: string | null;
  notes?: string | null;
  vehiclePlate?: string | null;
}

interface RevertActionModalProps {
  target: RevertLogTarget | null;
  onClose: () => void;
  onReverted: (result: RevertLogResult) => void;
}

export default function RevertActionModal({
  target,
  onClose,
  onReverted,
}: RevertActionModalProps) {
  const [preview, setPreview] = useState<RevertLogPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setPreview(null);
      setErrorMsg(null);
      return;
    }

    let active = true;
    setLoadingPreview(true);
    setPreview(null);
    setErrorMsg(null);

    fetchRevertLogPreview(target.logId).then((res) => {
      if (!active) return;
      if (res.error || !res.data) {
        setErrorMsg(res.error || 'لا يمكن إلغاء هذه العملية حالياً');
      } else {
        setPreview(res.data);
      }
      setLoadingPreview(false);
    });

    return () => {
      active = false;
    };
  }, [target]);

  const handleConfirm = async (fallbackToStockIfOccupied = false) => {
    if (!target || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);

    const res = await executeRevertLogAction(target.logId, { fallbackToStockIfOccupied });
    setSubmitting(false);

    if (res.error || !res.data) {
      setErrorMsg(res.error || 'تعذر إلغاء العملية');
      return;
    }

    onReverted(res.data);
    onClose();
  };

  const formattedDate = (() => {
    if (!target?.timestamp) return null;
    const d = new Date(target.timestamp);
    if (Number.isNaN(d.getTime())) return null;
    return format(d, 'yyyy/MM/dd - HH:mm', { locale: ar });
  })();

  return (
    <AnimatePresence>
      {target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !submitting && onClose()}
            className="absolute inset-0 bg-slate-900/55 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative z-10 w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-5 bg-rose-50/70 border-b border-rose-100 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shadow-md shadow-rose-600/20 shrink-0">
                  <Undo2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-black text-slate-900">
                      {getRevertActionTitle(target.action)} (كأنها لم تحدث)
                    </h2>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[11px] font-bold">
                      <ShieldCheck className="w-3 h-3" />
                      <span>صلاحية المسؤول</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    إلغاء العملية بالكامل وإزالة أثرها من السجل والتقارير
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-white rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              {/* Target Log Details */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-semibold">العملية المراد إلغاؤها</span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-200/80 text-slate-900 font-bold">
                    {getLogActionArabicName(target.action)}
                  </span>
                </div>
                {(preview?.tireSerialNumber || target.tireSerialNumber) && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-semibold">الرقم التسلسلي للعجلة</span>
                    <span className="font-mono font-black text-indigo-700">
                      #{preview?.tireSerialNumber || target.tireSerialNumber}
                    </span>
                  </div>
                )}
                {formattedDate && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-semibold">تاريخ العملية</span>
                    <span className="font-bold text-slate-800 tabular-nums">{formattedDate}</span>
                  </div>
                )}
                {target.notes && (
                  <div className="pt-1.5 border-t border-slate-200/80 text-slate-600 leading-relaxed">
                    <span className="font-bold text-slate-700">الملاحظات: </span>
                    {target.notes}
                  </div>
                )}
              </div>

              {loadingPreview ? (
                <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs font-bold text-slate-500">
                  <Loader2 className="w-6 h-6 text-indigo-600 animate-spin" />
                  <span>جاري التحقق من حالة العجلة وإمكانية الإلغاء...</span>
                </div>
              ) : errorMsg ? (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              ) : preview ? (
                <>
                  {/* Slot Occupied Warning */}
                  {preview.slotOccupied ? (
                    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2 leading-relaxed">
                      <div className="flex items-start gap-2 font-bold">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          الموضع الأصلي ({preview.targetPositionLabel}) على المركبة{' '}
                          <span className="font-mono">{preview.targetVehiclePlate}</span> مشغول حالياً
                          بالعجلة <span className="font-mono">#{preview.occupantSerial}</span>.
                        </span>
                      </div>
                      <p className="text-amber-900">
                        {preview.canFallbackToStock
                          ? 'يمكنك إلغاء تركيب العجلة الشاغلة أولاً لإعادة هذه العجلة إلى نفس موضعها، أو إرجاعها الآن إلى المخزن مع حذف سجل العملية نهائياً.'
                          : 'يرجى إلغاء تركيب العجلة الشاغلة في ذلك الموضع أولاً قبل إلغاء هذه العملية.'}
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5 text-xs">
                      <p className="font-black text-emerald-950">النتيجة بعد تأكيد الإلغاء:</p>
                      <div className="flex items-start gap-2 text-emerald-900 font-semibold">
                        {preview.targetStatus === 'mounted' ? (
                          <Truck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        ) : (
                          <Package className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        )}
                        <span>
                          {preview.targetStatus === 'mounted'
                            ? `ستعود العجلة #${preview.tireSerialNumber} مركّبة على المركبة ${preview.targetVehiclePlate} (${preview.targetPositionLabel}).`
                            : `ستعود العجلة #${preview.tireSerialNumber} إلى المخزن بحالتها السابقة.`}
                        </span>
                      </div>
                      <div className="flex items-start gap-2 text-rose-800 font-semibold">
                        <Trash2 className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>
                          سيتم حذف سجل هذه العملية نهائياً من سجل التغييرات وتاريخ العجلة والتقارير
                          كأنها لم تحدث.
                        </span>
                      </div>
                    </div>
                  )}
                </>
              ) : null}

              {/* Footer */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 flex-wrap">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  تراجع
                </button>

                {preview && !loadingPreview && !preview.slotOccupied && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleConfirm(false)}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 shadow-sm"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Undo2 className="w-4 h-4" />
                    )}
                    <span>{submitting ? 'جاري الإلغاء...' : 'تأكيد الإلغاء وحذف السجل'}</span>
                  </button>
                )}

                {preview && !loadingPreview && preview.slotOccupied && preview.canFallbackToStock && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleConfirm(true)}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 shadow-sm"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Package className="w-4 h-4" />
                    )}
                    <span>
                      {submitting
                        ? 'جاري الإلغاء...'
                        : 'إلغاء العملية وحذف السجل (إرجاع للمخزن)'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
