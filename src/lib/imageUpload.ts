export type UploadImageCategory = 'voucher' | 'scrap';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_DIMENSION = 1600;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw before client resize

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة ملف الصورة'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('الملف المحدد ليس صورة صالحة'));
    img.src = src;
  });
}

async function prepareCompressedDataUrl(file: File): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  if (!width || !height) {
    throw new Error('تعذر قراءة أبعاد الصورة');
  }

  // Keep small PNG/WebP/JPEG as-is if already within dimension and size limits
  if (
    width <= MAX_DIMENSION &&
    height <= MAX_DIMENSION &&
    file.size <= 1.5 * 1024 * 1024 &&
    (file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp')
  ) {
    return rawDataUrl;
  }

  const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return rawDataUrl;
  }

  // Fill white background before drawing in case source has transparency
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  return canvas.toDataURL('image/jpeg', 0.85);
}

export async function uploadWorkshopImage(
  file: File,
  category: UploadImageCategory
): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
    throw new Error('صيغة الملف غير مدعومة. يرجى اختيار صورة بصيغة JPG أو PNG أو WebP.');
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('حجم الصورة كبير جداً. يرجى اختيار صورة أصغر من 15 ميجابايت.');
  }

  const imageDataUrl = await prepareCompressedDataUrl(file);
  const token = localStorage.getItem('auth_token') || '';

  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    },
    body: JSON.stringify({
      category,
      imageDataUrl,
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.url) {
    throw new Error(body?.error || 'فشل رفع الصورة، يرجى المحاولة مرة أخرى');
  }

  return String(body.url);
}
