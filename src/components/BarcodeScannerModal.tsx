import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Keyboard,
  RefreshCw,
  ScanBarcode,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => { accepted: boolean; message?: string } | void;
  continuous?: boolean;
  title?: string;
  subtitle?: string;
  existingSerials?: string[];
}

const SUPPORTED_FORMATS: Html5QrcodeSupportedFormats[] = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

function playBeep(success: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = success ? 1046 : 320;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.11 : 0.18));
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 250);
  } catch {
    // Ignore audio restrictions
  }
}

export default function BarcodeScannerModal({
  isOpen,
  onClose,
  onScan,
  continuous = false,
  title = 'مسح الرقم التسلسلي بالباركود',
  subtitle = 'وجّه الكاميرا نحو باركود العجلة أو استخدم قارئ الباركود اليدوي',
  existingSerials = [],
}: BarcodeScannerModalProps) {
  const rawId = useId();
  const readerElementId = `barcode-reader-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [mode, setMode] = useState<'camera' | 'hardware' | 'image'>('camera');
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [hardwareInput, setHardwareInput] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDecodingImage, setIsDecodingImage] = useState(false);

  const [lastFeedback, setLastFeedback] = useState<{
    type: 'success' | 'warning';
    text: string;
  } | null>(null);
  const [scannedHistory, setScannedHistory] = useState<string[]>([]);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isMountedRef = useRef(true);
  const lastScanTrackerRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const hardwareInputRef = useRef<HTMLInputElement | null>(null);
  const onScanRef = useRef(onScan);
  const onCloseRef = useRef(onClose);
  const existingSetRef = useRef<Set<string>>(new Set());

  onScanRef.current = onScan;
  onCloseRef.current = onClose;

  useEffect(() => {
    existingSetRef.current = new Set(
      existingSerials.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
    );
  }, [existingSerials]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    scannerRef.current = null;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
      } catch {
        // Ignore stop errors if already stopped
      }
      try {
        inst.clear();
      } catch {
        // Ignore clear errors
      }
    }
    if (isMountedRef.current) {
      setCameraState('idle');
    }
  }, []);

  const handleDecodedCode = useCallback(
    (rawText: string, bypassCooldown = false) => {
      const cleaned = String(rawText || '').trim();
      if (!cleaned) return;

      const now = Date.now();
      if (
        !bypassCooldown &&
        lastScanTrackerRef.current.code.toLowerCase() === cleaned.toLowerCase() &&
        now - lastScanTrackerRef.current.time < 1800
      ) {
        return;
      }
      lastScanTrackerRef.current = { code: cleaned, time: now };

      if (continuous && existingSetRef.current.has(cleaned.toLowerCase())) {
        playBeep(false);
        setLastFeedback({
          type: 'warning',
          text: `الرقم التسلسلي "${cleaned}" مضاف مسبقاً في القائمة`,
        });
        return;
      }

      const result = onScanRef.current(cleaned);
      if (result && result.accepted === false) {
        playBeep(false);
        setLastFeedback({
          type: 'warning',
          text: result.message || `تعذّر إضافة "${cleaned}"`,
        });
        return;
      }

      playBeep(true);
      setScannedHistory((prev) => [cleaned, ...prev]);
      setLastFeedback({
        type: 'success',
        text: result?.message || `تمت قراءة وإضافة الرقم التسلسلي: ${cleaned}`,
      });

      if (!continuous) {
        stopCamera().finally(() => {
          onCloseRef.current();
        });
      }
    },
    [continuous, stopCamera]
  );

  const startCamera = useCallback(
    async (preferredCameraId?: string) => {
      await stopCamera();
      if (!isMountedRef.current) return;

      setCameraState('starting');
      setCameraError(null);

      // Give React a frame to mount the reader div
      await new Promise((resolve) => window.setTimeout(resolve, 60));
      if (!isMountedRef.current) return;

      const hostEl = document.getElementById(readerElementId);
      if (!hostEl) {
        setCameraState('error');
        setCameraError('تعذّر تهيئة إطار الكاميرا، يرجى إعادة المحاولة.');
        return;
      }

      try {
        let cameraConfig: string | MediaTrackConstraints = { facingMode: 'environment' };
        let availableCameras: Array<{ id: string; label: string }> = [];

        try {
          const devices = await Html5Qrcode.getCameras();
          availableCameras = devices.map((d, i) => ({
            id: d.id,
            label: d.label || `كاميرا ${i + 1}`,
          }));
          if (isMountedRef.current) {
            setCameras(availableCameras);
          }

          if (preferredCameraId && availableCameras.some((c) => c.id === preferredCameraId)) {
            cameraConfig = preferredCameraId;
          } else if (availableCameras.length > 0) {
            const rearCam = availableCameras.find((c) =>
              /back|rear|environment/i.test(c.label)
            );
            const chosen = rearCam || availableCameras[0];
            cameraConfig = chosen.id;
            if (isMountedRef.current) {
              setSelectedCameraId(chosen.id);
            }
          }
        } catch {
          // Fallback directly to facingMode: environment
        }

        const html5Qr = new Html5Qrcode(readerElementId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = html5Qr;

        await html5Qr.start(
          cameraConfig,
          {
            fps: 10,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const width = Math.max(200, Math.min(Math.floor(viewfinderWidth * 0.82), 360));
              const height = Math.max(120, Math.min(Math.floor(viewfinderHeight * 0.55), 200));
              return { width, height };
            },
            aspectRatio: 1.5,
          },
          (decodedText) => {
            handleDecodedCode(decodedText, false);
          },
          () => {
            // Frame had no barcode — ignore quietly
          }
        );

        if (isMountedRef.current) {
          setCameraState('running');
        }
      } catch (err: any) {
        console.error('Barcode camera start failed:', err);
        if (isMountedRef.current) {
          setCameraState('error');
          const msg = String(err?.message || err || '');
          if (/NotAllowedError|Permission/i.test(msg)) {
            setCameraError(
              'تم رفض إذن الوصول إلى الكاميرا. يمكنك السماح بالكاميرا من إعدادات المتصفح أو استخدام تبويب "قارئ يدوي (USB / Bluetooth)" أو "مسح من صورة".'
            );
          } else if (/NotFoundError|no camera|Requested device not found/i.test(msg)) {
            setCameraError(
              'لم يتم العثور على كاميرا متصلة بهذا الجهاز. يمكنك استخدام قارئ الباركود اليدوي (USB / Bluetooth) أو رفع صورة الباركود.'
            );
          } else {
            setCameraError(
              'تعذّر تشغيل الكاميرا حالياً. يمكنك إعادة المحاولة أو استخدام قارئ الباركود اليدوي أو رفع صورة.'
            );
          }
        }
      }
    },
    [handleDecodedCode, readerElementId, stopCamera]
  );

  // Reset modal state on open/close
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    setLastFeedback(null);
    setScannedHistory([]);
    setHardwareInput('');
    setImageError(null);
    lastScanTrackerRef.current = { code: '', time: 0 };

    if (mode === 'camera') {
      startCamera(selectedCameraId || undefined);
    } else if (mode === 'hardware') {
      stopCamera();
      window.setTimeout(() => {
        hardwareInputRef.current?.focus();
      }, 80);
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode]);

  const handleCameraSwitch = (newCamId: string) => {
    setSelectedCameraId(newCamId);
    if (mode === 'camera' && isOpen) {
      startCamera(newCamId);
    }
  };

  const handleHardwareSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = hardwareInput.trim();
    if (!cleaned) return;
    handleDecodedCode(cleaned, true);
    setHardwareInput('');
    hardwareInputRef.current?.focus();
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImageError(null);
    setIsDecodingImage(true);
    const tempDivId = `${readerElementId}-file`;
    let tempHost = document.getElementById(tempDivId);
    if (!tempHost) {
      tempHost = document.createElement('div');
      tempHost.id = tempDivId;
      tempHost.style.display = 'none';
      document.body.appendChild(tempHost);
    }

    try {
      const fileScanner = new Html5Qrcode(tempDivId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      const decodedText = await fileScanner.scanFile(file, false);
      try {
        fileScanner.clear();
      } catch {}
      handleDecodedCode(decodedText, true);
    } catch {
      playBeep(false);
      setImageError('لم يتم العثور على باركود واضح في الصورة. جرّب صورة أقرب وبإضاءة واضحة.');
    } finally {
      if (tempHost && tempHost.parentNode) {
        tempHost.parentNode.removeChild(tempHost);
      }
      setIsDecodingImage(false);
    }
  };

  const handleClose = () => {
    stopCamera().finally(() => {
      onClose();
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 print:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.16 }}
            className="relative w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            dir="rtl"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <ScanBarcode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">{title}</h3>
                  <p className="text-xs text-slate-500">{subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="إغلاق الماسح"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="px-5 pt-4 bg-white shrink-0">
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setMode('camera')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    mode === 'camera'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>الكاميرا</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('hardware')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    mode === 'hardware'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>قارئ يدوي USB</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('image')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    mode === 'image'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>من صورة</span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Live Feedback Banner */}
              {lastFeedback && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                    lastFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {lastFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span className="break-all">{lastFeedback.text}</span>
                </div>
              )}

              {mode === 'camera' && (
                <div className="space-y-3">
                  {cameras.length > 1 && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                        الكاميرا:
                      </label>
                      <select
                        value={selectedCameraId}
                        onChange={(e) => handleCameraSwitch(e.target.value)}
                        className="flex-1 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      >
                        {cameras.map((cam) => (
                          <option key={cam.id} value={cam.id}>
                            {cam.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-200 min-h-[260px] flex items-center justify-center">
                    <div id={readerElementId} className="w-full" />

                    {cameraState === 'starting' && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white gap-2.5">
                        <span className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span className="text-xs font-medium">جاري تشغيل الكاميرا...</span>
                      </div>
                    )}

                    {cameraState === 'error' && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 p-6 text-center space-y-3">
                        <AlertCircle className="w-8 h-8 text-amber-400" />
                        <p className="text-xs text-slate-200 leading-relaxed max-w-sm">
                          {cameraError}
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => startCamera(selectedCameraId || undefined)}
                            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>إعادة المحاولة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMode('hardware')}
                            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg transition-colors"
                          >
                            استخدام قارئ يدوي
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-500 text-center">
                    يدعم جميع رموز باركود الإطارات: Code 128 · Code 39 · EAN-13 · UPC · ITF · QR Code
                  </p>
                </div>
              )}

              {mode === 'hardware' && (
                <form onSubmit={handleHardwareSubmit} className="space-y-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      وجّه جهاز قارئ الباركود (USB أو Bluetooth) نحو ملصق العجلة واضغط زر المسح —
                      سيتم التقاط الرقم التسلسلي وإضافته تلقائياً فور قراءته.
                    </p>
                    <div className="flex gap-2">
                      <input
                        ref={hardwareInputRef}
                        type="text"
                        autoFocus
                        value={hardwareInput}
                        onChange={(e) => setHardwareInput(e.target.value)}
                        placeholder="جاهز للمسح... امسح الباركود أو اكتبه واضغط Enter"
                        className="flex-1 px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition-colors whitespace-nowrap"
                      >
                        إدراج
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {mode === 'image' && (
                <div className="space-y-3">
                  <label className="block border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50 rounded-xl p-8 text-center cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleImageFileChange}
                      className="hidden"
                      disabled={isDecodingImage}
                    />
                    <ImageIcon className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-800">
                      {isDecodingImage
                        ? 'جاري قراءة الباركود من الصورة...'
                        : 'اضغط لالتقاط أو اختيار صورة الباركود'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      تأكد من وضوح خطوط الباركود والإضاءة الجيدة
                    </p>
                  </label>

                  {imageError && (
                    <div className="px-3.5 py-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold">
                      {imageError}
                    </div>
                  )}
                </div>
              )}

              {/* Continuous Mode Scanned Feed */}
              {continuous && scannedHistory.length > 0 && (
                <div className="border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">العجلات الممسوحة في هذه الجلسة</span>
                    <span className="text-indigo-700 font-bold tabular-nums">
                      {scannedHistory.length} عجلة
                    </span>
                  </div>
                  <div className="max-h-28 overflow-y-auto divide-y divide-slate-100 text-xs font-mono">
                    {scannedHistory.map((code, idx) => (
                      <div
                        key={`${code}-${idx}`}
                        className="py-1.5 flex items-center justify-between text-slate-700"
                      >
                        <span>{code}</span>
                        <span className="text-[11px] font-sans text-emerald-700 font-medium">
                          تمت الإضافة
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500 tabular-nums">
                {continuous
                  ? `تم مسح ${scannedHistory.length} رقم تسلسلي`
                  : 'سيُغلق الماسح تلقائياً بعد القراءة'}
              </span>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition-colors"
              >
                {continuous ? 'إنهاء المسح' : 'إغلاق'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
