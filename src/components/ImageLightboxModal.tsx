import React, { useEffect, useState } from 'react';
import { Download, ImageOff, X, ZoomIn, ZoomOut } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface ImageLightboxModalProps {
  imageUrl: string | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export default function ImageLightboxModal({
  imageUrl,
  title,
  subtitle,
  onClose,
}: ImageLightboxModalProps) {
  const [zoomed, setZoomed] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setZoomed(false);
    setHasError(false);
  }, [imageUrl]);

  useEffect(() => {
    if (!imageUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [imageUrl, onClose]);

  return (
    <AnimatePresence>
      {imageUrl && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 print:hidden"
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label={title || 'معاينة الصورة'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="relative z-10 w-full max-w-4xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {title || 'معاينة الصورة'}
                </h3>
                {subtitle && (
                  <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!hasError && (
                  <>
                    <button
                      type="button"
                      onClick={() => setZoomed((z) => !z)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors flex items-center gap-1.5"
                      title={zoomed ? 'تصغير' : 'تكبير'}
                    >
                      {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                      <span className="hidden sm:inline">{zoomed ? 'ملاءمة' : 'تكبير'}</span>
                    </button>
                    <a
                      href={imageUrl}
                      download
                      className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4" />
                      <span className="hidden sm:inline">تنزيل</span>
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                  aria-label="إغلاق المعاينة"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Image Container */}
            <div className="flex-1 overflow-auto bg-slate-950/95 flex items-center justify-center p-4 min-h-[280px]">
              {hasError ? (
                <div className="text-center text-slate-300 py-12 px-6">
                  <ImageOff className="w-10 h-10 mx-auto mb-3 text-slate-400" />
                  <p className="text-sm font-semibold">تعذر تحميل الصورة</p>
                  <p className="text-xs text-slate-400 mt-1">
                    قد تكون الصورة غير متوفرة أو تم حذفها من الخادم.
                  </p>
                </div>
              ) : (
                <img
                  src={imageUrl}
                  alt={title || 'صورة مرفقة'}
                  referrerPolicy="no-referrer"
                  onError={() => setHasError(true)}
                  onClick={() => setZoomed((z) => !z)}
                  className={
                    zoomed
                      ? 'max-w-none w-auto h-auto cursor-zoom-out rounded-lg shadow-lg'
                      : 'max-h-[72vh] max-w-full object-contain cursor-zoom-in rounded-lg shadow-lg'
                  }
                />
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
