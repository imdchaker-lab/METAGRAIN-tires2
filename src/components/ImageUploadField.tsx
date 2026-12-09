import React, { useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, Eye, Loader2, Trash2, Upload } from 'lucide-react';
import { UploadImageCategory, uploadWorkshopImage } from '../lib/imageUpload';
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
}: ImageUploadFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file || disabled) return;

    setUploadError(null);
    setIsUploading(true);

    try {
      const uploadedUrl = await uploadWorkshopImage(file, category);
      onChange(uploadedUrl);
    } catch (err: any) {
      setUploadError(err?.message || 'فشل رفع الصورة، يرجى المحاولة مرة أخرى');
    } finally {
      setIsUploading(false);
    }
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

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-600">{label}</label>
        {helperText && <span className="text-[11px] text-slate-400">{helperText}</span>}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        onChange={handleFileSelected}
        className="hidden"
        disabled={disabled || isUploading}
      />

      {value ? (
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
              onClick={() => setIsLightboxOpen(true)}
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
              {isUploading ? 'جاري معالجة ورفع الصورة...' : emptyActionText}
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
        imageUrl={isLightboxOpen ? value : null}
        title={label}
        onClose={() => setIsLightboxOpen(false)}
      />
    </div>
  );
}
