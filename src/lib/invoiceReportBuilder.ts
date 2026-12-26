import { format, isValid } from 'date-fns';
import { Driver, ReceivingVoucher, Tire, TireLog, Vehicle } from '../types';

export type InvoiceReportLanguage = 'ar' | 'en';
export type InvoiceStatusScope = 'all' | 'installed' | 'stock';
export type InvoiceSubgroupKind = 'vehicle' | 'stock' | 'scrap';

export interface InvoiceReportRow {
  key: string;
  voucherId: string;
  invoiceNumber: string; // empty string if missing (displayed as —)
  voucherNumber: string;
  dateDisplay: string; // DD/MM/YYYY
  dateMs: number;
  quantity: number;
  serialNumbers: string[];
}

export interface InvoiceReportSubgroup {
  key: string;
  kind: InvoiceSubgroupKind;
  vehicleId?: string;
  plateNumber: string;
  driverName: string; // strictly blank '' if none
  rows: InvoiceReportRow[];
  totalQty: number;
}

export interface InvoiceReportTireGroup {
  key: string;
  size: string;
  brand: string;
  subgroups: InvoiceReportSubgroup[];
  totalQty: number;
  installedQty: number;
  stockQty: number;
  scrapQty: number;
}

export interface InvoiceDistributionReportData {
  selectedVoucherCount: number;
  selectedInvoiceLabels: string[];
  minDateDisplay: string | null;
  maxDateDisplay: string | null;
  groups: InvoiceReportTireGroup[];
  grandTotalQty: number;
  grandInstalledQty: number;
  grandStockQty: number;
  grandScrapQty: number;
  totalSourceTires: number;
  availableSizes: string[];
  availableBrands: string[];
}

export interface InvoiceReportFilterOptions {
  statusScope?: InvoiceStatusScope;
  sizeFilter?: string;
  brandFilter?: string;
  searchQuery?: string;
}

export interface InvoiceReportRenderOptions {
  lang: InvoiceReportLanguage;
  storeName: string;
  preparedBy: string;
  editionDate?: Date;
}

interface ResolvedVoucherTire {
  tireKey: string;
  tireId: string;
  serialNumber: string;
  size: string;
  brand: string;
  voucherId: string;
  invoiceNumber: string;
  voucherNumber: string;
  supplierName: string;
  receivedDate: string;
  kind: InvoiceSubgroupKind;
  vehicleId?: string;
  plateNumber: string;
  driverName: string;
  eventDateRaw: string;
  dateDisplay: string;
  dateMs: number;
}

const INVALID_DRIVER_PLACEHOLDERS = new Set([
  '-',
  '—',
  '--',
  'n/a',
  'none',
  'unknown',
  'غير معروف',
  'غير مسجل',
  'غير معين',
  'غير محدد',
  'بدون سائق',
]);

function sanitizeDriverName(raw?: string | null): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  if (INVALID_DRIVER_PLACEHOLDERS.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

function parseTimestampMs(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Handle YYYY-MM-DD as local midnight to avoid UTC off-by-one shifts
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const d = new Date(
      Number(dateOnlyMatch[1]),
      Number(dateOnlyMatch[2]) - 1,
      Number(dateOnlyMatch[3]),
      12,
      0,
      0,
      0
    );
    return isValid(d) ? d.getTime() : null;
  }

  const d = new Date(trimmed);
  return isValid(d) ? d.getTime() : null;
}

export function formatDayMonthYear(raw?: string | null): { display: string; ms: number } {
  const ms = parseTimestampMs(raw);
  if (ms === null) {
    return { display: '—', ms: 0 };
  }
  return {
    display: format(new Date(ms), 'dd/MM/yyyy'),
    ms,
  };
}

function naturalCompare(a: string, b: string): number {
  const cleanA = a.replace(/^[ـ\s]+/, '');
  const cleanB = b.replace(/^[ـ\s]+/, '');
  return cleanA.localeCompare(cleanB, undefined, { numeric: true, sensitivity: 'base' });
}

