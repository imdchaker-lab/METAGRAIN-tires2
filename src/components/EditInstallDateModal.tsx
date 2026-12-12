import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Calendar, X, Save, ShieldCheck, AlertCircle } from 'lucide-react';
import { format } from 'date-fns';
import { toDateTimeLocalValue, updateTireInstallDate } from '../lib/tireInstallDate';

export interface EditInstallDateTarget {
  tireId: string;
  tireSerialNumber: string;
  logId?: string | null;
  currentTimestamp?: string | null;
  positionLabel?: string;
  actionLabel?: string;
}

interface EditInstallDateModalProps {
  target: EditInstallDateTarget | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function EditInstallDateModal({
  target,
  onClose,
  onSaved,
}: EditInstallDateModalProps) {
  const [dateValue, setDateValue] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const initialDate = target.currentTimestamp ? new Date(target.currentTimestamp) : new Date();
    setDateValue(toDateTimeLocalValue(initialDate));
    setReason('');
    setErrorMsg(null);
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || isSubmitting) return;

    const parsed = new Date(dateValue);
    if (!dateValue || Number.isNaN(parsed.getTime())) {
      setErrorMsg('يرجى إدخال تاريخ ووقت تركيب صحيحين');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const { error } = await updateTireInstallDate({
        tireId: target.tireId,
        installDateIso: parsed.toISOString(),
        logId: target.logId,
        reason: reason.trim() || undefined,
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      onSaved();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء حفظ تاريخ التركيب');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formattedCurrent =
    target?.currentTimestamp && !Number.isNaN(new Date(target.currentTimestamp).getTime())
      ? format(new Date(target.currentTimestamp), 'yyyy/MM/dd - HH:mm')
      : 'غير مسجل';

  return (
    <AnimatePresence>
      {target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !isSubmitting && onClose()}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
            dir="rtl"
          >
            <div className="p-6 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">تعديل تاريخ تركيب العجلة</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    الإطار <span className="font-mono font-bold text-indigo-700">#{target.tireSerialNumber}</span>
                    {target.positionLabel ? ` · ${target.positionLabel}` : ''}
                    {target.actionLabel ? ` · ${target.actionLabel}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSubmitting && onClose()}
                className="p-2 hover:bg-slate-200 rounded-full transition-colors"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {errorMsg && (
                <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-xs font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between text-xs">
                <span className="text-slate-500 font-bold">تاريخ التركيب الحالي:</span>
                <span className="font-mono font-bold text-slate-800 tabular-nums">{formattedCurrent}</span>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  تاريخ التركيب الجديد
                </label>
                <div className="relative">
                  <Calendar className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                  <input
                    type="datetime-local"
                    required
                    value={dateValue}
                    onChange={(e) => setDateValue(e.target.value)}
                    className="w-full pr-10 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none text-sm font-medium tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">
                  سبب التعديل (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="مثال: تصحيح خطأ إدخال تاريخ التركيب الفعلي"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none text-sm"
                />
              </div>

              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900">
                <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  سيتم تسجيل هذا الإجراء تلقائياً في السجل مع اسم المسؤول وتاريخ التركيب السابق والجديد.
                </p>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-sm hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-lg shadow-indigo-100 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>حفظ التعديل</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
