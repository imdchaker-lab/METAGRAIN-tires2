import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardPlus,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  ListPlus,
  Lock,
  PackageCheck,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { db } from '../lib/dbClient';
import { useAuth } from '../contexts/AuthContext';
import { ReceivingVoucher, ReceivingVoucherItem, TireCondition } from '../types';
import { TIRE_CONDITION_OPTIONS, getTireConditionMeta } from '../constants/tireConditions';
import {
  downloadCsvReport,
  downloadFormattedHtmlReport,
  PrintableReportPayload,
} from '../lib/reportExports';
import BarcodeScannerModal from '../components/BarcodeScannerModal';
import ImageUploadField from '../components/ImageUploadField';
import ImageLightboxModal from '../components/ImageLightboxModal';

interface DraftTireRow {
  localId: string;
  id?: string; // Existing receiving_voucher_items.id when editing
  tireId?: string; // Existing tires.id when editing
  currentStatus?: 'mounted' | 'stock' | 'scrap' | null;
  serialNumber: string;
  brand: string;
  size: string;
  condition: TireCondition;
}

const COMMON_TIRE_BRANDS = [
  'Michelin',
  'Bridgestone',
  'Goodyear',
  'Continental',
  'Hankook',
  'Dunlop',
  'Pirelli',
  'Yokohama',
  'Triangle',
  'Aeolus',
  'Double Coin',
  'Linglong',
];

const COMMON_TIRE_SIZES = [
  '315/80 R22.5',
  '385/65 R22.5',
  '295/80 R22.5',
  '315/70 R22.5',
  '12.00 R24',
  '12.00 R20',
  '11R22.5',
  '295/75 R22.5',
  '235/75 R17.5',
  '215/75 R17.5',
];

