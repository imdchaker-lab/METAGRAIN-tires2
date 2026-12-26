import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ImageOff, X, ZoomIn, ZoomOut } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { parseImageUrls } from '../lib/imageUrls';

interface ImageLightboxModalProps {
  imageUrl?: string | null;
  imageUrls?: string[] | null;
  initialIndex?: number;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export default function ImageLightboxModal({
  imageUrl,
  imageUrls,
  initialIndex = 0,
  title,
  subtitle,
  onClose,
}: ImageLightboxModalProps) {
  const images = useMemo(() => {
    if (imageUrls && imageUrls.length > 0) {
      return parseImageUrls(imageUrls);
    }
    return parseImageUrls(imageUrl);
  }, [imageUrl, imageUrls]);

  const isOpen = images.length > 0;
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const safeIdx = Math.min(Math.max(0, initialIndex), images.length - 1);
    setActiveIndex(safeIdx);
    setZoomed(false);
    setHasError(false);
  }, [isOpen, initialIndex, images.length, imageUrl]);

  const currentUrl = isOpen ? images[Math.min(activeIndex, images.length - 1)] : null;

  useEffect(() => {
    setZoomed(false);
    setHasError(false);
  }, [currentUrl]);

  const goPrev = () => {
    if (images.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goNext = () => {
    if (images.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % images.length);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (images.length > 1) {
        if (e.key === 'ArrowLeft') {
          setActiveIndex((prev) => (prev + 1) % images.length);
        } else if (e.key === 'ArrowRight') {
          setActiveIndex((prev) => (prev - 1 + images.length) % images.length);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, images.length, onClose]);

  return (
    <AnimatePresence>
      {isOpen && currentUrl && (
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
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {title || 'معاينة الصورة'}
                    </h3>
                    {images.length > 1 && (
                      <span className="px-2 py-0.5 text-[11px] font-bold bg-slate-100 text-slate-700 rounded-md shrink-0 font-mono">
                        {activeIndex + 1} / {images.length}
                      </span>
                    )}
                  </div>
                  {subtitle && (
                    <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>
                  )}
                </div>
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
                      href={currentUrl}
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
            <div className="relative flex-1 overflow-auto bg-slate-950/95 flex items-center justify-center p-4 min-h-[280px]">
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/15 shadow-lg transition-colors"
                    aria-label="الصورة السابقة"
                    title="الصورة السابقة"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white border border-white/15 shadow-lg transition-colors"
                    aria-label="الصورة التالية"
                    title="الصورة التالية"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                </>
              )}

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
                  src={currentUrl}
                  alt={
                    images.length > 1
                      ? `${title || 'صورة مرفقة'} (${activeIndex + 1} من ${images.length})`
                      : title || 'صورة مرفقة'
                  }
                  referrerPolicy="no-referrer"
                  onError={() => setHasError(true)}
                  onClick={() => setZoomed((z) => !z)}
                  className={
                    zoomed
                      ? 'max-w-none w-auto h-auto cursor-zoom-out rounded-lg shadow-lg'
                      : 'max-h-[64vh] max-w-full object-contain cursor-zoom-in rounded-lg shadow-lg'
                  }
                />
              )}
            </div>

            {/* Thumbnails Bar for Multi-Image Galleries */}
            {images.length > 1 && (
              <div className="px-4 py-3 bg-slate-900 border-t border-slate-800 flex items-center justify-center gap-2 overflow-x-auto">
                {images.map((url, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border-2 transition-all ${
                        isActive
                          ? 'border-rose-500 ring-2 ring-rose-500/40 scale-105'
                          : 'border-slate-700 opacity-70 hover:opacity-100'
                      }`}
                      title={`صورة ${idx + 1}`}
                    >
                      <img
                        src={url}
                        alt={`معاينة ${idx + 1}`}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <span className="absolute bottom-0.5 right-0.5 px-1 text-[10px] font-bold bg-slate-950/75 text-white rounded">
                        {idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
