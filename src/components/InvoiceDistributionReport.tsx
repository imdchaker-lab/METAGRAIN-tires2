import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  Globe,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Square,
  X,
} from 'lucide-react';
import { Driver, ReceivingVoucher, Tire, TireLog, Vehicle } from '../types';
import {
  InvoiceReportLanguage,
  InvoiceStatusScope,
  buildInvoiceDistributionReport,
  downloadInvoiceDistributionCsv,
  downloadInvoiceDistributionHtml,
  formatBreakdownSummary,
  formatDayMonthYear,
  getInvoiceReportCopy,
} from '../lib/invoiceReportBuilder';

interface InvoiceDistributionReportProps {
  vouchers: ReceivingVoucher[];
  tires: Tire[];
  logs: TireLog[];
  vehicles: Vehicle[];
  drivers: Driver[];
  storeName: string;
  preparedBy: string;
  initialVoucherIds?: string[];
  loading?: boolean;
  onNotify?: (message: string) => void;
  onSelectionChange?: (selectedIds: string[]) => void;
}

export default function InvoiceDistributionReport({
  vouchers,
  tires,
  logs,
  vehicles,
  drivers,
  storeName,
  preparedBy,
  initialVoucherIds,
  loading = false,
  onNotify,
  onSelectionChange,
}: InvoiceDistributionReportProps) {
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>(
    () => initialVoucherIds || []
  );
  const [voucherSearch, setVoucherSearch] = useState('');
  const [pickerExpanded, setPickerExpanded] = useState(true);

  const [lang, setLang] = useState<InvoiceReportLanguage>('ar');
  const [statusScope, setStatusScope] = useState<InvoiceStatusScope>('all');
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [reportSearch, setReportSearch] = useState('');

  const initializedDefaultRef = useRef(false);
  const lastAppliedUrlKeyRef = useRef<string>('');

  // Sync incoming initialVoucherIds from URL query params
  const urlVoucherKey = (initialVoucherIds || []).join(',');
  useEffect(() => {
    if (urlVoucherKey && urlVoucherKey !== lastAppliedUrlKeyRef.current) {
      lastAppliedUrlKeyRef.current = urlVoucherKey;
      initializedDefaultRef.current = true;
      setSelectedVoucherIds(initialVoucherIds || []);
    }
  }, [urlVoucherKey, initialVoucherIds]);

  // If no URL vouchers were specified, auto-select the most recent voucher once vouchers load
  useEffect(() => {
    if (
      !initializedDefaultRef.current &&
      vouchers.length > 0 &&
      selectedVoucherIds.length === 0 &&
      (!initialVoucherIds || initialVoucherIds.length === 0)
    ) {
      initializedDefaultRef.current = true;
      const defaultId = vouchers[0].id;
      setSelectedVoucherIds([defaultId]);
      onSelectionChange?.([defaultId]);
    }
  }, [vouchers, selectedVoucherIds.length, initialVoucherIds, onSelectionChange]);

  const updateSelection = (nextIds: string[]) => {
    initializedDefaultRef.current = true;
    setSelectedVoucherIds(nextIds);
    onSelectionChange?.(nextIds);
  };

  const selectedIdSet = useMemo(() => new Set(selectedVoucherIds), [selectedVoucherIds]);

  const vouchersById = useMemo(() => {
    const map = new Map<string, ReceivingVoucher>();
    for (const v of vouchers) map.set(v.id, v);
    return map;
  }, [vouchers]);

  const selectedVouchers = useMemo(() => {
    const list: ReceivingVoucher[] = [];
    for (const id of selectedVoucherIds) {
      const found = vouchersById.get(id);
      if (found) list.push(found);
    }
    return list;
  }, [selectedVoucherIds, vouchersById]);

  const filteredVouchers = useMemo(() => {
    const q = voucherSearch.trim().toLowerCase();
    if (!q) return vouchers;
    return vouchers.filter((v) => {
      const dateStr = formatDayMonthYear(v.receivedDate).display;
      const haystack = [
        v.invoiceNumber || '',
        v.voucherNumber || '',
        v.supplierName || '',
        v.receivedDate || '',
        dateStr,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [vouchers, voucherSearch]);

  const toggleVoucher = (id: string) => {
    if (selectedIdSet.has(id)) {
      updateSelection(selectedVoucherIds.filter((item) => item !== id));
    } else {
      updateSelection([...selectedVoucherIds, id]);
    }
  };

  const handleSelectAllFiltered = () => {
    const next = new Set<string>(selectedVoucherIds);
    for (const v of filteredVouchers) next.add(v.id);
    updateSelection(Array.from(next));
  };

  const handleClearSelection = () => {
    updateSelection([]);
  };

  const report = useMemo(
    () =>
      buildInvoiceDistributionReport({
        selectedVouchers,
        tires,
        logs,
        vehicles,
        drivers,
        filters: {
          statusScope,
          sizeFilter,
          brandFilter,
          searchQuery: reportSearch,
        },
      }),
    [selectedVouchers, tires, logs, vehicles, drivers, statusScope, sizeFilter, brandFilter, reportSearch]
  );

  // Reset size/brand filters if selected option is no longer available in newly selected vouchers
  useEffect(() => {
    if (sizeFilter !== 'all' && !report.availableSizes.includes(sizeFilter)) {
      setSizeFilter('all');
    }
  }, [sizeFilter, report.availableSizes]);

  useEffect(() => {
    if (brandFilter !== 'all' && !report.availableBrands.includes(brandFilter)) {
      setBrandFilter('all');
    }
  }, [brandFilter, report.availableBrands]);

  const copy = useMemo(() => getInvoiceReportCopy(lang), [lang]);
  const isRtl = lang === 'ar';
  const editionDate = useMemo(() => new Date(), []);
  const editionStr = format(editionDate, 'dd/MM/yyyy');

  const hasAuxiliaryFilters =
    statusScope !== 'all' ||
    sizeFilter !== 'all' ||
    brandFilter !== 'all' ||
    reportSearch.trim() !== '';

  const resetAuxiliaryFilters = () => {
    setStatusScope('all');
    setSizeFilter('all');
    setBrandFilter('all');
    setReportSearch('');
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadHtml = () => {
    downloadInvoiceDistributionHtml(report, {
      lang,
      storeName,
      preparedBy,
      editionDate: new Date(),
    });
    onNotify?.(
      lang === 'ar'
        ? 'تم تنزيل ملف الطباعة (HTML) لتقرير توزيع إطارات الفواتير'
        : 'Downloaded printable HTML invoice tire distribution report'
    );
  };

  const handleDownloadCsv = () => {
    downloadInvoiceDistributionCsv(report, {
      lang,
      storeName,
      preparedBy,
      editionDate: new Date(),
    });
    onNotify?.(
      lang === 'ar'
        ? 'تم تصدير تقرير توزيع إطارات الفواتير إلى Excel (CSV)'
        : 'Exported invoice tire distribution report to Excel (CSV)'
    );
  };

  const invoicesSummary = report.selectedInvoiceLabels.join(isRtl ? ' ، ' : ', ');
  const dateRangeSummary =
    report.minDateDisplay && report.maxDateDisplay
      ? copy.dateRangeFromTo(report.minDateDisplay, report.maxDateDisplay)
      : '';

  const startTextClass = isRtl ? 'text-right' : 'text-left';
  const endTextClass = isRtl ? 'text-left' : 'text-right';

  return (
    <div className="space-y-5 print:space-y-0">
      {/* ============================================================ */}
      {/* INVOICE / VOUCHER MULTI-SELECTOR PANEL (HIDDEN IN PRINT)     */}
      {/* ============================================================ */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                تقرير توزيع إطارات الفواتير (أول تركيب والمخزن)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                اختر فاتورة واحدة أو عدة فواتير · المحدد حالياً:{' '}
                <span className="font-bold text-slate-800">{selectedVouchers.length}</span> من{' '}
                {vouchers.length} وصل/فاتورة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleSelectAllFiltered}
              disabled={filteredVouchers.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <CheckSquare className="w-3.5 h-3.5 text-indigo-600" />
              <span>تحديد الكل</span>
            </button>
            <button
              type="button"
              onClick={handleClearSelection}
              disabled={selectedVoucherIds.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40"
            >
              <Square className="w-3.5 h-3.5" />
              <span>إلغاء التحديد</span>
            </button>
            <button
              type="button"
              onClick={() => setPickerExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <span>{pickerExpanded ? 'إخفاء القائمة' : 'عرض قائمة الفواتير'}</span>
              {pickerExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Selected invoice chips */}
        {selectedVouchers.length > 0 && (
          <div className="px-5 py-3 bg-amber-50/50 border-b border-slate-200 flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-amber-950 ml-1">الفواتير المختارة:</span>
            {selectedVouchers.map((v) => {
              const primaryLabel = (v.invoiceNumber || '').trim() || v.voucherNumber;
              const secondaryLabel =
                (v.invoiceNumber || '').trim() && v.voucherNumber ? `(${v.voucherNumber})` : '';
              return (
                <span
                  key={v.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-amber-300 text-amber-950 rounded-lg text-xs font-semibold tabular-nums shadow-2xs"
                >
                  <span>{primaryLabel}</span>
                  {secondaryLabel && (
                    <span className="text-[11px] text-slate-500 font-medium">{secondaryLabel}</span>
                  )}
                  <span className="text-[11px] text-amber-700">· {v.totalTires} إطار</span>
                  <button
                    type="button"
                    onClick={() => toggleVoucher(v.id)}
                    aria-label={`إزالة ${primaryLabel}`}
                    className="p-0.5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-700 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* Searchable voucher selection list */}
        {pickerExpanded && (
          <div className="p-4 space-y-3 bg-slate-50/50">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={voucherSearch}
                onChange={(e) => setVoucherSearch(e.target.value)}
                placeholder="بحث برقم الفاتورة، رقم الوصل، اسم المورد أو التاريخ..."
                className="w-full pr-10 pl-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 animate-pulse">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="h-16 bg-slate-200/60 rounded-xl" />
                ))}
              </div>
            ) : filteredVouchers.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-500 bg-white border border-dashed border-slate-200 rounded-xl">
                {vouchers.length === 0
                  ? 'لا توجد فواتير أو وصولات استلام مسجلة حالياً.'
                  : 'لا توجد فواتير مطابقة لبحثك.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pl-1">
                {filteredVouchers.map((voucher) => {
                  const isSelected = selectedIdSet.has(voucher.id);
                  const dateDisplay = formatDayMonthYear(voucher.receivedDate).display;
                  const invoiceLabel = (voucher.invoiceNumber || '').trim();
                  return (
                    <button
                      key={voucher.id}
                      type="button"
                      onClick={() => toggleVoucher(voucher.id)}
                      className={`text-right p-3 rounded-xl border transition-all flex items-start gap-2.5 ${
                        isSelected
                          ? 'bg-amber-50/80 border-amber-500 ring-1 ring-amber-500/30'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-[#9b1c1c] border-[#9b1c1c] text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate tabular-nums">
                            {invoiceLabel || voucher.voucherNumber}
                          </span>
                          <span className="text-[11px] font-bold text-[#9b1c1c] shrink-0 tabular-nums">
                            {voucher.totalTires} إطار
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate tabular-nums">
                          {invoiceLabel ? `${voucher.voucherNumber} · ` : ''}
                          {voucher.supplierName || '—'}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">{dateDisplay}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* TOOLBAR: LANGUAGE, FILTERS, PRINT & EXPORT (HIDDEN IN PRINT) */}
      {/* ============================================================ */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 print:hidden">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Language & Scope controls */}
          <div className="flex items-center gap-3 flex-wrap">
            {/* Instant AR RTL / EN LTR Switch */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <Globe className="w-3.5 h-3.5 text-slate-500 mr-1.5 ml-1" />
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  lang === 'ar'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                العربية (RTL)
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                English (LTR)
              </button>
            </div>

            {/* Status Scope Toggle */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl flex-wrap">
              {(
                [
                  { id: 'all', label: 'الكل (المركّبة + المخزن)' },
                  { id: 'installed', label: 'المركّبة أول مرة فقط' },
                  { id: 'stock', label: 'المتبقية في المخزن فقط' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusScope(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    statusScope === opt.id
                      ? 'bg-white text-[#9b1c1c] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Print & Export Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedVouchers.length === 0 || report.groups.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9b1c1c] hover:bg-[#7f1d1d] text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              disabled={selectedVouchers.length === 0 || report.groups.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#c85a11] hover:bg-[#a94a0d] text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <FileText className="w-4 h-4" />
              <span>ملف طباعة (HTML)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={selectedVouchers.length === 0 || report.groups.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>تصدير Excel (CSV)</span>
            </button>
          </div>
        </div>

        {/* Auxiliary filter row: search, size, brand */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center gap-2.5 flex-wrap">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={reportSearch}
              onChange={(e) => setReportSearch(e.target.value)}
              placeholder="بحث بلوحة المركبة، اسم السائق أو الرقم التسلسلي..."
              className="w-full pr-10 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-600 focus:bg-white"
            />
          </div>

          <select
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
            aria-label="تصفية حسب المقاس"
            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-600"
          >
            <option value="all">كل المقاسات</option>
            {report.availableSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>

          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            aria-label="تصفية حسب الماركة"
            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-600"
          >
            <option value="all">كل الماركات</option>
            {report.availableBrands.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>

          {hasAuxiliaryFilters && (
            <button
              type="button"
              onClick={resetAuxiliaryFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط</span>
            </button>
          )}

          {selectedVouchers.length > 0 && (
            <div className="mr-auto text-xs text-slate-500 tabular-nums">
              المعروض:{' '}
              <span className="font-bold text-slate-900">{report.grandTotalQty}</span> من أصل{' '}
              <span className="font-bold text-slate-900">{report.totalSourceTires}</span> إطار (
              {report.grandInstalledQty} مركّب · {report.grandStockQty} مخزن
              {report.grandScrapQty > 0 ? ` · ${report.grandScrapQty} تالف قبل التركيب` : ''})
            </div>
          )}
        </div>
      </div>

      {/* ============================================================ */}
      {/* A4 DOCUMENT PREVIEW & PRINT SHEET (EXACT REFERENCE DESIGN)   */}
      {/* ============================================================ */}
      {selectedVouchers.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center print:hidden">
          <Receipt className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-700">{copy.noInvoicesSelected}</p>
        </div>
      ) : report.groups.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center print:hidden">
          <Search className="w-9 h-9 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-700">{copy.noMatchingRows}</p>
          {hasAuxiliaryFilters && (
            <button
              type="button"
              onClick={resetAuxiliaryFilters}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
          <article
            dir={copy.dir}
            lang={lang}
            className="invoice-report-sheet max-w-[920px] min-w-[680px] mx-auto bg-white px-5 pt-4.5 pb-6 rounded-xl border border-slate-200 shadow-sm text-[#111827] text-[11px] leading-[1.45] [print-color-adjust:exact] [-webkit-print-color-adjust:exact] print:max-w-none print:min-w-0 print:mx-0 print:p-0 print:rounded-none print:border-none print:shadow-none"
          >
            {/* Top Peach Strip */}
            <div className="bg-[#f7c593] text-[#8b1e1e] px-3.5 py-2 flex items-center justify-between font-extrabold text-[13px] mb-1">
              <span>{storeName}</span>
              <span className="text-[11px] font-bold text-[#7c2d12] tabular-nums">
                {copy.editionLabel} {editionStr}
              </span>
            </div>

            {/* Dark Maroon Title Banner */}
            <div className="bg-[#9b1c1c] text-white text-center px-3.5 py-2.5">
              <h1 className="m-0 text-[15px] font-extrabold tracking-[0.01em] text-white">
                {copy.reportTitle}
              </h1>
              <div className="mt-0.5 text-[10.5px] text-[#fde8e8] font-medium tabular-nums">
                {copy.selectedInvoicesPrefix} {invoicesSummary || '—'}
                {dateRangeSummary ? `  ·  ${dateRangeSummary}` : ''}
              </div>
            </div>

            {/* Burnt Orange Column Header */}
            <table className="w-full border-collapse table-fixed tabular-nums">
              <thead>
                <tr>
                  <th
                    className={`w-[17%] bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] ${startTextClass}`}
                  >
                    {copy.colInvoice}
                  </th>
                  <th
                    className={`w-[17%] bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] ${startTextClass}`}
                  >
                    {copy.colVoucher}
                  </th>
                  <th className="w-[13%] bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] text-center">
                    {copy.colDate}
                  </th>
                  <th className="w-[10%] bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] text-center">
                    {copy.colQty}
                  </th>
                  <th
                    className={`w-[43%] bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] ${startTextClass}`}
                  >
                    {copy.colSerials}
                  </th>
                </tr>
              </thead>
            </table>

            {/* Level 1: Tire Size + Brand Groups */}
            {report.groups.map((group) => (
              <section key={group.key} className="mt-3.5">
                {/* Peach Tire Type Banner with Maroon Border */}
                <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[13px] px-3 py-1.5 mb-1.5 [break-after:avoid] [page-break-after:avoid]">
                  {copy.tireBannerPrefix} {group.size} — {group.brand}
                </div>

                {/* Level 2: Vehicle Subgroups -> Stock -> Pre-install Scrap */}
                {group.subgroups.map((sub) => {
                  const headerBgClass =
                    sub.kind === 'stock'
                      ? 'bg-[#fff7ed] text-[#9a3412] border-[#fdba74]'
                      : sub.kind === 'scrap'
                      ? 'bg-[#fef2f2] text-[#991b1b] border-[#fca5a5]'
                      : 'text-[#0f172a] border-[#cbd5e1]';

                  const subtotalLabel =
                    sub.kind === 'vehicle'
                      ? copy.vehicleSubtotalLabel
                      : sub.kind === 'stock'
                      ? copy.stockSubtotalLabel
                      : copy.scrapSubtotalLabel;

                  return (
                    <div
                      key={sub.key}
                      className="mb-1.5 [break-inside:avoid] [page-break-inside:avoid]"
                    >
                      {/* Subgroup Header */}
                      <div
                        className={`px-2 pt-[5px] pb-1 border-b font-extrabold text-[11.5px] flex items-baseline gap-2 flex-wrap ${headerBgClass}`}
                      >
                        {sub.kind === 'vehicle' ? (
                          <>
                            <span className="tabular-nums">{sub.plateNumber}</span>
                            {sub.driverName && (
                              <>
                                <span className="text-[#94a3b8] font-semibold">—</span>
                                <span className="text-[#334155] font-bold">{sub.driverName}</span>
                              </>
                            )}
                          </>
                        ) : (
                          <span>
                            {sub.kind === 'stock'
                              ? copy.stockSubgroupTitle
                              : copy.scrapSubgroupTitle}
                          </span>
                        )}
                      </div>

                      {/* Rows + Light Gray Subgroup Subtotal */}
                      <table className="w-full border-collapse table-fixed tabular-nums">
                        <tbody>
                          {sub.rows.map((row) => (
                            <tr key={row.key}>
                              <td
                                className={`w-[17%] px-2 py-[5px] text-[10.5px] text-[#1e293b] align-top border-b border-[#f1f5f9] ${startTextClass}`}
                              >
                                {row.invoiceNumber || '—'}
                              </td>
                              <td
                                className={`w-[17%] px-2 py-[5px] text-[10.5px] text-[#1e293b] align-top border-b border-[#f1f5f9] ${startTextClass}`}
                              >
                                {row.voucherNumber || '—'}
                              </td>
                              <td className="w-[13%] px-2 py-[5px] text-[10.5px] text-[#1e293b] align-top border-b border-[#f1f5f9] text-center">
                                {row.dateDisplay}
                              </td>
                              <td className="w-[10%] px-2 py-[5px] text-[10.5px] text-[#1e293b] align-top border-b border-[#f1f5f9] text-center font-bold">
                                {row.quantity}
                              </td>
                              <td
                                className={`w-[43%] px-2 py-[5px] text-[10.5px] text-[#1e293b] align-top border-b border-[#f1f5f9] break-words ${startTextClass}`}
                              >
                                {row.serialNumbers.join(copy.serialSeparator)}
                              </td>
                            </tr>
                          ))}

                          <tr className="bg-[#dfdfdf]">
                            <td
                              colSpan={3}
                              className={`bg-[#dfdfdf] text-[#0f172a] font-extrabold text-[10.5px] px-2 py-[5px] ${startTextClass}`}
                            >
                              {subtotalLabel}
                            </td>
                            <td className="bg-[#dfdfdf] text-[#0f172a] font-extrabold text-[10.5px] px-2 py-[5px] text-center">
                              {sub.totalQty}
                            </td>
                            <td className="bg-[#dfdfdf] px-2 py-[5px]" />
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  );
                })}

                {/* Darker Gray Tire-Type Group Total */}
                <table className="w-full border-collapse table-fixed tabular-nums mt-0.5 [break-inside:avoid] [page-break-inside:avoid]">
                  <tbody>
                    <tr className="bg-[#c4c4c4]">
                      <td
                        colSpan={3}
                        className={`w-[47%] bg-[#c4c4c4] text-[#0f172a] font-extrabold text-[11px] px-2 py-1.5 ${startTextClass}`}
                      >
                        {copy.groupTotalPrefix} — {group.size} — {group.brand}
                      </td>
                      <td className="w-[10%] bg-[#c4c4c4] text-[#0f172a] font-extrabold text-[11px] px-2 py-1.5 text-center">
                        {group.totalQty}
                      </td>
                      <td
                        className={`w-[43%] bg-[#c4c4c4] text-[#334155] font-bold text-[10px] px-2 py-1.5 ${endTextClass}`}
                      >
                        {formatBreakdownSummary(
                          group.installedQty,
                          group.stockQty,
                          group.scrapQty,
                          lang
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </section>
            ))}

            {/* Burnt Orange Grand Total Bar */}
            <table className="w-full border-collapse table-fixed tabular-nums mt-3.5 [break-inside:avoid] [page-break-inside:avoid]">
              <tbody>
                <tr className="bg-[#c85a11]">
                  <td
                    colSpan={3}
                    className={`w-[47%] bg-[#c85a11] text-white font-extrabold text-[12.5px] px-2.5 py-2 ${startTextClass}`}
                  >
                    {copy.grandTotalLabel}
                  </td>
                  <td className="w-[10%] bg-[#c85a11] text-white font-extrabold text-[12.5px] px-2.5 py-2 text-center">
                    {report.grandTotalQty}
                  </td>
                  <td
                    className={`w-[43%] bg-[#c85a11] text-[#fff7ed] font-bold text-[11px] px-2.5 py-2 ${endTextClass}`}
                  >
                    {formatBreakdownSummary(
                      report.grandInstalledQty,
                      report.grandStockQty,
                      report.grandScrapQty,
                      lang
                    )}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Document Footer */}
            <div className="mt-4 pt-2 border-t border-[#e2e8f0] flex items-center justify-between gap-4 text-[9.5px] text-[#64748b] tabular-nums">
              <span>
                {storeName} — {copy.footerSystemTitle}
              </span>
              <span>
                {copy.footerPreparedBy} {preparedBy} · {editionStr}
              </span>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
