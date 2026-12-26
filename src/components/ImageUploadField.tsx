import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, Eye, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import { UploadImageCategory, uploadWorkshopImage } from '../lib/imageUpload';
import { MAX_SCRAP_IMAGES, parseImageUrls, serializeImageUrls } from '../lib/imageUrls';
import ImageLightboxModal from './ImageLightboxModal';

interface ImageUploadFieldProps {
  category: UploadImageCategory;
  value: string | null;
  onChange: (url: string | null) => void;
  label: string;
  helperText?: string;
  emptyActionText?: string;
  accent?: 'indigo' | 'rose';
  compact?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  maxImages?: number;
}

export default function ImageUploadField({
  category,
  value,
  onChange,
  label,
  helperText,
  emptyActionText = 'اختيار أو التقاط صورة',
  accent = 'indigo',
  compact = false,
  disabled = false,
  multiple = false,
  maxImages = MAX_SCRAP_IMAGES,
}: ImageUploadFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const images = useMemo(() => parseImageUrls(value), [value]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles: File[] = e.target.files ? Array.from<File>(e.target.files) : [];
    // Reset input value so selecting the same file again still triggers onChange
    e.target.value = '';
    if (selectedFiles.length === 0 || disabled) return;

    setUploadError(null);

    if (!multiple) {
      const file = selectedFiles[0];
      setIsUploading(true);
      setUploadProgressText('جاري معالجة ورفع الصورة...');
      try {
        const uploadedUrl = await uploadWorkshopImage(file, category);
        onChange(uploadedUrl);
      } catch (err: any) {
        setUploadError(err?.message || 'فشل رفع الصورة، يرجى المحاولة مرة أخرى');
      } finally {
        setIsUploading(false);
        setUploadProgressText(null);
      }
      return;
    }

    const remainingSlots = Math.max(0, maxImages - images.length);
    if (remainingSlots === 0) {
      setUploadError(`تم الوصول للحد الأقصى (${maxImages} صور). يرجى إزالة صورة أولاً لإضافة صورة جديدة.`);
      return;
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots);
    const limitWarning =
      selectedFiles.length > remainingSlots
        ? `تم رفع ${remainingSlots} صور فقط للوصول إلى الحد الأقصى (${maxImages} صور).`
        : null;

    setIsUploading(true);
    const uploadedUrls: string[] = [];
    const failedMessages: string[] = [];

    try {
      for (let i = 0; i < filesToUpload.length; i++) {
        setUploadProgressText(
          filesToUpload.length > 1
            ? `جاري رفع الصورة ${i + 1} من ${filesToUpload.length}...`
            : 'جاري معالجة ورفع الصورة...'
        );
        try {
          const url = await uploadWorkshopImage(filesToUpload[i], category);
          uploadedUrls.push(url);
        } catch (err: any) {
          failedMessages.push(err?.message || 'فشل رفع إحدى الصور');
        }
      }

      if (uploadedUrls.length > 0) {
        onChange(serializeImageUrls([...images, ...uploadedUrls]));
      }

      if (failedMessages.length > 0) {
        setUploadError(failedMessages[0]);
      } else if (limitWarning) {
        setUploadError(limitWarning);
      }
    } finally {
      setIsUploading(false);
      setUploadProgressText(null);
    }
  };

  const handleRemoveImageAt = (indexToRemove: number) => {
    if (disabled || isUploading) return;
    setUploadError(null);
    const next = images.filter((_, idx) => idx !== indexToRemove);
    onChange(serializeImageUrls(next));
  };

  const triggerFilePicker = () => {
    if (disabled || isUploading) return;
    fileInputRef.current?.click();
  };

  const accentBorderHover =
    accent === 'rose'
      ? 'hover:border-rose-300 hover:bg-rose-50/40'
      : 'hover:border-indigo-300 hover:bg-indigo-50/40';
  const accentIconBg =
    accent === 'rose'
      ? 'bg-rose-50 text-rose-600'
      : 'bg-indigo-50 text-indigo-600';
  const viewButtonClass =
    accent === 'rose'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : 'bg-indigo-600 hover:bg-indigo-700 text-white';

  const canAddMore = multiple && images.length < maxImages;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-600">{label}</label>
        {helperText ? (
          <span className="text-[11px] text-slate-400">{helperText}</span>
        ) : multiple ? (
          <span className="text-[11px] text-slate-400 font-medium">
            {images.length} / {maxImages} صور
          </span>
        ) : null}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        multiple={multiple}
        onChange={handleFileSelected}
        className="hidden"
        disabled={disabled || isUploading}
      />

      {multiple ? (
        images.length > 0 ? (
          <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <p className="text-xs font-bold text-slate-800">
                  {images.length === 1
                    ? 'تم إرفاق صورة واحدة'
                    : images.length === 2
                    ? 'تم إرفاق صورتين'
                    : `تم إرفاق ${images.length} صور`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLightboxIndex(0)}
                  className={`px-2.5 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap ${viewButtonClass}`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{images.length > 1 ? `معاينة (${images.length})` : 'عرض الصورة'}</span>
                </button>
                {canAddMore && (
                  <button
                    type="button"
                    onClick={triggerFilePicker}
                    disabled={disabled || isUploading}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 disabled:opacity-50"
                  >
                    {isUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>إضافة صورة</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {images.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className="group relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-white"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="w-full h-full block focus:outline-none"
                    title={`معاينة الصورة ${idx + 1}`}
                  >
                    <img
                      src={url}
                      alt={`${label} ${idx + 1}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                  <span className="absolute bottom-1 right-1 px-1.5 py-0.5 text-[10px] font-bold bg-slate-900/75 text-white rounded pointer-events-none">
                    {idx + 1}
                  </span>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => handleRemoveImageAt(idx)}
                      disabled={isUploading}
                      className="absolute top-1 left-1 p-1 rounded-md bg-rose-600/90 hover:bg-rose-700 text-white shadow-sm transition-colors disabled:opacity-50"
                      title="إزالة هذه الصورة"
                      aria-label={`إزالة الصورة ${idx + 1}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}

              {canAddMore && !disabled && (
                <button
                  type="button"
                  onClick={triggerFilePicker}
                  disabled={isUploading}
                  className={`aspect-square rounded-lg border border-dashed border-slate-300 bg-white/80 flex flex-col items-center justify-center gap-1 text-slate-500 transition-colors disabled:opacity-50 ${accentBorderHover}`}
                  title="إضافة صورة أخرى"
                >
                  {isUploading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-rose-500" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  <span className="text-[10px] font-bold">
                    {isUploading ? 'جاري الرفع' : 'إضافة'}
                  </span>
                </button>
              )}
            </div>

            {isUploading && uploadProgressText && (
              <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-500" />
                <span>{uploadProgressText}</span>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={triggerFilePicker}
            disabled={disabled || isUploading}
            className={`w-full border border-dashed border-slate-300 rounded-xl bg-slate-50/70 transition-colors flex items-center justify-center gap-3 text-right disabled:opacity-60 ${accentBorderHover} ${
              compact ? 'px-3.5 py-3' : 'px-4 py-4'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${accentIconBg}`}
            >
              {isUploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-800">
                {isUploading ? uploadProgressText || 'جاري معالجة ورفع الصور...' : emptyActionText}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                يمكنك اختيار صورة واحدة أو عدة صور معاً (حتى {maxImages} صور) — JPG أو PNG أو WebP
              </p>
            </div>
          </button>
        )
      ) : value ? (
        <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-800">تم إرفاق الصورة بنجاح</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                اضغط على عرض الصورة للمعاينة عند الحاجة
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap ${viewButtonClass}`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>عرض الصورة</span>
            </button>
            <button
              type="button"
              onClick={triggerFilePicker}
              disabled={disabled || isUploading}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>تغيير</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadError(null);
                onChange(null);
              }}
              disabled={disabled || isUploading}
              className="px-2.5 py-1.5 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>إزالة</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={triggerFilePicker}
          disabled={disabled || isUploading}
          className={`w-full border border-dashed border-slate-300 rounded-xl bg-slate-50/70 transition-colors flex items-center justify-center gap-3 text-right disabled:opacity-60 ${accentBorderHover} ${
            compact ? 'px-3.5 py-3' : 'px-4 py-4'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${accentIconBg}`}
          >
            {isUploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Camera className="w-4 h-4" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-slate-800">
              {isUploading ? uploadProgressText || 'جاري معالجة ورفع الصورة...' : emptyActionText}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              JPG أو PNG أو WebP — يُضغط تلقائياً لتسريع الحفظ
            </p>
          </div>
        </button>
      )}

      {uploadError && (
        <div className="flex items-start gap-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}

      <ImageLightboxModal
        imageUrls={lightboxIndex !== null ? images : null}
        initialIndex={lightboxIndex ?? 0}
        title={label}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