function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function generateSuggestedVoucherNumber(existingVouchers: ReceivingVoucher[]): string {
  const now = new Date();
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const prefix = `RCV-${datePart}-`;
  let maxSeq = 0;
  for (const v of existingVouchers) {
    if (v.voucherNumber?.startsWith(prefix)) {
      const tail = Number.parseInt(v.voucherNumber.slice(prefix.length), 10);
      if (Number.isFinite(tail) && tail > maxSeq) {
        maxSeq = tail;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

function getLiveTireStatusText(status?: string | null): { label: string; className: string } {
  if (status === 'stock') {
    return { label: 'متوفر في المخزن', className: 'text-emerald-700 font-semibold' };
  }
  if (status === 'mounted') {
    return { label: 'مركب على مركبة', className: 'text-indigo-700 font-semibold' };
  }
  if (status === 'scrap') {
    return { label: 'متلف', className: 'text-rose-700 font-semibold' };
  }
  return { label: 'مسجل', className: 'text-slate-600' };
}

function summarizeVoucherItems(items: ReceivingVoucherItem[]): string {
  if (!items || items.length === 0) return 'لا توجد عجلات';
  const grouped = new Map<string, number>();
  for (const item of items) {
    const key = `${item.brand || '-'} ${item.size || ''}`.trim();
    grouped.set(key, (grouped.get(key) || 0) + 1);
  }
  const parts = Array.from(grouped.entries()).map(([label, count]) => `${label} (×${count})`);
  if (parts.length <= 2) return parts.join(' · ');
  return `${parts.slice(0, 2).join(' · ')} +${parts.length - 2} أصناف أخرى`;
}

export default function Receiving() {
  const { isTech, profile, storeName } = useAuth();
  const navigate = useNavigate();

  const [vouchers, setVouchers] = useState<ReceivingVoucher[]>([]);
  const [knownBrands, setKnownBrands] = useState<string[]>(COMMON_TIRE_BRANDS);
  const [knownSizes, setKnownSizes] = useState<string[]>(COMMON_TIRE_SIZES);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Feedback banner after creating or updating a voucher
  const [recentSuccess, setRecentSuccess] = useState<{
    voucher: ReceivingVoucher;
    count: number;
    mode: 'create' | 'edit';
  } | null>(null);

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<ReceivingVoucher | null>(null);
  const [selectedVoucher, setSelectedVoucher] = useState<ReceivingVoucher | null>(null);

  // Barcode scanner modal state: either continuous batch scan or targeting a specific row
  const [scannerTarget, setScannerTarget] = useState<
    { type: 'batch' } | { type: 'row'; localId: string } | null
  >(null);

  // Create / Edit voucher form fields
  const [voucherNumber, setVoucherNumber] = useState('');
  const [receivedDate, setReceivedDate] = useState(() => toDateTimeLocalValue(new Date()));
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [deliveredBy, setDeliveredBy] = useState('');
  const [receiptImageUrl, setReceiptImageUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<DraftTireRow[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  // Quick batch builder inside modal
  const [batchMode, setBatchMode] = useState<'barcode' | 'quantity' | 'serials'>('barcode');
  const [batchBrand, setBatchBrand] = useState('');
  const [batchSize, setBatchSize] = useState('315/80 R22.5');
  const [batchCondition, setBatchCondition] = useState<TireCondition>('new');
  const [batchQty, setBatchQty] = useState<number>(4);
  const [batchPrefix, setBatchPrefix] = useState('');
  const [batchStartNum, setBatchStartNum] = useState<number>(1);
  const [batchSerialsText, setBatchSerialsText] = useState('');
  const [rapidScanValue, setRapidScanValue] = useState('');
  const [batchHintError, setBatchHintError] = useState<string | null>(null);
  const [batchHintSuccess, setBatchHintSuccess] = useState<string | null>(null);
  const rapidScanInputRef = useRef<HTMLInputElement | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoadError(null);
      const token = localStorage.getItem('auth_token') || '';
      const [voucherRes, tiresRes] = await Promise.all([
        fetch('/api/receiving-vouchers', {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        }),
        db.from('tires').select('brand, size'),
      ]);

      const voucherBody = await voucherRes.json().catch(() => ({}));
      if (!voucherRes.ok) {
        throw new Error(voucherBody?.error || 'فشل تحميل سجل الاستلام');
      }

      const loadedVouchers = (voucherBody?.data || []) as ReceivingVoucher[];
      setVouchers(loadedVouchers);

      // Update selected voucher if open so live tire statuses stay fresh
      setSelectedVoucher((prev) =>
        prev ? loadedVouchers.find((v) => v.id === prev.id) || prev : null
      );

      if (Array.isArray(tiresRes?.data)) {
        const brandSet = new Set<string>(COMMON_TIRE_BRANDS);
        const sizeSet = new Set<string>(COMMON_TIRE_SIZES);
        for (const t of tiresRes.data) {
          if (t.brand && String(t.brand).trim()) brandSet.add(String(t.brand).trim());
          if (t.size && String(t.size).trim()) sizeSet.add(String(t.size).trim());
        }
        setKnownBrands(Array.from(brandSet));
        setKnownSizes(Array.from(sizeSet));
      }
    } catch (err: any) {
      console.error('Error loading receiving log:', err);
      setLoadError(err?.message || 'حدث خطأ أثناء تحميل سجل الاستلام');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();

    return db.subscribe(['receiving_vouchers', 'tires'], fetchData);
  }, [fetchData]);

  const supplierOptions = useMemo(() => {
    const set = new Set<string>();
    for (const v of vouchers) {
      if (v.supplierName?.trim()) set.add(v.supplierName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [vouchers]);

  const filteredVouchers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fromTime = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTime = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    return vouchers.filter((v) => {
      if (supplierFilter !== 'all' && v.supplierName !== supplierFilter) {
        return false;
      }

      const vTime = new Date(v.receivedDate).getTime();
      if (fromTime !== null && vTime < fromTime) return false;
      if (toTime !== null && vTime > toTime) return false;

      if (!q) return true;
      const matchesHeader =
        v.voucherNumber?.toLowerCase().includes(q) ||
        v.supplierName?.toLowerCase().includes(q) ||
        v.invoiceNumber?.toLowerCase().includes(q) ||
        v.deliveredBy?.toLowerCase().includes(q) ||
        v.receivedByName?.toLowerCase().includes(q) ||
        v.notes?.toLowerCase().includes(q);

      if (matchesHeader) return true;

      return (v.items || []).some(
        (item) =>
          item.serialNumber?.toLowerCase().includes(q) ||
          item.brand?.toLowerCase().includes(q) ||
          item.size?.toLowerCase().includes(q)
      );
    });
  }, [vouchers, search, supplierFilter, dateFrom, dateTo]);

  const metrics = useMemo(() => {
    let totalReceivedTires = 0;
    let stillInStock = 0;
    let mountedCount = 0;
    const suppliers = new Set<string>();

    for (const v of filteredVouchers) {
      totalReceivedTires += v.totalTires || v.items?.length || 0;
      if (v.supplierName?.trim()) suppliers.add(v.supplierName.trim());
      for (const item of v.items || []) {
        if (item.currentStatus === 'stock') stillInStock += 1;
        else if (item.currentStatus === 'mounted') mountedCount += 1;
      }
    }

    return {
      voucherCount: filteredVouchers.length,
      totalReceivedTires,
      stillInStock,
      mountedCount,
      supplierCount: suppliers.size,
    };
  }, [filteredVouchers]);

  const hasActiveFilters = Boolean(
    search.trim() || supplierFilter !== 'all' || dateFrom || dateTo
  );

  const resetFilters = () => {
    setSearch('');
    setSupplierFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const resetBuilderState = (defaultBrand = '', defaultSize = '315/80 R22.5') => {
    setBatchBrand(defaultBrand);
    setBatchSize(defaultSize);
    setBatchCondition('new');
    setBatchQty(4);
    setBatchPrefix('');
    setBatchStartNum(1);
    setBatchSerialsText('');
    setRapidScanValue('');
    setBatchHintError(null);
    setBatchHintSuccess(null);
  };

  const openCreateModal = () => {
    setEditingVoucher(null);
    setVoucherNumber(generateSuggestedVoucherNumber(vouchers));
    setReceivedDate(toDateTimeLocalValue(new Date()));
    setSupplierName('');
    setSupplierPhone('');
    setInvoiceNumber('');
    setDeliveredBy('');
    setReceiptImageUrl(null);
    setNotes('');
    setDraftItems([]);
    setFormError(null);
    resetBuilderState('', '315/80 R22.5');
    setIsFormOpen(true);
  };

  const openEditModal = (voucher: ReceivingVoucher) => {
    setSelectedVoucher(null);
    setEditingVoucher(voucher);
    setVoucherNumber(voucher.voucherNumber || '');
    setReceivedDate(
      voucher.receivedDate ? toDateTimeLocalValue(new Date(voucher.receivedDate)) : toDateTimeLocalValue(new Date())
    );
    setSupplierName(voucher.supplierName || '');
    setSupplierPhone(voucher.supplierPhone || '');
    setInvoiceNumber(voucher.invoiceNumber || '');
    setDeliveredBy(voucher.deliveredBy || '');
    setReceiptImageUrl(voucher.receiptImageUrl || null);
    setNotes(voucher.notes || '');
    const items = voucher.items || [];
    setDraftItems(
      items.map((item) => ({
        localId: item.id,
        id: item.id,
        tireId: item.tireId,
        currentStatus: item.currentStatus ?? 'stock',
        serialNumber: item.serialNumber || '',
        brand: item.brand || '',
        size: item.size || '',
        condition: (item.condition || 'new') as TireCondition,
      }))
    );
    setFormError(null);
    const lastItem = items[items.length - 1];
    resetBuilderState(lastItem?.brand || '', lastItem?.size || '315/80 R22.5');
    setIsFormOpen(true);
  };

  const duplicateDraftSerials = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of draftItems) {
      const key = row.serialNumber.trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [key, count] of counts.entries()) {
      if (count > 1) dups.add(key);
    }
    return dups;
  }, [draftItems]);

  const appendScannedSerialToDraft = useCallback(
    (rawSerial: string): { accepted: boolean; message?: string } => {
      const cleaned = rawSerial.trim();
      if (!cleaned) {
        return { accepted: false, message: 'الرقم التسلسلي فارغ' };
      }

      const cleanBrand = batchBrand.trim();
      const cleanSize = batchSize.trim();
      if (!cleanBrand || !cleanSize) {
        return {
          accepted: false,
          message: 'يرجى تحديد الماركة والمقاس أولاً قبل مسح الباركود',
        };
      }

      const alreadyInDraft = draftItems.some(
        (d) => d.serialNumber.trim().toLowerCase() === cleaned.toLowerCase()
      );
      if (alreadyInDraft) {
        return {
          accepted: false,
          message: `الرقم التسلسلي "${cleaned}" موجود بالفعل في القائمة`,
        };
      }

      setDraftItems((prev) => [
        ...prev,
        {
          localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          serialNumber: cleaned,
          brand: cleanBrand,
          size: cleanSize,
          condition: batchCondition,
        },
      ]);

      return {
        accepted: true,
        message: `تمت إضافة العجلة #${cleaned} (${cleanBrand} ${cleanSize})`,
      };
    },
    [batchBrand, batchCondition, batchSize, draftItems]
  );

  const handleRapidHardwareScan = () => {
    setBatchHintError(null);
    setBatchHintSuccess(null);
    const cleaned = rapidScanValue.trim();
    if (!cleaned) return;

    const result = appendScannedSerialToDraft(cleaned);
    if (!result.accepted) {
      setBatchHintError(result.message || 'تعذّر إضافة الرقم التسلسلي');
    } else {
      setBatchHintSuccess(result.message || `تمت إضافة ${cleaned}`);
      setRapidScanValue('');
    }
    rapidScanInputRef.current?.focus();
  };

  const handleOpenBatchCameraScanner = () => {
    setBatchHintError(null);
    setBatchHintSuccess(null);
    if (!batchBrand.trim()) {
      setBatchHintError('يرجى إدخال الماركة قبل تشغيل ماسح الباركود.');
      return;
    }
    if (!batchSize.trim()) {
      setBatchHintError('يرجى إدخال المقاس قبل تشغيل ماسح الباركود.');
      return;
    }
    setScannerTarget({ type: 'batch' });
  };

  const handleAddBatchItems = () => {
    setBatchHintError(null);
    setBatchHintSuccess(null);
    const cleanBrand = batchBrand.trim();
    const cleanSize = batchSize.trim();

    if (!cleanBrand) {
      setBatchHintError('يرجى إدخال الماركة قبل إضافة العجلات للقائمة.');
      return;
    }
    if (!cleanSize) {
      setBatchHintError('يرجى إدخال المقاس قبل إضافة العجلات للقائمة.');
      return;
    }

    if (batchMode === 'quantity') {
      const qty = Math.floor(Number(batchQty));
      if (!Number.isFinite(qty) || qty < 1 || qty > 200) {
        setBatchHintError('يرجى إدخال كمية صالحة بين 1 و 200 عجلة.');
        return;
      }

      const defaultPrefix =
        batchPrefix.trim() ||
        `${cleanBrand.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'TIRE'}-${format(
          new Date(),
          'yyMM'
        )}-`;
      const start = Math.max(1, Math.floor(Number(batchStartNum) || 1));

      const existingSet = new Set(
        draftItems.map((d) => d.serialNumber.trim().toLowerCase())
      );
      const newRows: DraftTireRow[] = [];
      let cursor = start;

      while (newRows.length < qty) {
        const candidate = `${defaultPrefix}${String(cursor).padStart(3, '0')}`;
        cursor += 1;
        if (existingSet.has(candidate.toLowerCase())) continue;
        existingSet.add(candidate.toLowerCase());
        newRows.push({
          localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          serialNumber: candidate,
          brand: cleanBrand,
          size: cleanSize,
          condition: batchCondition,
        });
      }

      setDraftItems((prev) => [...prev, ...newRows]);
      setBatchStartNum(cursor);
    } else if (batchMode === 'serials') {
      const parsedSerials = batchSerialsText
        .split(/[\n,;،]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      if (parsedSerials.length === 0) {
        setBatchHintError('يرجى إدخال رقم تسلسلي واحد على الأقل (رقم في كل سطر).');
        return;
      }

      const newRows: DraftTireRow[] = parsedSerials.map((sn) => ({
        localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        serialNumber: sn,
        brand: cleanBrand,
        size: cleanSize,
        condition: batchCondition,
      }));

      setDraftItems((prev) => [...prev, ...newRows]);
      setBatchSerialsText('');
    }
  };

  const handleAddSingleEmptyRow = () => {
    setDraftItems((prev) => [
      ...prev,
      {
        localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        serialNumber: '',
        brand: batchBrand.trim() || prev[prev.length - 1]?.brand || '',
        size: batchSize.trim() || prev[prev.length - 1]?.size || '315/80 R22.5',
        condition: batchCondition,
      },
    ]);
  };

  const updateDraftRow = (localId: string, field: keyof DraftTireRow, value: string) => {
    setDraftItems((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, [field]: value } : row))
    );
  };

  const removeDraftRow = (localId: string) => {
    setDraftItems((prev) =>
      prev.filter((row) => {
        if (row.localId !== localId) return true;
        // Prevent removing an existing item whose tire is mounted or scrapped
        if (row.id && row.currentStatus && row.currentStatus !== 'stock') {
          return true;
        }
        return false;
      })
    );
  };

  const handleClearRemovableDraftRows = () => {
    setDraftItems((prev) =>
      prev.filter((row) => Boolean(row.id && row.currentStatus && row.currentStatus !== 'stock'))
    );
  };

  const handleSubmitVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTech || isSubmitting) return;
    setFormError(null);

    if (!supplierName.trim()) {
      setFormError('يرجى إدخال اسم المورد أو الجهة المجهزة.');
      return;
    }

    if (draftItems.length === 0) {
      setFormError('يرجى إضافة عجلة واحدة على الأقل إلى قائمة الشحنة قبل الحفظ.');
      return;
    }

    for (let i = 0; i < draftItems.length; i++) {
      const row = draftItems[i];
      if (!row.serialNumber.trim() || !row.brand.trim() || !row.size.trim()) {
        setFormError(`يرجى استكمال الرقم التسلسلي والماركة والمقاس في السطر رقم ${i + 1}.`);
        return;
      }
    }

    if (duplicateDraftSerials.size > 0) {
      setFormError('يوجد أرقام تسلسلية مكررة داخل قائمة الشحنة، يرجى تعديلها قبل الحفظ.');
      return;
    }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('auth_token') || '';
      const isEditing = Boolean(editingVoucher);
      const endpoint = isEditing
        ? `/api/receiving-vouchers/${encodeURIComponent(editingVoucher!.id)}`
        : '/api/receiving-vouchers';

      const res = await fetch(endpoint, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token ? `Bearer ${token}` : '',
        },
        body: JSON.stringify({
          voucherNumber: voucherNumber.trim(),
          supplierName: supplierName.trim(),
          supplierPhone: supplierPhone.trim() || null,
          invoiceNumber: invoiceNumber.trim() || null,
          deliveredBy: deliveredBy.trim() || null,
          receivedDate: receivedDate ? new Date(receivedDate).toISOString() : new Date().toISOString(),
          receiptImageUrl: receiptImageUrl || null,
          notes: notes.trim() || null,
          items: draftItems.map((item) => ({
            id: item.id || undefined,
            tireId: item.tireId || undefined,
            serialNumber: item.serialNumber.trim(),
            brand: item.brand.trim(),
            size: item.size.trim(),
            condition: item.condition,
          })),
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || (isEditing ? 'فشل تعديل وصل الاستلام' : 'فشل حفظ وصل الاستلام'));
      }

      const savedVoucher = body.data as ReceivingVoucher;
      const count = body.tiresAddedCount || savedVoucher.items?.length || draftItems.length;

      setIsFormOpen(false);
      setEditingVoucher(null);
      setRecentSuccess({
        voucher: savedVoucher,
        count,
        mode: isEditing ? 'edit' : 'create',
      });
      await fetchData();
    } catch (err: any) {
      setFormError(err?.message || 'حدث خطأ غير متوقع أثناء حفظ وصل الاستلام');
    } finally {
      setIsSubmitting(false);
    }
  };

  const buildVoucherReportPayload = (voucher: ReceivingVoucher): PrintableReportPayload => {
    const items = voucher.items || [];
    const inStock = items.filter((i) => i.currentStatus === 'stock').length;
    const mounted = items.filter((i) => i.currentStatus === 'mounted').length;
    const scrapped = items.filter((i) => i.currentStatus === 'scrap').length;

    return {
      storeName: storeName || 'ورشة إطارات الشاحنات',
      reportTitle: `وصل استلام شحنة عجلات #${voucher.voucherNumber}`,
      reportSubtitle: `المورد: ${voucher.supplierName}${
        voucher.invoiceNumber ? ` — رقم الفاتورة: ${voucher.invoiceNumber}` : ''
      }${voucher.deliveredBy ? ` — المسلم: ${voucher.deliveredBy}` : ''}`,
      periodLabel: format(new Date(voucher.receivedDate), 'yyyy/MM/dd HH:mm'),
      generatedAt: new Date(),
      generatedBy: voucher.receivedByName || profile?.name || 'المستخدم',
      metrics: [
        { label: 'رقم الوصل', value: voucher.voucherNumber },
        { label: 'إجمالي العجلات المستلمة', value: voucher.totalTires },
        { label: 'المتبقية في المخزن حالياً', value: inStock },
        { label: 'مركبة / متلفة', value: `${mounted} / ${scrapped}` },
      ],
      sections: [
        {
          title: 'تفاصيل العجلات المستلمة والمضافة إلى المخزن',
          columns: [
            { key: 'index', label: '#', align: 'center' },
            { key: 'serialNumber', label: 'الرقم التسلسلي', align: 'right' },
            { key: 'brand', label: 'الماركة', align: 'right' },
            { key: 'size', label: 'المقاس', align: 'right' },
            { key: 'condition', label: 'الحالة عند الاستلام', align: 'right' },
            { key: 'currentStatus', label: 'الوضع الحالي', align: 'right' },
          ],
          rows: items.map((item, idx) => ({
            index: idx + 1,
            serialNumber: item.serialNumber,
            brand: item.brand,
            size: item.size,
            condition: getTireConditionMeta(item.condition).label,
            currentStatus: getLiveTireStatusText(item.currentStatus).label,
          })),
          subtotalLabel: 'إجمالي العجلات المستلمة في الوصل',
          subtotalValue: `${items.length} عجلة`,
        },
      ],
      grandTotalLabel: 'المجموع العام للشحنة',
      grandTotalValue: `${voucher.totalTires} عجلة`,
      grandTotalDetail: `بالمخزن: ${inStock} · مركبة: ${mounted} · متلفة: ${scrapped}`,
    };
  };

  const handleDownloadVoucherHtml = (voucher: ReceivingVoucher) => {
    downloadFormattedHtmlReport(
      `receiving_voucher_${voucher.voucherNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      buildVoucherReportPayload(voucher)
    );
  };

  const handleDownloadVoucherCsv = (voucher: ReceivingVoucher) => {
    const items = voucher.items || [];
    downloadCsvReport(
      `receiving_voucher_${voucher.voucherNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      [
        { key: 'index', label: '#' },
        { key: 'serialNumber', label: 'الرقم التسلسلي' },
        { key: 'brand', label: 'الماركة' },
        { key: 'size', label: 'المقاس' },
        { key: 'condition', label: 'الحالة عند الاستلام' },
        { key: 'currentStatus', label: 'الوضع الحالي' },
      ],
      items.map((item, idx) => ({
        index: idx + 1,
        serialNumber: item.serialNumber,
        brand: item.brand,
        size: item.size,
        condition: getTireConditionMeta(item.condition).label,
        currentStatus: getLiveTireStatusText(item.currentStatus).label,
      })),
      [
        ['رقم الوصل', voucher.voucherNumber],
        ['تاريخ الاستلام', format(new Date(voucher.receivedDate), 'yyyy/MM/dd HH:mm')],
        ['المورد', voucher.supplierName],
        ['رقم الفاتورة', voucher.invoiceNumber || '-'],
        ['المسلم / السائق', voucher.deliveredBy || '-'],
        ['المستلم', voucher.receivedByName],
        ['إجمالي العجلات', String(voucher.totalTires)],
        ['ملاحظات', voucher.notes || '-'],
      ]
    );
  };

  const handleExportAllVouchersCsv = () => {
    downloadCsvReport(
      'receiving_log',
      [
        { key: 'voucherNumber', label: 'رقم الوصل' },
        { key: 'receivedDate', label: 'تاريخ الاستلام' },
        { key: 'supplierName', label: 'المورد' },
        { key: 'invoiceNumber', label: 'رقم الفاتورة' },
        { key: 'deliveredBy', label: 'المسلم' },
        { key: 'totalTires', label: 'عدد العجلات' },
        { key: 'inStockCount', label: 'المتبقية بالمخزن' },
        { key: 'summary', label: 'ملخص الأصناف' },
        { key: 'receivedByName', label: 'المستلم' },
        { key: 'notes', label: 'ملاحظات' },
      ],
      filteredVouchers.map((v) => ({
        voucherNumber: v.voucherNumber,
        receivedDate: format(new Date(v.receivedDate), 'yyyy/MM/dd HH:mm'),
        supplierName: v.supplierName,
        invoiceNumber: v.invoiceNumber || '-',
        deliveredBy: v.deliveredBy || '-',
        totalTires: v.totalTires,
        inStockCount: (v.items || []).filter((i) => i.currentStatus === 'stock').length,
        summary: summarizeVoucherItems(v.items || []),
        receivedByName: v.receivedByName,
        notes: v.notes || '-',
      })),
      [
        ['الورشة / المركز', storeName || 'ورشة إطارات الشاحنات'],
        ['التقرير', 'سجل وصولات استلام شحنات العجلات'],
        ['عدد الوصولات', String(filteredVouchers.length)],
        ['إجمالي العجلات المستلمة', String(metrics.totalReceivedTires)],
      ]
    );
  };

  const lockedRowsCount = useMemo(
    () => draftItems.filter((r) => Boolean(r.id && r.currentStatus && r.currentStatus !== 'stock')).length,
    [draftItems]
  );

  return (
    <div className="space-y-6">
      {/* Main Screen Content (hidden when printing a single voucher modal) */}
      <div className={selectedVoucher ? 'space-y-6 print:hidden' : 'space-y-6'}>
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
              سجل الاستلام
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              إنشاء وتعديل وصولات استلام شحنات العجلات وإضافتها تلقائياً إلى رصيد المخزن
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/reports?tab=invoices')}
              className="px-4 py-2.5 bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-950 text-sm font-bold rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <Receipt className="w-4 h-4 text-[#9b1c1c]" />
              <span>تقرير توزيع الفواتير</span>
            </button>
            <button
              type="button"
              onClick={handleExportAllVouchersCsv}
              disabled={filteredVouchers.length === 0}
              className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-sm font-semibold rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              <span>تصدير Excel</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/inventory')}
              className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4 text-slate-500" />
              <span>المخزن</span>
            </button>
            {isTech && (
              <button
                type="button"
                onClick={openCreateModal}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition-colors shadow-sm flex items-center gap-2 whitespace-nowrap"
              >
                <ClipboardPlus className="w-4 h-4" />
                <span>إنشاء وصل استلام</span>
              </button>
            )}
          </div>
        </div>

        {/* Success Confirmation Banner */}
        <AnimatePresence>
          {recentSuccess && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-emerald-950">
                    {recentSuccess.mode === 'edit' ? (
                      <>
                        تم تحديث وصل الاستلام{' '}
                        <span className="font-mono">{recentSuccess.voucher.voucherNumber}</span>{' '}
                        ومزامنة المخزن (<span className="tabular-nums">{recentSuccess.count}</span>{' '}
                        عجلة)
                      </>
                    ) : (
                      <>
                        تم حفظ وصل الاستلام{' '}
                        <span className="font-mono">{recentSuccess.voucher.voucherNumber}</span>{' '}
                        وإضافة <span className="tabular-nums">{recentSuccess.count}</span> عجلة
                        تلقائياً إلى المخزن
                      </>
                    )}
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    المورد: {recentSuccess.voucher.supplierName} · يمكنك عرض الوصل أو تعديله أو
                    الانتقال للمخزن لتركيب العجلات.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedVoucher(recentSuccess.voucher)}
                  className="px-3 py-1.5 bg-white border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  عرض الوصل
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/inventory')}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                >
                  فتح المخزن
                </button>
                <button
                  type="button"
                  onClick={() => setRecentSuccess(null)}
                  className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors"
                  aria-label="إغلاق الإشعار"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Summary Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">وصولات الاستلام</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
              {metrics.voucherCount}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {hasActiveFilters ? 'ضمن التصفية الحالية' : 'إجمالي الشحنات الموثقة'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">العجلات المستلمة</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
              {metrics.totalReceivedTires}
            </p>
            <p className="text-xs text-slate-400 mt-1">أُضيفت مباشرة إلى المخزن</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">المتبقية بالمخزن حالياً</p>
            <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-2">
              {metrics.stillInStock}
            </p>
            <p className="text-xs text-slate-400 mt-1 tabular-nums">
              {metrics.mountedCount} مركبة على شاحنات
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500">الموردون</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">
              {metrics.supplierCount}
            </p>
            <p className="text-xs text-slate-400 mt-1">جهات توريد مسجلة</p>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-500 mb-1.5">بحث</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="رقم الوصل، المورد، رقم الفاتورة، أو الرقم التسلسلي..."
                  className="w-full pr-10 pl-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-500 mb-1.5">المورد</label>
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                <option value="all">كل الموردين</option>
                {supplierOptions.map((sup) => (
                  <option key={sup} value={sup}>
                    {sup}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-500 mb-1.5">من تاريخ</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm tabular-nums focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 flex gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-500 mb-1.5">إلى تاريخ</label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm tabular-nums focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="إعادة ضبط التصفية"
                  className="self-end p-2.5 border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Vouchers Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loadError ? (
            <div className="p-10 text-center">
              <AlertCircle className="w-8 h-8 text-rose-500 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-800">{loadError}</p>
              <button
                type="button"
                onClick={fetchData}
                className="mt-4 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition-colors"
              >
                إعادة المحاولة
              </button>
            </div>
          ) : loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredVouchers.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <PackageCheck className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <p className="text-base font-bold text-slate-800">
                {hasActiveFilters
                  ? 'لا توجد وصولات استلام مطابقة لخيارات البحث'
                  : 'لا توجد وصولات استلام مسجلة بعد'}
              </p>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                {hasActiveFilters
                  ? 'جرّب تعديل معايير البحث أو إزالة الفلاتر لعرض جميع الشحنات المستلمة.'
                  : 'أنشئ أول وصل استلام شحنة عجلات لتوثيق المورد وإضافة العجلات تلقائياً إلى المخزن.'}
              </p>
              <div className="mt-5 flex justify-center gap-3">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition-colors"
                  >
                    عرض كل الوصولات
                  </button>
                ) : (
                  isTech && (
                    <button
                      type="button"
                      onClick={openCreateModal}
                      className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-2"
                    >
                      <ClipboardPlus className="w-4 h-4" />
                      <span>إنشاء أول وصل استلام</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-4 whitespace-nowrap">رقم الوصل</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">تاريخ الاستلام</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">المورد / الجهة</th>
                    <th className="py-3.5 px-4">تفاصيل الشحنة</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">الكمية</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">المستلم</th>
                    <th className="py-3.5 px-4 whitespace-nowrap text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredVouchers.map((voucher) => {
                    const items = voucher.items || [];
                    const stockRemaining = items.filter((i) => i.currentStatus === 'stock').length;
                    const mountedCount = items.filter((i) => i.currentStatus === 'mounted').length;

                    return (
                      <tr
                        key={voucher.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedVoucher(voucher)}
                              className="font-mono font-bold text-indigo-700 hover:text-indigo-900 hover:underline text-right"
                            >
                              {voucher.voucherNumber}
                            </button>
                            {voucher.receiptImageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({
                                    url: voucher.receiptImageUrl!,
                                    title: `صورة وصل الاستلام #${voucher.voucherNumber}`,
                                    subtitle: `المورد: ${voucher.supplierName}`,
                                  })
                                }
                                title="عرض صورة الوصل المرفقة"
                                className="p-1 text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
                              >
                                <ImageIcon className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 tabular-nums text-xs">
                          <div className="font-medium text-slate-800">
                            {format(new Date(voucher.receivedDate), 'yyyy/MM/dd')}
                          </div>
                          <div className="text-slate-400">
                            {format(new Date(voucher.receivedDate), 'HH:mm')}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{voucher.supplierName}</div>
                          {(voucher.invoiceNumber || voucher.deliveredBy) && (
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                              {voucher.invoiceNumber && (
                                <span className="font-mono">فاتورة: {voucher.invoiceNumber}</span>
                              )}
                              {voucher.invoiceNumber && voucher.deliveredBy && (
                                <span aria-hidden="true">·</span>
                              )}
                              {voucher.deliveredBy && <span>المسلم: {voucher.deliveredBy}</span>}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-700 max-w-xs">
                          <div className="truncate" title={summarizeVoucherItems(items)}>
                            {summarizeVoucherItems(items)}
                          </div>
                          {voucher.notes && (
                            <div className="text-slate-400 truncate mt-0.5" title={voucher.notes}>
                              {voucher.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                          <div className="font-bold text-slate-900">
                            {voucher.totalTires} عجلة
                          </div>
                          <div className="text-xs text-slate-500">
                            {stockRemaining} مخزن · {mountedCount} مركبة
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-slate-700 text-xs font-medium">
                          {voucher.receivedByName}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-left">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedVoucher(voucher)}
                              className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>عرض</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/reports?tab=invoices&vouchers=${encodeURIComponent(voucher.id)}`
                                )
                              }
                              title="فتح تقرير توزيع إطارات هذه الفاتورة"
                              className="px-3 py-1.5 text-xs font-semibold text-[#9b1c1c] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>التوزيع</span>
                            </button>
                            {isTech && (
                              <button
                                type="button"
                                onClick={() => openEditModal(voucher)}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                                title="تعديل الوصل / الفاتورة"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>تعديل</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDownloadVoucherHtml(voucher)}
                              title="تنزيل الوصل بصيغة HTML للطباعة"
                              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ========================================== */}
      {/* CREATE / EDIT RECEIVING VOUCHER MODAL      */}
      {/* ========================================== */}
      <AnimatePresence>
        {isFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 print:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isSubmitting && setIsFormOpen(false)}
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.18 }}
              className="relative w-full max-w-5xl max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
              dir="rtl"
            >
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {editingVoucher
                      ? `تعديل وصل الاستلام / الفاتورة #${editingVoucher.voucherNumber}`
                      : 'إنشاء وصل استلام شحنة عجلات'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {editingVoucher
                      ? 'يمكنك تعديل بيانات الفاتورة والعجلات أو إضافة عجلات جديدة — يتم تحديث المخزن تلقائياً عند الحفظ'
                      : 'جميع العجلات المدرجة في هذا الوصل ستُضاف تلقائياً إلى المخزن بحالة جاهزة للتركيب'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingVoucher(null);
                  }}
                  className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                  aria-label="إغلاق"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <form
                id="create-receiving-voucher-form"
                onSubmit={handleSubmitVoucher}
                className="flex-1 overflow-y-auto p-6 space-y-6"
              >
                {formError && (
                  <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-sm text-rose-800">
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Section 1: Voucher Metadata */}
                <div className="space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                    1. بيانات وصل الاستلام والفاتورة
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        رقم الوصل *
                      </label>
                      <input
                        type="text"
                        required
                        value={voucherNumber}
                        onChange={(e) => setVoucherNumber(e.target.value)}
                        placeholder="RCV-20261208-001"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        تاريخ ووقت الاستلام *
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={receivedDate}
                        onChange={(e) => setReceivedDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm tabular-nums focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        اسم المورد / الشركة المجهزة *
                      </label>
                      <input
                        type="text"
                        required
                        list="receiving-suppliers-list"
                        value={supplierName}
                        onChange={(e) => setSupplierName(e.target.value)}
                        placeholder="مثال: شركة الإطارات المتحدة"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                      <datalist id="receiving-suppliers-list">
                        {supplierOptions.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        رقم الفاتورة / الإرسال (اختياري)
                      </label>
                      <input
                        type="text"
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        placeholder="مثال: INV-4582"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        اسم المسلم / سائق التوصيل (اختياري)
                      </label>
                      <input
                        type="text"
                        value={deliveredBy}
                        onChange={(e) => setDeliveredBy(e.target.value)}
                        placeholder="اسم مندوب التوصيل"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        هاتف المورد (اختياري)
                      </label>
                      <input
                        type="text"
                        value={supplierPhone}
                        onChange={(e) => setSupplierPhone(e.target.value)}
                        placeholder="رقم التواصل"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm tabular-nums focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      ملاحظات على الشحنة (اختياري)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="مثال: تم فحص الشحنة ومطابقة المقاسات والأرقام التسلسلية..."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>

                  <ImageUploadField
                    category="voucher"
                    value={receiptImageUrl}
                    onChange={setReceiptImageUrl}
                    label="صورة الوصل / الفاتورة (اختياري)"
                    helperText="تظهر عند عرض الوصل أو طباعته"
                    emptyActionText="رفع أو التقاط صورة وصل الاستلام / الفاتورة"
                  />
                </div>

                {/* Section 2: Quick Batch & Barcode Builder */}
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      2. إضافة عجلات الشحنة
                    </h3>
                    <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg self-start gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setBatchMode('barcode');
                          setBatchHintError(null);
                          setBatchHintSuccess(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                          batchMode === 'barcode'
                            ? 'bg-white text-indigo-700 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <ScanBarcode className="w-3.5 h-3.5" />
                        <span>مسح بالباركود</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBatchMode('quantity');
                          setBatchHintError(null);
                          setBatchHintSuccess(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                          batchMode === 'quantity'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>دفعة بالكمية</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBatchMode('serials');
                          setBatchHintError(null);
                          setBatchHintSuccess(null);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                          batchMode === 'serials'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <ListPlus className="w-3.5 h-3.5" />
                        <span>لصق أرقام تسلسلية</span>
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          الماركة *
                        </label>
                        <input
                          type="text"
                          list="receiving-brands-list"
                          value={batchBrand}
                          onChange={(e) => setBatchBrand(e.target.value)}
                          placeholder="مثال: Michelin"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        />
                        <datalist id="receiving-brands-list">
                          {knownBrands.map((b) => (
                            <option key={b} value={b} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          المقاس *
                        </label>
                        <input
                          type="text"
                          list="receiving-sizes-list"
                          value={batchSize}
                          onChange={(e) => setBatchSize(e.target.value)}
                          placeholder="مثال: 315/80 R22.5"
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        />
                        <datalist id="receiving-sizes-list">
                          {knownSizes.map((sz) => (
                            <option key={sz} value={sz} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          حالة العجلات
                        </label>
                        <select
                          value={batchCondition}
                          onChange={(e) => setBatchCondition(e.target.value as TireCondition)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        >
                          {TIRE_CONDITION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {batchMode === 'barcode' ? (
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-7">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            مسح سريع بقارئ الباركود (USB / Bluetooth)
                          </label>
                          <div className="flex gap-2">
                            <input
                              ref={rapidScanInputRef}
                              type="text"
                              value={rapidScanValue}
                              onChange={(e) => setRapidScanValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleRapidHardwareScan();
                                }
                              }}
                              placeholder="ضع المؤشر هنا وامسح الباركود لإضافته فوراً..."
                              className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleRapidHardwareScan}
                              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                            >
                              إضافة
                            </button>
                          </div>
                        </div>
                        <div className="md:col-span-5">
                          <button
                            type="button"
                            onClick={handleOpenBatchCameraScanner}
                            className="w-full px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                          >
                            <Camera className="w-4 h-4" />
                            <span>فتح ماسح الكاميرا (مسح متواصل)</span>
                          </button>
                        </div>
                      </div>
                    ) : batchMode === 'quantity' ? (
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-3">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            الكمية (عدد العجلات)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={200}
                            value={batchQty}
                            onChange={(e) => setBatchQty(Number(e.target.value))}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm tabular-nums focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            بادئة الرقم التسلسلي (اختياري)
                          </label>
                          <input
                            type="text"
                            value={batchPrefix}
                            onChange={(e) => setBatchPrefix(e.target.value)}
                            placeholder="مثال: DOT-2026-"
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            بداية الترقيم
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={batchStartNum}
                            onChange={(e) => setBatchStartNum(Number(e.target.value))}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm tabular-nums focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <button
                            type="button"
                            onClick={handleAddBatchItems}
                            className="w-full px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <Plus className="w-4 h-4" />
                            <span>إضافة الدفعة للقائمة</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            الأرقام التسلسلية (رقم واحد في كل سطر أو مفصول بفاصلة)
                          </label>
                          <textarea
                            rows={3}
                            value={batchSerialsText}
                            onChange={(e) => setBatchSerialsText(e.target.value)}
                            placeholder={'DOT-4H8X-001\nDOT-4H8X-002\nDOT-4H8X-003'}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={handleAddBatchItems}
                            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Plus className="w-4 h-4" />
                            <span>إضافة الأرقام للقائمة</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {batchHintError && (
                      <p className="text-xs font-medium text-rose-600">{batchHintError}</p>
                    )}
                    {batchHintSuccess && (
                      <p className="text-xs font-medium text-emerald-700">{batchHintSuccess}</p>
                    )}
                  </div>
                </div>

                {/* Section 3: Editable Draft Tire List */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        3. قائمة العجلات في الوصل
                      </h3>
                      <span className="text-xs text-slate-500 tabular-nums">
                        · {draftItems.length} عجلة
                      </span>
                      {editingVoucher && lockedRowsCount > 0 && (
                        <span className="text-xs text-amber-700">
                          · ({lockedRowsCount} عجلة مركبة/متلفة محمية من الحذف)
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAddSingleEmptyRow}
                        className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة سطر مفرد</span>
                      </button>
                      {draftItems.length > lockedRowsCount && (
                        <button
                          type="button"
                          onClick={handleClearRemovableDraftRows}
                          className="px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap"
                        >
                          {lockedRowsCount > 0 ? 'مسح القابل للحذف' : 'مسح القائمة'}
                        </button>
                      )}
                    </div>
                  </div>

                  {draftItems.length === 0 ? (
                    <div className="border border-dashed border-slate-300 rounded-xl py-10 px-4 text-center text-slate-500 text-sm">
                      لم تتم إضافة عجلات بعد. استخدم ماسح الباركود أو أداة الإضافة أعلاه أو أضف سطراً مفرداً.
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="overflow-x-auto max-h-72">
                        <table className="w-full text-right border-collapse">
                          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 z-10">
                            <tr>
                              <th className="py-2.5 px-3 w-10 text-center">#</th>
                              <th className="py-2.5 px-3">الرقم التسلسلي *</th>
                              <th className="py-2.5 px-3">الماركة *</th>
                              <th className="py-2.5 px-3">المقاس *</th>
                              <th className="py-2.5 px-3 w-36">الحالة</th>
                              <th className="py-2.5 px-3 w-14 text-center">حذف</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {draftItems.map((row, idx) => {
                              const isDuplicate =
                                row.serialNumber.trim() !== '' &&
                                duplicateDraftSerials.has(row.serialNumber.trim().toLowerCase());
                              const isLocked = Boolean(
                                row.id && row.currentStatus && row.currentStatus !== 'stock'
                              );
                              return (
                                <tr key={row.localId} className="bg-white">
                                  <td className="py-2 px-3 text-center text-slate-400 tabular-nums font-medium">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        required
                                        value={row.serialNumber}
                                        onChange={(e) =>
                                          updateDraftRow(row.localId, 'serialNumber', e.target.value)
                                        }
                                        placeholder="الرقم التسلسلي"
                                        className={`flex-1 min-w-[130px] px-2.5 py-1.5 border rounded-md font-mono text-xs focus:ring-2 focus:outline-none ${
                                          isDuplicate
                                            ? 'border-rose-400 bg-rose-50 text-rose-900 focus:ring-rose-500'
                                            : 'border-slate-200 bg-slate-50 focus:bg-white focus:ring-indigo-500'
                                        }`}
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setScannerTarget({ type: 'row', localId: row.localId })
                                        }
                                        className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 border border-slate-200 rounded-md transition-colors shrink-0"
                                        title="مسح الرقم التسلسلي بالباركود"
                                      >
                                        <ScanBarcode className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      required
                                      list="receiving-brands-list"
                                      value={row.brand}
                                      onChange={(e) =>
                                        updateDraftRow(row.localId, 'brand', e.target.value)
                                      }
                                      placeholder="الماركة"
                                      className="w-full px-2.5 py-1.5 border border-slate-200 bg-slate-50 focus:bg-white rounded-md text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <input
                                      type="text"
                                      required
                                      list="receiving-sizes-list"
                                      value={row.size}
                                      onChange={(e) =>
                                        updateDraftRow(row.localId, 'size', e.target.value)
                                      }
                                      placeholder="المقاس"
                                      className="w-full px-2.5 py-1.5 border border-slate-200 bg-slate-50 focus:bg-white rounded-md font-mono text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                    />
                                  </td>
                                  <td className="py-2 px-3">
                                    <select
                                      value={row.condition}
                                      onChange={(e) =>
                                        updateDraftRow(
                                          row.localId,
                                          'condition',
                                          e.target.value as TireCondition
                                        )
                                      }
                                      className="w-full px-2 py-1.5 border border-slate-200 bg-slate-50 focus:bg-white rounded-md text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                    >
                                      {TIRE_CONDITION_OPTIONS.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    {isLocked ? (
                                      <span
                                        className="inline-flex p-1.5 text-amber-600 cursor-not-allowed"
                                        title={
                                          row.currentStatus === 'mounted'
                                            ? 'لا يمكن الحذف: العجلة مركبة حالياً على شاحنة'
                                            : 'لا يمكن الحذف: العجلة مسجلة كمتلفة'
                                        }
                                      >
                                        <Lock className="w-3.5 h-3.5" />
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => removeDraftRow(row.localId)}
                                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                                        title="حذف السطر"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </form>

              {/* Modal Footer */}
              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <p className="text-xs text-slate-600">
                  {editingVoucher ? (
                    <>
                      عند حفظ التعديلات، سيتم تحديث الفاتورة ومزامنة{' '}
                      <strong className="text-slate-900 tabular-nums">{draftItems.length}</strong>{' '}
                      عجلة مع المخزن تلقائياً.
                    </>
                  ) : (
                    <>
                      عند الحفظ، سيتم إصدار وصل الاستلام وإضافة{' '}
                      <strong className="text-slate-900 tabular-nums">{draftItems.length}</strong>{' '}
                      عجلة فوراً إلى المخزن.
                    </>
                  )}
                </p>
                <div className="flex items-center gap-2.5 justify-end shrink-0">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setIsFormOpen(false);
                      setEditingVoucher(null);
                    }}
                    className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    form="create-receiving-voucher-form"
                    disabled={isSubmitting || draftItems.length === 0}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    {isSubmitting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>{editingVoucher ? 'جاري حفظ التعديلات...' : 'جاري الحفظ والإضافة للمخزن...'}</span>
                      </>
                    ) : (
                      <>
                        <PackageCheck className="w-4 h-4" />
                        <span>
                          {editingVoucher
                            ? 'حفظ تعديلات الفاتورة والمخزن'
                            : 'حفظ الوصل وإضافة العجلات للمخزن'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================== */}
      {/* VOUCHER DETAIL & PRINTABLE RECEIPT MODAL   */}
      {/* ========================================== */}
      <AnimatePresence>
        {selectedVoucher && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 print:static print:inset-auto print:p-0 print:block">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedVoucher(null)}
              className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs print:hidden"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 12 }}
              transition={{ duration: 0.18 }}
              className="relative w-full max-w-4xl max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden print:max-w-none print:max-h-none print:border-none print:shadow-none print:rounded-none print:overflow-visible"
              dir="rtl"
            >
              {/* Action Toolbar (Hidden in Print) */}
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <span>وصل استلام</span>
                  <span aria-hidden="true" className="text-slate-400">
                    /
                  </span>
                  <span className="font-mono text-[#9b1c1c]">
                    {selectedVoucher.voucherNumber}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isTech && (
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedVoucher)}
                      className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#9b1c1c]" />
                      <span>تعديل الفاتورة</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-2 bg-[#9b1c1c] hover:bg-[#7f1d1d] text-white text-xs font-bold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة الوصل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadVoucherHtml(selectedVoucher)}
                    className="px-3.5 py-2 bg-[#c85a11] hover:bg-[#a94a0d] text-white text-xs font-bold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ملف طباعة (HTML)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadVoucherCsv(selectedVoucher)}
                    className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>تنزيل Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedVoucher(null)}
                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
                    aria-label="إغلاق"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Printable Voucher Sheet */}
              <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-slate-100/70 print:bg-white print:overflow-visible print:p-0">
                {(() => {
                  const voucherItems = selectedVoucher.items || [];
                  const inStockCount = voucherItems.filter((i) => i.currentStatus === 'stock').length;
                  const mountedCount = voucherItems.filter((i) => i.currentStatus === 'mounted').length;
                  const scrappedCount = voucherItems.filter((i) => i.currentStatus === 'scrap').length;
                  return (
                    <article
                      dir="rtl"
                      lang="ar"
                      className="invoice-report-sheet bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden print:border-0 print:shadow-none print:rounded-none [print-color-adjust:exact] [-webkit-print-color-adjust:exact]"
                    >
                      {/* Top Peach Strip */}
                      <div className="bg-[#f7c593] px-5 py-2.5 flex items-center justify-between gap-4 border-b border-[#e5a86d]">
                        <span className="font-extrabold text-sm md:text-base tracking-wide text-[#8b1e1e]">
                          {storeName || 'ورشة إطارات الشاحنات'}
                        </span>
                        <span className="text-xs font-bold text-[#7c2d12] tabular-nums">
                          تاريخ الاستلام : {format(new Date(selectedVoucher.receivedDate), 'dd/MM/yyyy')}
                        </span>
                      </div>

                      {/* Dark Maroon Title Banner */}
                      <div className="bg-[#9b1c1c] text-white px-5 py-3 text-center">
                        <h2 className="text-base md:text-lg font-extrabold tracking-tight">
                          وصل استلام شحنة عجلات — {selectedVoucher.voucherNumber}
                        </h2>
                        <p className="text-[11px] text-[#fde8e8] mt-1 tabular-nums">
                          المورد: {selectedVoucher.supplierName}
                          {selectedVoucher.invoiceNumber ? ` · رقم الفاتورة: ${selectedVoucher.invoiceNumber}` : ''}
                          {` · إجمالي الشحنة: ${selectedVoucher.totalTires} عجلة`}
                        </p>
                      </div>

                      <div className="p-4 md:p-5 space-y-5 print:p-3">
                        {/* Section 1: Shipment Metadata */}
                        <div>
                          <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] px-3.5 py-2 flex items-center justify-between gap-3 mb-3">
                            <h3 className="text-xs md:text-sm font-extrabold text-[#7f1d1d]">
                              بيانات الشحنة والمورد
                            </h3>
                            <span className="text-[11px] font-bold text-[#7f1d1d] tabular-nums">
                              {format(new Date(selectedVoucher.receivedDate), 'yyyy/MM/dd HH:mm')}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-3.5 text-xs bg-[#fff7ed] border border-[#f7c593] rounded-lg p-4">
                            <div>
                              <p className="text-[11px] font-semibold text-[#7c2d12]">المورد / الجهة المجهزة</p>
                              <p className="font-bold text-slate-900 mt-0.5 text-sm">
                                {selectedVoucher.supplierName}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold text-[#7c2d12]">رقم الفاتورة / الإرسال</p>
                              <p className="font-mono font-bold text-slate-800 mt-0.5 text-sm">
                                {selectedVoucher.invoiceNumber || '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold text-[#7c2d12]">المستلم (أمين المخزن / الفني)</p>
                              <p className="font-bold text-slate-900 mt-0.5 text-sm">
                                {selectedVoucher.receivedByName}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold text-[#7c2d12]">المسلم / سائق التوصيل</p>
                              <p className="font-semibold text-slate-800 mt-0.5">
                                {selectedVoucher.deliveredBy || '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold text-[#7c2d12]">هاتف المورد</p>
                              <p className="font-semibold text-slate-800 tabular-nums mt-0.5">
                                {selectedVoucher.supplierPhone || '—'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold text-[#7c2d12]">ملاحظات</p>
                              <p className="font-semibold text-slate-800 mt-0.5">
                                {selectedVoucher.notes || '—'}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Attached Voucher Receipt Photo (Screen Only) */}
                        {selectedVoucher.receiptImageUrl && (
                          <div className="border border-[#f7c593] rounded-xl bg-[#fff7ed]/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-lg bg-[#f9cfa6] text-[#9b1c1c] flex items-center justify-center shrink-0">
                                <ImageIcon className="w-4 h-4" />
                              </div>
                              <div>
                                <p className="text-xs font-bold text-[#7f1d1d]">صورة الوصل / الفاتورة المرفقة</p>
                                <p className="text-[11px] text-[#7c2d12]/80">
                                  اضغط على الزر لعرض صورة الوصل بالحجم الكامل
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: selectedVoucher.receiptImageUrl!,
                                  title: `صورة وصل الاستلام #${selectedVoucher.voucherNumber}`,
                                  subtitle: `المورد: ${selectedVoucher.supplierName}`,
                                })
                              }
                              className="px-3.5 py-2 text-xs font-bold text-white bg-[#9b1c1c] hover:bg-[#7f1d1d] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>عرض الصورة</span>
                            </button>
                          </div>
                        )}

                        {/* Section 2: Shipment Tires Table */}
                        <div>
                          <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] px-3.5 py-2 flex items-center justify-between gap-3 mb-2">
                            <h3 className="text-xs md:text-sm font-extrabold text-[#7f1d1d]">
                              قائمة العجلات المستلمة والمضافة إلى المخزن
                            </h3>
                            <span className="text-[11px] font-bold text-[#7f1d1d] tabular-nums">
                              {voucherItems.length} عجلة
                            </span>
                          </div>
                          <div className="overflow-x-auto border border-[#e2e8f0]">
                            <table className="w-full text-right border-collapse text-xs">
                              <thead>
                                <tr className="bg-[#c85a11] text-white font-bold">
                                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                                  <th className="py-2.5 px-3">الرقم التسلسلي</th>
                                  <th className="py-2.5 px-3">الماركة</th>
                                  <th className="py-2.5 px-3">المقاس</th>
                                  <th className="py-2.5 px-3">الحالة عند الاستلام</th>
                                  <th className="py-2.5 px-3">الوضع الحالي</th>
                                  <th className="py-2.5 px-3 text-left print:hidden">السجل</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {voucherItems.map((item, idx) => {
                                  const liveStatus = getLiveTireStatusText(item.currentStatus);
                                  return (
                                    <tr key={item.id} className="even:bg-[#fffbf7] hover:bg-[#fff7ed]">
                                      <td className="py-2 px-3 text-center text-slate-500 tabular-nums">
                                        {idx + 1}
                                      </td>
                                      <td className="py-2 px-3 font-mono font-bold text-slate-900">
                                        {item.serialNumber}
                                      </td>
                                      <td className="py-2 px-3 font-semibold text-slate-800">
                                        {item.brand}
                                      </td>
                                      <td className="py-2 px-3 font-mono text-slate-700">{item.size}</td>
                                      <td className="py-2 px-3 text-slate-700">
                                        {getTireConditionMeta(item.condition).label}
                                      </td>
                                      <td className={`py-2 px-3 ${liveStatus.className}`}>
                                        {liveStatus.label}
                                      </td>
                                      <td className="py-2 px-3 text-left print:hidden">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedVoucher(null);
                                            navigate(`/tire/${item.tireId}`);
                                          }}
                                          className="text-[#9b1c1c] hover:text-[#7f1d1d] font-bold hover:underline"
                                        >
                                          تتبع العجلة
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                              <tfoot>
                                <tr className="bg-[#dfdfdf] font-extrabold text-slate-900 border-t border-slate-300">
                                  <td colSpan={4} className="py-2 px-3 text-right">
                                    إجمالي العجلات المستلمة في الوصل
                                  </td>
                                  <td colSpan={2} className="py-2 px-3 text-left tabular-nums">
                                    {voucherItems.length} عجلة
                                  </td>
                                  <td className="py-2 px-3 print:hidden" />
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>

                        {/* Grand Total Bar */}
                        <div className="bg-[#c85a11] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs md:text-sm font-extrabold">
                          <span>المجموع العام للشحنة : {selectedVoucher.totalTires} عجلة</span>
                          <span className="text-[#fff7ed] text-[11px] md:text-xs font-bold tabular-nums">
                            بالمخزن: {inStockCount} · مركبة: {mountedCount} · متلفة: {scrappedCount}
                          </span>
                        </div>

                        {/* Print Signatures Block */}
                        <div className="grid grid-cols-2 gap-8 pt-6 mt-2 border-t border-[#e2e8f0] text-xs text-slate-600 break-inside-avoid">
                          <div>
                            <p className="font-bold text-[#7f1d1d]">توقيع المسلم / المورد</p>
                            <p className="mt-1 text-slate-500">
                              {selectedVoucher.deliveredBy || selectedVoucher.supplierName}
                            </p>
                            <div className="mt-8 border-b border-dashed border-slate-400 w-48" />
                          </div>
                          <div>
                            <p className="font-bold text-[#7f1d1d]">توقيع المستلم (أمين المخزن)</p>
                            <p className="mt-1 text-slate-500">{selectedVoucher.receivedByName}</p>
                            <div className="mt-8 border-b border-dashed border-slate-400 w-48" />
                          </div>
                        </div>

                        {/* Official Document Footer */}
                        <div className="pt-3 border-t border-[#e2e8f0] flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            {storeName || 'ورشة إطارات الشاحنات'} — نظام إدارة ورشة إطارات الشاحنات
                          </span>
                          <span className="tabular-nums">
                            المستلم: {selectedVoucher.receivedByName} · {format(new Date(), 'dd/MM/yyyy')}
                          </span>
                        </div>
                      </div>
                    </article>
                  );
                })()}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================== */}
      {/* BARCODE SCANNER MODAL                      */}
      {/* ========================================== */}
      <BarcodeScannerModal
        isOpen={Boolean(scannerTarget)}
        onClose={() => setScannerTarget(null)}
        continuous={scannerTarget?.type === 'batch'}
        title={
          scannerTarget?.type === 'batch'
            ? `مسح شحنة عجلات (${batchBrand} · ${batchSize})`
            : 'مسح الرقم التسلسلي للعجلة'
        }
        subtitle={
          scannerTarget?.type === 'batch'
            ? 'امسح باركود كل عجلة على التوالي لإضافتها مباشرة إلى الوصل'
            : 'وجّه الكاميرا أو قارئ الباركود نحو ملصق الرقم التسلسلي'
        }
        existingSerials={
          scannerTarget?.type === 'batch'
            ? draftItems.map((d) => d.serialNumber)
            : []
        }
        onScan={(code) => {
          if (scannerTarget?.type === 'batch') {
            return appendScannedSerialToDraft(code);
          }
          if (scannerTarget?.type === 'row') {
            updateDraftRow(scannerTarget.localId, 'serialNumber', code);
            return { accepted: true, message: `تم تحديث الرقم التسلسلي: ${code}` };
          }
        }}
      />
      <ImageLightboxModal
        imageUrl={lightboxImage?.url || null}
        title={lightboxImage?.title}
        subtitle={lightboxImage?.subtitle}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
}
