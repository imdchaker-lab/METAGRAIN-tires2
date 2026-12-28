import React, { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';

interface BackupCounts {
  users: number;
  drivers: number;
  vehicles: number;
  tires: number;
  receivingVouchers: number;
  receivingVoucherItems: number;
  logs: number;
  uploads: number;
}

interface SnapshotMetadata {
  filename: string;
  createdAt: string;
  sizeBytes: number;
  exportedBy: string;
  isPreRestore: boolean;
  hasUsers: boolean;
  counts: BackupCounts;
}

interface BackupSummaryData {
  store: {
    name: string | null;
    location: string | null;
    dbName: string;
  };
  counts: BackupCounts;
  snapshots: SnapshotMetadata[];
}

interface ParsedFileBackup {
  fileName: string;
  fileSize: number;
  exportedAt: string;
  exportedBy: string;
  storeName: string | null;
  hasUsers: boolean;
  counts: BackupCounts;
  rawPayload: any;
}

type RestoreTarget =
  | { kind: 'file'; fileBackup: ParsedFileBackup }
  | { kind: 'snapshot'; snapshot: SnapshotMetadata };

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BackupRestoreSection() {
  const { applyRestoredSession } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [summary, setSummary] = useState<BackupSummaryData | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [includeImages, setIncludeImages] = useState(true);

  const [isExporting, setIsExporting] = useState(false);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [deletingFilename, setDeletingFilename] = useState<string | null>(null);
  const [confirmDeleteFilename, setConfirmDeleteFilename] = useState<string | null>(null);

  const [parsedFile, setParsedFile] = useState<ParsedFileBackup | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const authHeaders = () => {
    const token = localStorage.getItem('auth_token') || '';
    return {
      Authorization: token ? `Bearer ${token}` : '',
    };
  };

  const fetchSummary = useCallback(async () => {
    try {
      setLoadingSummary(true);
      const res = await fetch('/api/admin/backup/summary', {
        headers: authHeaders(),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || 'تعذر تحميل بيانات النسخ الاحتياطي');
      }
      setSummary(body.data as BackupSummaryData);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'حدث خطأ أثناء تحميل حالة النسخ الاحتياطي',
      });
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const handleDownloadBackup = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setFeedback(null);

    try {
      const res = await fetch(
        `/api/admin/backup/export?includeImages=${includeImages ? '1' : '0'}`,
        {
          headers: authHeaders(),
        }
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || 'فشل تنزيل النسخة الاحتياطية');
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const filenameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename =
        filenameMatch?.[1] ||
        `tire-workshop-backup-${format(new Date(), 'yyyyMMdd-HHmm')}.json`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setFeedback({
        type: 'success',
        text: `تم تنزيل ملف النسخة الاحتياطية بنجاح (${filename})`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'فشل إنشاء ملف النسخة الاحتياطية',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleCreateServerSnapshot = async () => {
    if (isSavingSnapshot) return;
    setIsSavingSnapshot(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/admin/backup/snapshot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ includeImages }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || 'فشل حفظ النسخة الاحتياطية على الخادم');
      }

      setSummary((prev) =>
        prev
          ? { ...prev, snapshots: body.data.snapshots || prev.snapshots }
          : prev
      );
      setFeedback({
        type: 'success',
        text: 'تم حفظ نسخة احتياطية جديدة على الخادم بنجاح',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'فشل حفظ النسخة على الخادم',
      });
    } finally {
      setIsSavingSnapshot(false);
    }
  };

  const handleDownloadSnapshot = async (snapshot: SnapshotMetadata) => {
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/backup/snapshots/${encodeURIComponent(snapshot.filename)}`,
        {
          headers: authHeaders(),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || 'فشل تنزيل النسخة المحفوظة');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = snapshot.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر تنزيل النسخة المحفوظة',
      });
    }
  };

  const handleDeleteSnapshot = async (filename: string) => {
    if (deletingFilename) return;
    setDeletingFilename(filename);
    setFeedback(null);

    try {
      const res = await fetch(
        `/api/admin/backup/snapshots/${encodeURIComponent(filename)}`,
        {
          method: 'DELETE',
          headers: authHeaders(),
        }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || 'فشل حذف النسخة المحفوظة');
      }
      setConfirmDeleteFilename(null);
      setSummary((prev) =>
        prev ? { ...prev, snapshots: body.data.snapshots || [] } : prev
      );
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر حذف النسخة الاحتياطية',
      });
    } finally {
      setDeletingFilename(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);
    setParsedFile(null);

    if (file.size > 48 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        text: 'حجم ملف النسخة الاحتياطية كبير جداً (الحد الأقصى 48 ميجابايت)',
      });
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      if (parsed?.format !== 'tire-workshop-backup' || parsed?.version !== 1 || !parsed?.data) {
        throw new Error('الملف المختار ليس ملف نسخة احتياطية صالحاً صادراً من هذا النظام');
      }

      const hasUsers = Array.isArray(parsed.data.users);
      const counts: BackupCounts = {
        users: hasUsers ? parsed.data.users.length : 0,
        drivers: Array.isArray(parsed.data.drivers) ? parsed.data.drivers.length : 0,
        vehicles: Array.isArray(parsed.data.vehicles) ? parsed.data.vehicles.length : 0,
        tires: Array.isArray(parsed.data.tires) ? parsed.data.tires.length : 0,
        receivingVouchers: Array.isArray(parsed.data.receivingVouchers)
          ? parsed.data.receivingVouchers.length
          : 0,
        receivingVoucherItems: Array.isArray(parsed.data.receivingVoucherItems)
          ? parsed.data.receivingVoucherItems.length
          : 0,
        logs: Array.isArray(parsed.data.logs) ? parsed.data.logs.length : 0,
        uploads: Array.isArray(parsed.uploads) ? parsed.uploads.length : 0,
      };

      setParsedFile({
        fileName: file.name,
        fileSize: file.size,
        exportedAt: parsed.exportedAt || new Date().toISOString(),
        exportedBy: parsed.exportedBy || 'غير محدد',
        storeName: parsed.store?.name || null,
        hasUsers,
        counts,
        rawPayload: parsed,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'تعذر قراءة ملف النسخة الاحتياطية — تأكد من أنه ملف JSON صالح',
      });
    }
  };

  const openRestoreConfirm = (target: RestoreTarget) => {
    setConfirmChecked(false);
    setRestoreTarget(target);
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget || !confirmChecked || isRestoring) return;
    setIsRestoring(true);
    setFeedback(null);

    try {
      const requestBody =
        restoreTarget.kind === 'file'
          ? { backup: restoreTarget.fileBackup.rawPayload }
          : { snapshotFilename: restoreTarget.snapshot.filename };

      const res = await fetch('/api/admin/backup/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify(requestBody),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || 'فشل استرداد النسخة الاحتياطية');
      }

      if (body.data?.session) {
        applyRestoredSession(body.data.session, body.data.profile || null);
      }

      if (body.data?.summary) {
        setSummary(body.data.summary);
      } else {
        await fetchSummary();
      }

      const restored = body.data?.restoredCounts as BackupCounts | undefined;
      const usersRestored = Boolean(body.data?.usersRestored);
      const preservedCurrentAdmin = Boolean(body.data?.preservedCurrentAdmin);
      setRestoreTarget(null);
      setParsedFile(null);
      setConfirmChecked(false);

      if (restored) {
        const usersPart = usersRestored
          ? `${restored.users} موظف، `
          : '';
        const usersNote = usersRestored
          ? preservedCurrentAdmin
            ? ' (تم الاحتفاظ بحساب المدير الحالي إلى جانب الموظفين المستوردين).'
            : ' (تم تحديث الموظفين وصلاحياتهم وحماية جلسة المدير الحالي).'
          : ' (نسخة قديمة بدون قسم الموظفين — بقيت الحسابات الحالية كما هي).';
        setFeedback({
          type: 'success',
          text: `تم استرداد البيانات بنجاح (${usersPart}${restored.vehicles} مركبة، ${restored.tires} عجلة، ${restored.receivingVouchers} وصل استلام، ${restored.logs} سجل عمليات) مع حفظ نسخة أمان تلقائية للبيانات السابقة${usersNote}`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: 'تم استرداد النسخة الاحتياطية بنجاح مع حفظ نسخة أمان تلقائية للبيانات السابقة.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'فشل استرداد النسخة الاحتياطية، تم الحفاظ على البيانات الحالية دون تغيير',
      });
      setRestoreTarget(null);
    } finally {
      setIsRestoring(false);
    }
  };

  const targetCounts =
    restoreTarget?.kind === 'file'
      ? restoreTarget.fileBackup.counts
      : restoreTarget?.snapshot.counts;

  const targetHasUsers =
    restoreTarget?.kind === 'file'
      ? restoreTarget.fileBackup.hasUsers
      : Boolean(restoreTarget?.snapshot.hasUsers);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden" dir="rtl">
      {/* Section Header */}
      <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">النسخ الاحتياطي والاسترداد</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              تصدير نسخة كاملة من بيانات الورشة واستعادتها بأمان في أي وقت (متاح للمدير فقط)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchSummary}
          disabled={loadingSummary}
          className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RotateCcw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
          <span>تحديث الإحصائيات</span>
        </button>
      </div>

      <div className="p-6 space-y-6">
        {/* Feedback Banner */}
        <AnimatePresence>
          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className={`px-4 py-3 rounded-xl border flex items-start justify-between gap-3 text-sm ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span className="font-medium leading-relaxed">{feedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="p-1 opacity-70 hover:opacity-100 rounded-md"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Live Data Overview Strip */}
        <div>
          <p className="text-xs font-semibold text-slate-500 mb-2.5">
            البيانات الحالية المشمولة في النسخة الاحتياطية
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: 'الموظفون والحسابات', value: summary?.counts.users },
              { label: 'المركبات', value: summary?.counts.vehicles },
              { label: 'السائقون', value: summary?.counts.drivers },
              { label: 'العجلات', value: summary?.counts.tires },
              { label: 'وصولات الاستلام', value: summary?.counts.receivingVouchers },
              { label: 'سجل العمليات', value: summary?.counts.logs },
              { label: 'الصور المرفقة', value: summary?.counts.uploads },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-3"
              >
                <p className="text-[11px] font-medium text-slate-500">{stat.label}</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums mt-1">
                  {loadingSummary ? '—' : stat.value ?? 0}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Two-column Action Panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Backup Panel */}
          <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/50 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">إنشاء نسخة احتياطية</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                احفظ نسخة كاملة من الموظفين وحساباتهم وصلاحياتهم، والمركبات، والسائقين، والمخزن
                والعجلات، ووصولات الاستلام، وسجل الصيانة في ملف واحد على جهازك أو مباشرة على
                الخادم.
              </p>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeImages}
                  onChange={(e) => setIncludeImages(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs font-medium text-slate-700">
                  تضمين الصور المرفقة (صور وصولات الاستلام والعجلات التالفة)
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200/80">
              <button
                type="button"
                onClick={handleDownloadBackup}
                disabled={isExporting}
                className="flex-1 min-w-[170px] px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري تجهيز الملف...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>تنزيل نسخة احتياطية</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCreateServerSnapshot}
                disabled={isSavingSnapshot}
                className="px-4 py-2.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isSavingSnapshot ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري الحفظ...</span>
                  </>
                ) : (
                  <>
                    <HardDrive className="w-4 h-4 text-slate-500" />
                    <span>حفظ نسخة على الخادم</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Restore from File Panel */}
          <div className="border border-slate-200 rounded-xl p-5 bg-slate-50/50 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <Upload className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">استرداد من ملف نسخة احتياطية</h3>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                اختر ملف نسخة احتياطية بصيغة <span className="font-mono font-semibold">.json</span>{' '}
                لمراجعة محتوياته قبل الاسترداد. يتم حفظ نسخة أمان تلقائية لبياناتك الحالية قبل
                الاستبدال، ويتم استيراد الموظفين وحساباتهم وصلاحياتهم تلقائياً عند توفرهم في النسخة
                مع حماية جلسة المدير الحالي.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelected}
                className="hidden"
              />

              {parsedFile ? (
                <div className="bg-white border border-indigo-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileJson className="w-4 h-4 text-indigo-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate font-mono">
                          {parsedFile.fileName}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {format(new Date(parsedFile.exportedAt), 'yyyy/MM/dd - HH:mm')} ·{' '}
                          {formatBytes(parsedFile.fileSize)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setParsedFile(null)}
                      className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                      aria-label="إلغاء الملف"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5 tabular-nums">
                    <div>
                      <span className="text-slate-500">الموظفون: </span>
                      <strong className={parsedFile.hasUsers ? 'text-indigo-700' : 'text-amber-700'}>
                        {parsedFile.hasUsers ? parsedFile.counts.users : 'غير مضمّن'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">المركبات: </span>
                      <strong className="text-slate-900">{parsedFile.counts.vehicles}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">العجلات: </span>
                      <strong className="text-slate-900">{parsedFile.counts.tires}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">الوصولات: </span>
                      <strong className="text-slate-900">
                        {parsedFile.counts.receivingVouchers}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">السائقون: </span>
                      <strong className="text-slate-900">{parsedFile.counts.drivers}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">السجلات: </span>
                      <strong className="text-slate-900">{parsedFile.counts.logs}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">الصور: </span>
                      <strong className="text-slate-900">{parsedFile.counts.uploads}</strong>
                    </div>
                  </div>

                  {!parsedFile.hasUsers && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      نسخة قديمة لا تحتوي على بيانات الموظفين — عند الاسترداد ستبقى حسابات الموظفين
                      الحالية كما هي دون حذف أو تعديل.
                    </p>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-white rounded-xl py-4 px-4 transition-colors flex items-center justify-center gap-2.5 text-xs font-semibold text-slate-700"
                >
                  <FileJson className="w-4 h-4 text-slate-500" />
                  <span>اختيار ملف نسخة احتياطية (.json)</span>
                </button>
              )}
            </div>

            {parsedFile && (
              <div className="flex items-center gap-2.5 pt-2 border-t border-slate-200/80">
                <button
                  type="button"
                  onClick={() => openRestoreConfirm({ kind: 'file', fileBackup: parsedFile })}
                  className="flex-1 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>استرداد هذه النسخة الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                >
                  تغيير الملف
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Saved Server Snapshots List */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              <h3 className="text-sm font-bold text-slate-900">النسخ المحفوظة على الخادم</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                ({summary?.snapshots.length || 0} / 10)
              </span>
            </div>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>يتم حفظ نسخة أمان تلقائياً قبل كل عملية استرداد</span>
            </span>
          </div>

          {!summary || summary.snapshots.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-xl py-8 px-4 text-center text-xs text-slate-500">
              لا توجد نسخ محفوظة على الخادم بعد. اضغط «حفظ نسخة على الخادم» للاحتفاظ بنقطة استعادة
              سريعة هنا.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3.5 whitespace-nowrap">التاريخ والوقت</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">النوع</th>
                      <th className="py-2.5 px-3.5">المحتويات</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">الحجم</th>
                      <th className="py-2.5 px-3.5 text-left whitespace-nowrap">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.snapshots.map((snap) => (
                      <tr key={snap.filename} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3.5 whitespace-nowrap tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {format(new Date(snap.createdAt), 'yyyy/MM/dd · HH:mm')}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            بواسطة: {snap.exportedBy}
                          </div>
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              snap.isPreRestore ? 'text-amber-700' : 'text-indigo-700'
                            }`}
                          >
                            {snap.isPreRestore ? 'نسخة أمان قبل الاسترداد' : 'نسخة يدوية'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-slate-600 tabular-nums">
                          {snap.hasUsers ? (
                            <span className="font-semibold text-indigo-700">
                              {snap.counts.users ?? 0} موظف
                            </span>
                          ) : (
                            <span className="text-amber-700">بدون موظفين (نسخة قديمة)</span>
                          )}{' '}
                          · {snap.counts.vehicles} مركبة · {snap.counts.tires} عجلة ·{' '}
                          {snap.counts.receivingVouchers} وصل · {snap.counts.logs} سجل
                          {snap.counts.uploads > 0 ? ` · ${snap.counts.uploads} صورة` : ''}
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap font-mono text-slate-600 tabular-nums">
                          {formatBytes(snap.sizeBytes)}
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap text-left">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openRestoreConfirm({ kind: 'snapshot', snapshot: snap })}
                              className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg font-semibold transition-colors inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>استرداد</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadSnapshot(snap)}
                              title="تنزيل النسخة"
                              className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteFilename === snap.filename ? (
                              <button
                                type="button"
                                disabled={deletingFilename === snap.filename}
                                onClick={() => handleDeleteSnapshot(snap.filename)}
                                className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold transition-colors"
                              >
                                {deletingFilename === snap.filename ? '...' : 'تأكيد الحذف'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteFilename(snap.filename)}
                                title="حذف النسخة"
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Restore Confirmation Modal */}
      <AnimatePresence>
        {restoreTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isRestoring && setRestoreTarget(null)}
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      تأكيد استرداد النسخة الاحتياطية
                    </h3>
                    <p className="text-xs text-slate-500">
                      {restoreTarget.kind === 'file'
                        ? restoreTarget.fileBackup.fileName
                        : format(new Date(restoreTarget.snapshot.createdAt), 'PPP - HH:mm', {
                            locale: ar,
                          })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => setRestoreTarget(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-sm">
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-1.5 leading-relaxed">
                  <p className="font-bold">تنبيه مهم قبل الاسترداد:</p>
                  {targetHasUsers ? (
                    <>
                      <p>
                        سيتم استبدال جميع بيانات الموظفين وحساباتهم وصلاحياتهم، والمركبات،
                        والسائقين، والعجلات، ووصولات الاستلام، وسجل العمليات الحالية بمحتويات
                        النسخة المختارة.
                      </p>
                      <p className="text-amber-800">
                        • سيقوم النظام تلقائياً بحفظ نسخة أمان كاملة (تشمل الموظفين الحاليين) على
                        الخادم قبل البدء.
                        <br />• سيتم استيراد حسابات الموظفين وصلاحياتهم تلقائياً مع حماية حساب
                        وجلسة المدير الحالي لمنع فقدان الدخول.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        سيتم استبدال جميع بيانات المركبات والسائقين والعجلات ووصولات الاستلام وسجل
                        العمليات الحالية بمحتويات النسخة المختارة.
                      </p>
                      <p className="text-amber-800">
                        • هذه نسخة قديمة لا تحتوي على بيانات الموظفين، لذا ستبقى حسابات الموظفين
                        وصلاحيات تسجيل الدخول الحالية كما هي دون حذف أو تعديل.
                        <br />• سيقوم النظام تلقائياً بحفظ نسخة أمان من بياناتك الحالية على الخادم
                        قبل البدء.
                      </p>
                    </>
                  )}
                </div>

                {targetCounts && (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500">الموظفون: </span>
                      <strong className={targetHasUsers ? 'text-indigo-700' : 'text-amber-700'}>
                        {targetHasUsers ? targetCounts.users ?? 0 : 'غير مضمّن'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">المركبات: </span>
                      <strong className="text-slate-900">{targetCounts.vehicles}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">السائقون: </span>
                      <strong className="text-slate-900">{targetCounts.drivers}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">العجلات: </span>
                      <strong className="text-slate-900">{targetCounts.tires}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">الوصولات: </span>
                      <strong className="text-slate-900">{targetCounts.receivingVouchers}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">السجلات: </span>
                      <strong className="text-slate-900">{targetCounts.logs}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">الصور: </span>
                      <strong className="text-slate-900">{targetCounts.uploads}</strong>
                    </div>
                  </div>
                )}

                <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={confirmChecked}
                    onChange={(e) => setConfirmChecked(e.target.checked)}
                    disabled={isRestoring}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span className="text-xs font-semibold text-slate-700 leading-relaxed">
                    أؤكد رغبتي في استبدال البيانات الحالية بمحتوى هذه النسخة الاحتياطية
                  </span>
                </label>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => setRestoreTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={!confirmChecked || isRestoring}
                  onClick={handleConfirmRestore}
                  className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-xl transition-colors inline-flex items-center gap-2"
                >
                  {isRestoring ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري الاسترداد...</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>تأكيد الاسترداد</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