export function getInvoiceReportCopy(lang: InvoiceReportLanguage) {
  if (lang === 'en') {
    return {
      dir: 'ltr' as const,
      editionLabel: 'Edition :',
      reportTitle: 'Invoice Tire Distribution Report (First Installation & Stock)',
      selectedInvoicesPrefix: 'Selected Invoices:',
      dateRangeFromTo: (from: string, to: string) =>
        from === to ? from : `From ${from} to ${to}`,
      colInvoice: 'Invoice No.',
      colVoucher: 'Voucher No.',
      colDate: 'Date',
      colQty: 'Qty',
      colSerials: 'Serial Numbers',
      tireBannerPrefix: 'TIRE',
      stockSubgroupTitle: 'IN STOCK (Not Installed Yet)',
      scrapSubgroupTitle: 'SCRAPPED FROM STOCK (Before Install)',
      vehicleSubtotalLabel: 'Vehicle Subtotal',
      stockSubtotalLabel: 'Remaining in Stock Subtotal',
      scrapSubtotalLabel: 'Scrapped Before Install Subtotal',
      groupTotalPrefix: 'Item Total',
      grandTotalLabel: 'GRAND TOTAL :',
      breakdownInstalled: 'Installed (1st Time)',
      breakdownStock: 'In Stock',
      breakdownScrap: 'Scrapped (Pre-Install)',
      serialSeparator: ', ',
      footerSystemTitle: 'Truck Tire Workshop Management System',
      footerPreparedBy: 'Prepared by:',
      noInvoicesSelected: 'Select one or more invoices/vouchers to display the distribution report.',
      noMatchingRows: 'No tires match the active filters.',
      csvSheetTitle: 'Invoice Tire Distribution Report',
      csvColTireType: 'Tire Type (Size — Brand)',
      csvColCategory: 'Assignment (Vehicle / Stock)',
      csvColDriver: 'Driver',
      csvColStatus: 'Category',
      csvStatusInstalled: 'Installed (1st Time)',
      csvStatusStock: 'In Stock',
      csvStatusScrap: 'Scrapped Before Install',
    };
  }

  return {
    dir: 'rtl' as const,
    editionLabel: 'تاريخ الإصدار :',
    reportTitle: 'تقرير توزيع إطارات الفواتير (أول تركيب والمخزن)',
    selectedInvoicesPrefix: 'الفواتير المختارة:',
    dateRangeFromTo: (from: string, to: string) =>
      from === to ? from : `من ${from} إلى ${to}`,
    colInvoice: 'رقم الفاتورة',
    colVoucher: 'رقم الوصل',
    colDate: 'التاريخ',
    colQty: 'الكمية',
    colSerials: 'الأرقام التسلسلية',
    tireBannerPrefix: 'إطار',
    stockSubgroupTitle: 'في المخزن (لم تُركّب بعد)',
    scrapSubgroupTitle: 'تالف من المخزن (قبل التركيب)',
    vehicleSubtotalLabel: 'مجموع المركبة',
    stockSubtotalLabel: 'مجموع المتبقي في المخزن',
    scrapSubtotalLabel: 'مجموع التالف قبل التركيب',
    groupTotalPrefix: 'مجموع الصنف',
    grandTotalLabel: 'المجموع العام :',
    breakdownInstalled: 'مركّبة أول مرة',
    breakdownStock: 'بالمخزن',
    breakdownScrap: 'تالف قبل التركيب',
    serialSeparator: ' ، ',
    footerSystemTitle: 'نظام إدارة ورشة إطارات الشاحنات',
    footerPreparedBy: 'أُعد بواسطة:',
    noInvoicesSelected: 'اختر فاتورة واحدة أو عدة فواتير لعرض تقرير توزيع الإطارات.',
    noMatchingRows: 'لا توجد إطارات مطابقة للفلاتر المختارة.',
    csvSheetTitle: 'تقرير توزيع إطارات الفواتير',
    csvColTireType: 'الصنف (المقاس — الماركة)',
    csvColCategory: 'المركبة / المخزن',
    csvColDriver: 'السائق',
    csvColStatus: 'الحالة',
    csvStatusInstalled: 'مركّبة أول مرة',
    csvStatusStock: 'في المخزن',
    csvStatusScrap: 'تالف قبل التركيب',
  };
}

export function formatBreakdownSummary(
  installedQty: number,
  stockQty: number,
  scrapQty: number,
  lang: InvoiceReportLanguage
): string {
  const copy = getInvoiceReportCopy(lang);
  const parts: string[] = [];
  if (installedQty > 0) {
    parts.push(`${copy.breakdownInstalled}: ${installedQty}`);
  }
  if (stockQty > 0) {
    parts.push(`${copy.breakdownStock}: ${stockQty}`);
  }
  if (scrapQty > 0) {
    parts.push(`${copy.breakdownScrap}: ${scrapQty}`);
  }
  if (parts.length === 0) {
    parts.push(`${copy.breakdownInstalled}: 0`);
  }
  return parts.join('  ·  ');
}

export function buildInvoiceDistributionReport(params: {
  selectedVouchers: ReceivingVoucher[];
  tires: Tire[];
  logs: TireLog[];
  vehicles: Vehicle[];
  drivers: Driver[];
  filters?: InvoiceReportFilterOptions;
}): InvoiceDistributionReportData {
  const { selectedVouchers, tires, logs, vehicles, drivers, filters = {} } = params;
  const {
    statusScope = 'all',
    sizeFilter = 'all',
    brandFilter = 'all',
    searchQuery = '',
  } = filters;

  if (selectedVouchers.length === 0) {
    return {
      selectedVoucherCount: 0,
      selectedInvoiceLabels: [],
      minDateDisplay: null,
      maxDateDisplay: null,
      groups: [],
      grandTotalQty: 0,
      grandInstalledQty: 0,
      grandStockQty: 0,
      grandScrapQty: 0,
      totalSourceTires: 0,
      availableSizes: [],
      availableBrands: [],
    };
  }

  // Lookup maps
  const tiresById = new Map<string, Tire>();
  const tiresBySerial = new Map<string, Tire>();
  for (const t of tires) {
    if (t.id) tiresById.set(t.id, t);
    const sKey = (t.serialNumber || '').trim().toLowerCase();
    if (sKey && !tiresBySerial.has(sKey)) {
      tiresBySerial.set(sKey, t);
    }
  }

  const vehiclesById = new Map<string, Vehicle>();
  for (const v of vehicles) {
    if (v.id) vehiclesById.set(v.id, v);
  }

  const driversById = new Map<string, Driver>();
  for (const d of drivers) {
    if (d.id) driversById.set(d.id, d);
  }

  // Build chronological first installation (install or rotate with vehicleId) and earliest scrap maps
  const sortedLogs = [...logs].sort((a, b) => {
    const msA = parseTimestampMs(a.timestamp) ?? Number.MAX_SAFE_INTEGER;
    const msB = parseTimestampMs(b.timestamp) ?? Number.MAX_SAFE_INTEGER;
    if (msA !== msB) return msA - msB;
    return (a.id || '').localeCompare(b.id || '');
  });

  const firstInstallByTireId = new Map<string, TireLog>();
  const firstInstallBySerial = new Map<string, TireLog>();
  const firstScrapByTireId = new Map<string, TireLog>();
  const firstScrapBySerial = new Map<string, TireLog>();

  for (const log of sortedLogs) {
    const tireId = (log.tireId || '').trim();
    const serialLower = (log.tireSerialNumber || '').trim().toLowerCase();

    if ((log.action === 'install' || log.action === 'rotate') && (log.vehicleId || '').trim()) {
      if (tireId && !firstInstallByTireId.has(tireId)) {
        firstInstallByTireId.set(tireId, log);
      }
      if (serialLower && !firstInstallBySerial.has(serialLower)) {
        firstInstallBySerial.set(serialLower, log);
      }
    }

    if (log.action === 'scrap') {
      if (tireId && !firstScrapByTireId.has(tireId)) {
        firstScrapByTireId.set(tireId, log);
      }
      if (serialLower && !firstScrapBySerial.has(serialLower)) {
        firstScrapBySerial.set(serialLower, log);
      }
    }
  }

  // Gather all unique tires across selected vouchers
  const vouchersById = new Map<string, ReceivingVoucher>();
  for (const v of selectedVouchers) {
    vouchersById.set(v.id, v);
  }

  const seenTireKeys = new Set<string>();
  const resolvedTires: ResolvedVoucherTire[] = [];

  const registerTireFromVoucher = (
    voucher: ReceivingVoucher,
    source: {
      tireId: string;
      serialNumber: string;
      size: string;
      brand: string;
      fallbackStatus?: 'mounted' | 'stock' | 'scrap' | null;
      fallbackVehicleId?: string | null;
    }
  ) => {
    const liveTire =
      (source.tireId ? tiresById.get(source.tireId) : undefined) ||
      (source.serialNumber
        ? tiresBySerial.get(source.serialNumber.trim().toLowerCase())
        : undefined);

    const effectiveTireId = liveTire?.id || source.tireId || '';
    const effectiveSerial = (liveTire?.serialNumber || source.serialNumber || '').trim();
    const dedupeKey = effectiveTireId
      ? `id:${effectiveTireId}`
      : `sn:${effectiveSerial.toLowerCase()}:${voucher.id}`;

    if (seenTireKeys.has(dedupeKey)) return;
    seenTireKeys.add(dedupeKey);

    const serialLower = effectiveSerial.toLowerCase();
    const size = (liveTire?.size || source.size || 'غير محدد').trim() || 'غير محدد';
    const brand = (liveTire?.brand || source.brand || 'غير محدد').trim() || 'غير محدد';
    const invoiceNumber = (voucher.invoiceNumber || '').trim();
    const voucherNumber = (voucher.voucherNumber || '').trim();

    // Determine FIRST installation strictly (positive attribution only, never negative rows)
    const firstInstallLog =
      (effectiveTireId ? firstInstallByTireId.get(effectiveTireId) : undefined) ||
      (serialLower ? firstInstallBySerial.get(serialLower) : undefined);

    let kind: InvoiceSubgroupKind = 'stock';
    let vehicleId: string | undefined;
    let plateNumber = '';
    let driverName = '';
    let eventDateRaw = voucher.receivedDate || liveTire?.createdAt || liveTire?.created_at || '';

    if (firstInstallLog && (firstInstallLog.vehicleId || '').trim()) {
      kind = 'vehicle';
      vehicleId = firstInstallLog.vehicleId.trim();
      const vehicle = vehiclesById.get(vehicleId);
      plateNumber = (vehicle?.plateNumber || '').trim() || vehicleId;

      // Driver priority: log.driverName -> driversById[log.driverId] -> driversById[vehicle.driverId] -> ''
      const fromLogName = sanitizeDriverName(firstInstallLog.driverName);
      const fromLogId = firstInstallLog.driverId
        ? sanitizeDriverName(driversById.get(firstInstallLog.driverId)?.name)
        : '';
      const fromVehicleDriver = vehicle?.driverId
        ? sanitizeDriverName(driversById.get(vehicle.driverId)?.name)
        : '';

      driverName = fromLogName || fromLogId || fromVehicleDriver || '';
      eventDateRaw = firstInstallLog.timestamp || voucher.receivedDate || '';
    } else {
      const currentStatus = liveTire?.status || source.fallbackStatus || 'stock';
      const currentVehicleId = (liveTire?.currentVehicleId || source.fallbackVehicleId || '').trim();

      if (currentStatus === 'mounted' && currentVehicleId) {
        // Fallback when tire is mounted on a vehicle without an install/rotate log record
        kind = 'vehicle';
        vehicleId = currentVehicleId;
        const vehicle = vehiclesById.get(currentVehicleId);
        plateNumber = (vehicle?.plateNumber || '').trim() || currentVehicleId;
        driverName = vehicle?.driverId
          ? sanitizeDriverName(driversById.get(vehicle.driverId)?.name)
          : '';
        eventDateRaw = liveTire?.createdAt || liveTire?.created_at || voucher.receivedDate || '';
      } else if (currentStatus === 'scrap') {
        // Scrapped directly from stock before ever being installed
        kind = 'scrap';
        const firstScrapLog =
          (effectiveTireId ? firstScrapByTireId.get(effectiveTireId) : undefined) ||
          (serialLower ? firstScrapBySerial.get(serialLower) : undefined);
        eventDateRaw =
          liveTire?.scrappedAt || firstScrapLog?.timestamp || voucher.receivedDate || '';
      } else {
        kind = 'stock';
        eventDateRaw = voucher.receivedDate || liveTire?.createdAt || liveTire?.created_at || '';
      }
    }

    const parsedDate = formatDayMonthYear(eventDateRaw);

    resolvedTires.push({
      tireKey: dedupeKey,
      tireId: effectiveTireId,
      serialNumber: effectiveSerial || '—',
      size,
      brand,
      voucherId: voucher.id,
      invoiceNumber,
      voucherNumber,
      supplierName: (voucher.supplierName || '').trim(),
      receivedDate: voucher.receivedDate || '',
      kind,
      vehicleId,
      plateNumber,
      driverName,
      eventDateRaw,
      dateDisplay: parsedDate.display,
      dateMs: parsedDate.ms,
    });
  };

  for (const voucher of selectedVouchers) {
    const items = voucher.items || [];
    for (const item of items) {
      registerTireFromVoucher(voucher, {
        tireId: item.tireId || '',
        serialNumber: item.serialNumber || '',
        size: item.size || '',
        brand: item.brand || '',
        fallbackStatus: item.currentStatus,
        fallbackVehicleId: item.currentVehicleId,
      });
    }
  }

  // Fallback pass: include any tires directly linked via tire.receivingVoucherId not listed in items
  for (const tire of tires) {
    if (!tire.receivingVoucherId) continue;
    const voucher = vouchersById.get(tire.receivingVoucherId);
    if (!voucher) continue;
    registerTireFromVoucher(voucher, {
      tireId: tire.id,
      serialNumber: tire.serialNumber,
      size: tire.size,
      brand: tire.brand,
      fallbackStatus: tire.status,
      fallbackVehicleId: tire.currentVehicleId,
    });
  }

  // Collect stable size & brand filter options from all tires in selected vouchers
  const sizeSet = new Set<string>();
  const brandSet = new Set<string>();
  for (const rt of resolvedTires) {
    if (rt.size) sizeSet.add(rt.size);
    if (rt.brand) brandSet.add(rt.brand);
  }
  const availableSizes = Array.from(sizeSet).sort(naturalCompare);
  const availableBrands = Array.from(brandSet).sort(naturalCompare);

  // Apply auxiliary filters
  const q = searchQuery.trim().toLowerCase();
  const filteredTires = resolvedTires.filter((rt) => {
    if (statusScope === 'installed' && rt.kind !== 'vehicle') return false;
    if (statusScope === 'stock' && rt.kind !== 'stock') return false;
    if (sizeFilter !== 'all' && rt.size !== sizeFilter) return false;
    if (brandFilter !== 'all' && rt.brand !== brandFilter) return false;
    if (q) {
      const haystack = [
        rt.plateNumber,
        rt.driverName,
        rt.serialNumber,
        rt.invoiceNumber,
        rt.voucherNumber,
        rt.supplierName,
        rt.size,
        rt.brand,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  // Hierarchical grouping: Level 1 (Size + Brand) -> Level 2 (Vehicle / Stock / Scrap) -> Merged Rows
  interface GroupAccumulator {
    key: string;
    size: string;
    brand: string;
    subgroups: Map<
      string,
      {
        key: string;
        kind: InvoiceSubgroupKind;
        vehicleId?: string;
        plateNumber: string;
        driverName: string;
        rows: Map<string, InvoiceReportRow>;
      }
    >;
  }

  const groupMap = new Map<string, GroupAccumulator>();
  let minDateMs = Number.MAX_SAFE_INTEGER;
  let maxDateMs = -1;

  for (const rt of filteredTires) {
    if (rt.dateMs > 0) {
      if (rt.dateMs < minDateMs) minDateMs = rt.dateMs;
      if (rt.dateMs > maxDateMs) maxDateMs = rt.dateMs;
    }

    const groupKey = `${rt.size.toLowerCase()}|||${rt.brand.toLowerCase()}`;
    let groupAcc = groupMap.get(groupKey);
    if (!groupAcc) {
      groupAcc = {
        key: groupKey,
        size: rt.size,
        brand: rt.brand,
        subgroups: new Map(),
      };
      groupMap.set(groupKey, groupAcc);
    }

    const subgroupKey =
      rt.kind === 'vehicle'
        ? `vehicle:${rt.vehicleId || rt.plateNumber}`
        : rt.kind === 'stock'
        ? '__stock__'
        : '__scrap__';

    let subAcc = groupAcc.subgroups.get(subgroupKey);
    if (!subAcc) {
      subAcc = {
        key: subgroupKey,
        kind: rt.kind,
        vehicleId: rt.vehicleId,
        plateNumber: rt.plateNumber,
        driverName: rt.driverName,
        rows: new Map(),
      };
      groupAcc.subgroups.set(subgroupKey, subAcc);
    } else if (!subAcc.driverName && rt.driverName) {
      // Preserve driver name if an earlier entry lacked it
      subAcc.driverName = rt.driverName;
    }

    // Merge tires from same invoice/voucher on the same day into one row
    const rowKey = `${rt.voucherId}|||${rt.invoiceNumber}|||${rt.voucherNumber}|||${rt.dateDisplay}`;
    let rowAcc = subAcc.rows.get(rowKey);
    if (!rowAcc) {
      rowAcc = {
        key: rowKey,
        voucherId: rt.voucherId,
        invoiceNumber: rt.invoiceNumber,
        voucherNumber: rt.voucherNumber,
        dateDisplay: rt.dateDisplay,
        dateMs: rt.dateMs,
        quantity: 0,
        serialNumbers: [],
      };
      subAcc.rows.set(rowKey, rowAcc);
    }
    rowAcc.serialNumbers.push(rt.serialNumber);
    rowAcc.quantity = rowAcc.serialNumbers.length;
  }

  // Finalize sorted groups, subgroups, rows, and totals
  let grandTotalQty = 0;
  let grandInstalledQty = 0;
  let grandStockQty = 0;
  let grandScrapQty = 0;

  const groups: InvoiceReportTireGroup[] = Array.from(groupMap.values())
    .sort((a, b) => {
      const sizeCmp = naturalCompare(a.size, b.size);
      if (sizeCmp !== 0) return sizeCmp;
      return naturalCompare(a.brand, b.brand);
    })
    .map((groupAcc) => {
      let groupInstalledQty = 0;
      let groupStockQty = 0;
      let groupScrapQty = 0;

      const kindOrder: Record<InvoiceSubgroupKind, number> = {
        vehicle: 0,
        stock: 1,
        scrap: 2,
      };

      const subgroups: InvoiceReportSubgroup[] = Array.from(groupAcc.subgroups.values())
        .sort((a, b) => {
          if (kindOrder[a.kind] !== kindOrder[b.kind]) {
            return kindOrder[a.kind] - kindOrder[b.kind];
          }
          return naturalCompare(a.plateNumber, b.plateNumber);
        })
        .map((subAcc) => {
          const rows = Array.from(subAcc.rows.values())
            .map((row) => ({
              ...row,
              serialNumbers: [...row.serialNumbers].sort(naturalCompare),
            }))
            .sort((a, b) => {
              if (a.dateMs !== b.dateMs) return a.dateMs - b.dateMs;
              const vCmp = naturalCompare(a.voucherNumber, b.voucherNumber);
              if (vCmp !== 0) return vCmp;
              return naturalCompare(a.invoiceNumber, b.invoiceNumber);
            });

          const totalQty = rows.reduce((sum, r) => sum + r.quantity, 0);
          if (subAcc.kind === 'vehicle') groupInstalledQty += totalQty;
          else if (subAcc.kind === 'stock') groupStockQty += totalQty;
          else groupScrapQty += totalQty;

          return {
            key: subAcc.key,
            kind: subAcc.kind,
            vehicleId: subAcc.vehicleId,
            plateNumber: subAcc.plateNumber,
            driverName: subAcc.driverName,
            rows,
            totalQty,
          };
        });

      const groupTotalQty = groupInstalledQty + groupStockQty + groupScrapQty;
      grandInstalledQty += groupInstalledQty;
      grandStockQty += groupStockQty;
      grandScrapQty += groupScrapQty;
      grandTotalQty += groupTotalQty;

      return {
        key: groupAcc.key,
        size: groupAcc.size,
        brand: groupAcc.brand,
        subgroups,
        totalQty: groupTotalQty,
        installedQty: groupInstalledQty,
        stockQty: groupStockQty,
        scrapQty: groupScrapQty,
      };
    });

  // Selected invoices label (prefer invoiceNumber, fallback to voucherNumber)
  const selectedInvoiceLabels = selectedVouchers.map(
    (v) => (v.invoiceNumber || '').trim() || (v.voucherNumber || '').trim() || v.id
  );

  // Fallback date range to selected vouchers' receivedDate if filtered rows have no valid dates
  if (maxDateMs < 0) {
    for (const v of selectedVouchers) {
      const ms = parseTimestampMs(v.receivedDate);
      if (ms !== null) {
        if (ms < minDateMs) minDateMs = ms;
        if (ms > maxDateMs) maxDateMs = ms;
      }
    }
  }

  const minDateDisplay =
    minDateMs < Number.MAX_SAFE_INTEGER ? format(new Date(minDateMs), 'dd/MM/yyyy') : null;
  const maxDateDisplay = maxDateMs >= 0 ? format(new Date(maxDateMs), 'dd/MM/yyyy') : null;

  return {
    selectedVoucherCount: selectedVouchers.length,
    selectedInvoiceLabels,
    minDateDisplay,
    maxDateDisplay,
    groups,
    grandTotalQty,
    grandInstalledQty,
    grandStockQty,
    grandScrapQty,
    totalSourceTires: resolvedTires.length,
    availableSizes,
    availableBrands,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function generateInvoiceDistributionHtml(
  report: InvoiceDistributionReportData,
  options: InvoiceReportRenderOptions
): string {
  const { lang, storeName, preparedBy, editionDate = new Date() } = options;
  const copy = getInvoiceReportCopy(lang);
  const isRtl = lang === 'ar';
  const startAlign = isRtl ? 'right' : 'left';
  const endAlign = isRtl ? 'left' : 'right';
  const editionStr = format(editionDate, 'dd/MM/yyyy');

  const invoicesSummary = report.selectedInvoiceLabels.join(isRtl ? ' ، ' : ', ');
  const dateRangeSummary =
    report.minDateDisplay && report.maxDateDisplay
      ? copy.dateRangeFromTo(report.minDateDisplay, report.maxDateDisplay)
      : '';
  const subtitleHtml = [
    `${escapeHtml(copy.selectedInvoicesPrefix)} ${escapeHtml(invoicesSummary || '—')}`,
    dateRangeSummary ? escapeHtml(dateRangeSummary) : '',
  ]
    .filter(Boolean)
    .join(' &nbsp;·&nbsp; ');

  const pageNumberRule = isRtl
    ? `@bottom-right {
        content: "صفحة " counter(page) " من " counter(pages);
        font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
        font-size: 9pt;
        color: #475569;
      }`
    : `@bottom-left {
        content: "Page " counter(page) " of " counter(pages);
        font-family: "Inter", "Segoe UI", Tahoma, Arial, sans-serif;
        font-size: 9pt;
        color: #475569;
      }`;

  const groupsHtml = report.groups
    .map((group) => {
      const subgroupsHtml = group.subgroups
        .map((sub) => {
          const extraClass =
            sub.kind === 'stock'
              ? 'subgroup-stock'
              : sub.kind === 'scrap'
              ? 'subgroup-scrap'
              : '';

          const headerContent =
            sub.kind === 'vehicle'
              ? `<span class="plate-label">${escapeHtml(sub.plateNumber)}</span>${
                  sub.driverName
                    ? `\n                <span class="driver-sep">—</span><span class="driver-name">${escapeHtml(
                        sub.driverName
                      )}</span>`
                    : ''
                }`
              : `<span class="plate-label">${escapeHtml(
                  sub.kind === 'stock' ? copy.stockSubgroupTitle : copy.scrapSubgroupTitle
                )}</span>`;

          const subtotalLabel =
            sub.kind === 'vehicle'
              ? copy.vehicleSubtotalLabel
              : sub.kind === 'stock'
              ? copy.stockSubtotalLabel
              : copy.scrapSubtotalLabel;

          const rowsHtml = sub.rows
            .map(
              (row) => `
              <tr>
                <td class="col-inv">${escapeHtml(row.invoiceNumber || '—')}</td>
                <td class="col-vch">${escapeHtml(row.voucherNumber || '—')}</td>
                <td class="col-date">${escapeHtml(row.dateDisplay)}</td>
                <td class="col-qty">${row.quantity}</td>
                <td class="col-serials">${escapeHtml(
                  row.serialNumbers.join(copy.serialSeparator)
                )}</td>
              </tr>`
            )
            .join('');

          return `
            <div class="subgroup ${extraClass}">
              <div class="subgroup-header">
                ${headerContent}
              </div>
              <table class="data-table">
                <tbody>
                  ${rowsHtml}
                  <tr class="subtotal-row">
                    <td class="col-inv" colspan="3">${escapeHtml(subtotalLabel)}</td>
                    <td class="col-qty">${sub.totalQty}</td>
                    <td class="col-serials"></td>
                  </tr>
                </tbody>
              </table>
            </div>`;
        })
        .join('');

      const groupBreakdown = formatBreakdownSummary(
        group.installedQty,
        group.stockQty,
        group.scrapQty,
        lang
      );

      return `
        <section class="tire-group">
          <div class="tire-banner">
            ${escapeHtml(copy.tireBannerPrefix)} ${escapeHtml(group.size)} — ${escapeHtml(
              group.brand
            )}
          </div>
          ${subgroupsHtml}
          <table class="data-table group-total-table">
            <tbody>
              <tr class="group-total-row">
                <td class="col-inv" colspan="3">${escapeHtml(copy.groupTotalPrefix)} — ${escapeHtml(
                  group.size
                )} — ${escapeHtml(group.brand)}</td>
                <td class="col-qty">${group.totalQty}</td>
                <td class="col-serials group-breakdown">${escapeHtml(groupBreakdown)}</td>
              </tr>
            </tbody>
          </table>
        </section>`;
    })
    .join('');

  const grandBreakdown = formatBreakdownSummary(
    report.grandInstalledQty,
    report.grandStockQty,
    report.grandScrapQty,
    lang
  );

  return `<!doctype html>
<html lang="${lang}" dir="${copy.dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(copy.reportTitle)} - ${escapeHtml(storeName)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 10mm 14mm 10mm;
      ${pageNumberRule}
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: ${
        isRtl
          ? '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif'
          : '"Inter", "Segoe UI", Tahoma, Arial, sans-serif'
      };
      background: #f1f5f9;
      color: #111827;
      margin: 0;
      padding: 20px;
      font-size: 11px;
      line-height: 1.45;
    }
    .sheet {
      max-width: 900px;
      margin: 0 auto;
      background: #ffffff;
      padding: 18px 20px 24px;
      box-shadow: 0 2px 12px rgba(15, 23, 42, 0.08);
    }
    .top-strip {
      background: #f7c593;
      color: #8b1e1e;
      padding: 8px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 800;
      font-size: 13px;
      margin-bottom: 4px;
    }
    .top-edition {
      font-size: 11px;
      font-weight: 700;
      color: #7c2d12;
      font-variant-numeric: tabular-nums;
    }
    .title-banner {
      background: #9b1c1c;
      color: #ffffff;
      text-align: center;
      padding: 9px 14px;
    }
    .title-banner h1 {
      margin: 0;
      font-size: 15px;
      font-weight: 800;
      letter-spacing: 0.01em;
    }
    .title-sub {
      margin-top: 3px;
      font-size: 10.5px;
      color: #fde8e8;
      font-weight: 500;
    }
    .col-header-table, .data-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-variant-numeric: tabular-nums;
    }
    .col-header-table th {
      background: #c85a11;
      color: #ffffff;
      font-weight: 700;
      font-size: 11px;
      padding: 7px 8px;
      text-align: ${startAlign};
      border: none;
    }
    .col-inv { width: 17%; text-align: ${startAlign}; }
    .col-vch { width: 17%; text-align: ${startAlign}; }
    .col-date { width: 13%; text-align: center; }
    .col-qty { width: 10%; text-align: center; font-weight: 700; }
    .col-serials { width: 43%; text-align: ${startAlign}; word-break: break-word; }
    .col-header-table th.col-date,
    .col-header-table th.col-qty { text-align: center; }

    .tire-group {
      margin-top: 14px;
    }
    .tire-banner {
      background: #f9cfa6;
      border: 1.5px solid #9b1c1c;
      color: #7f1d1d;
      font-weight: 800;
      font-size: 13px;
      padding: 6px 12px;
      margin-bottom: 6px;
      break-after: avoid;
      page-break-after: avoid;
    }
    .subgroup {
      margin-bottom: 6px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .subgroup-header {
      padding: 5px 8px 4px;
      border-bottom: 1px solid #cbd5e1;
      font-weight: 800;
      font-size: 11.5px;
      color: #0f172a;
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }
    .subgroup-stock .subgroup-header {
      background: #fff7ed;
      color: #9a3412;
      border-bottom-color: #fdba74;
    }
    .subgroup-scrap .subgroup-header {
      background: #fef2f2;
      color: #991b1b;
      border-bottom-color: #fca5a5;
    }
    .driver-sep {
      color: #94a3b8;
      font-weight: 600;
    }
    .driver-name {
      color: #334155;
      font-weight: 700;
    }
    .data-table td {
      padding: 5px 8px;
      font-size: 10.5px;
      color: #1e293b;
      vertical-align: top;
      border-bottom: 1px solid #f1f5f9;
    }
    .subtotal-row td {
      background: #dfdfdf;
      color: #0f172a;
      font-weight: 800;
      padding: 5px 8px;
      border-bottom: none;
    }
    .group-total-table {
      margin-top: 2px;
    }
    .group-total-row td {
      background: #c4c4c4;
      color: #0f172a;
      font-weight: 800;
      font-size: 11px;
      padding: 6px 8px;
      border-bottom: none;
    }
    .group-breakdown {
      font-size: 10px;
      font-weight: 700;
      color: #334155;
      text-align: ${endAlign};
    }
    .grand-total-table {
      margin-top: 14px;
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .grand-total-table td {
      background: #c85a11;
      color: #ffffff;
      font-weight: 800;
      font-size: 12.5px;
      padding: 8px 10px;
    }
    .grand-breakdown {
      text-align: ${endAlign};
      font-size: 11px;
      font-weight: 700;
      color: #fff7ed;
    }
    .doc-footer {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { max-width: none; padding: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top-strip">
      <span>${escapeHtml(storeName)}</span>
      <span class="top-edition">${escapeHtml(copy.editionLabel)} ${escapeHtml(editionStr)}</span>
    </div>

    <div class="title-banner">
      <h1>${escapeHtml(copy.reportTitle)}</h1>
      <div class="title-sub">
        ${subtitleHtml}
      </div>
    </div>

    <table class="col-header-table">
      <thead>
        <tr>
          <th class="col-inv">${escapeHtml(copy.colInvoice)}</th>
          <th class="col-vch">${escapeHtml(copy.colVoucher)}</th>
          <th class="col-date">${escapeHtml(copy.colDate)}</th>
          <th class="col-qty">${escapeHtml(copy.colQty)}</th>
          <th class="col-serials">${escapeHtml(copy.colSerials)}</th>
        </tr>
      </thead>
    </table>

    ${groupsHtml}

    <table class="grand-total-table">
      <tbody>
        <tr>
          <td class="col-inv" colspan="3">${escapeHtml(copy.grandTotalLabel)}</td>
          <td class="col-qty">${report.grandTotalQty}</td>
          <td class="col-serials grand-breakdown">${escapeHtml(grandBreakdown)}</td>
        </tr>
      </tbody>
    </table>

    <div class="doc-footer">
      <span>${escapeHtml(storeName)} — ${escapeHtml(copy.footerSystemTitle)}</span>
      <span>${escapeHtml(copy.footerPreparedBy)} ${escapeHtml(preparedBy)} · ${escapeHtml(
        editionStr
      )}</span>
    </div>
  </div>
</body>
</html>`;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateInvoiceDistributionCsv(
  report: InvoiceDistributionReportData,
  options: InvoiceReportRenderOptions
): string {
  const { lang, storeName, preparedBy, editionDate = new Date() } = options;
  const copy = getInvoiceReportCopy(lang);
  const editionStr = format(editionDate, 'dd/MM/yyyy');

  const lines: string[] = [];
  const pushRow = (cells: Array<string | number>) => {
    lines.push(cells.map(escapeCsvCell).join(','));
  };

  pushRow([copy.csvSheetTitle, storeName]);
  pushRow([
    copy.selectedInvoicesPrefix.replace(/:$/, ''),
    report.selectedInvoiceLabels.join(lang === 'ar' ? ' ، ' : ', '),
  ]);
  if (report.minDateDisplay && report.maxDateDisplay) {
    pushRow([
      copy.colDate,
      copy.dateRangeFromTo(report.minDateDisplay, report.maxDateDisplay),
    ]);
  }
  pushRow([copy.editionLabel.replace(/\s*:$/, ''), editionStr]);
  pushRow([copy.footerPreparedBy.replace(/\s*:$/, ''), preparedBy]);
  pushRow([]);

  pushRow([
    copy.csvColTireType,
    copy.csvColStatus,
    copy.csvColCategory,
    copy.csvColDriver,
    copy.colInvoice,
    copy.colVoucher,
    copy.colDate,
    copy.colQty,
    copy.colSerials,
  ]);

  for (const group of report.groups) {
    const tireTypeLabel = `${group.size} — ${group.brand}`;
    for (const sub of group.subgroups) {
      const statusLabel =
        sub.kind === 'vehicle'
          ? copy.csvStatusInstalled
          : sub.kind === 'stock'
          ? copy.csvStatusStock
          : copy.csvStatusScrap;
      const targetLabel =
        sub.kind === 'vehicle'
          ? sub.plateNumber
          : sub.kind === 'stock'
          ? copy.stockSubgroupTitle
          : copy.scrapSubgroupTitle;

      for (const row of sub.rows) {
        pushRow([
          tireTypeLabel,
          statusLabel,
          targetLabel,
          sub.kind === 'vehicle' ? sub.driverName : '',
          row.invoiceNumber || '—',
          row.voucherNumber || '—',
          row.dateDisplay,
          row.quantity,
          row.serialNumbers.join(copy.serialSeparator),
        ]);
      }

      const subtotalLabel =
        sub.kind === 'vehicle'
          ? copy.vehicleSubtotalLabel
          : sub.kind === 'stock'
          ? copy.stockSubtotalLabel
          : copy.scrapSubtotalLabel;
      pushRow([tireTypeLabel, '', subtotalLabel, '', '', '', '', sub.totalQty, '']);
    }

    pushRow([
      `${copy.groupTotalPrefix} — ${tireTypeLabel}`,
      '',
      '',
      '',
      '',
      '',
      '',
      group.totalQty,
      formatBreakdownSummary(group.installedQty, group.stockQty, group.scrapQty, lang),
    ]);
    pushRow([]);
  }

  pushRow([
    copy.grandTotalLabel,
    '',
    '',
    '',
    '',
    '',
    '',
    report.grandTotalQty,
    formatBreakdownSummary(
      report.grandInstalledQty,
      report.grandStockQty,
      report.grandScrapQty,
      lang
    ),
  ]);

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadInvoiceDistributionHtml(
  report: InvoiceDistributionReportData,
  options: InvoiceReportRenderOptions
): void {
  const html = generateInvoiceDistributionHtml(report, options);
  const stamp = format(options.editionDate || new Date(), 'yyyy-MM-dd_HH-mm');
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerFileDownload(blob, `tire_invoice_distribution_${options.lang}_${stamp}.html`);
}

export function downloadInvoiceDistributionCsv(
  report: InvoiceDistributionReportData,
  options: InvoiceReportRenderOptions
): void {
  const csv = generateInvoiceDistributionCsv(report, options);
  const stamp = format(options.editionDate || new Date(), 'yyyy-MM-dd_HH-mm');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerFileDownload(blob, `tire_invoice_distribution_${options.lang}_${stamp}.csv`);
}
