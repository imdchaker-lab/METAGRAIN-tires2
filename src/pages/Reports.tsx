import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Download,
  FileSpreadsheet,
  FileText,
  FileJson,
  Printer,
  RefreshCw,
  Search,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Truck,
  Disc,
  Wrench,
  Trash2,
  Users,
  BarChart3,
  Package,
  RotateCcw,
  ClipboardCheck,
  Receipt,
} from 'lucide-react';
import { format, startOfDay, startOfMonth, subDays, endOfDay, isValid } from 'date-fns';
import { ar } from 'date-fns/locale';
import { db } from '../lib/dbClient';
import { useAuth } from '../contexts/AuthContext';
import { Driver, ReceivingVoucher, Tire, TireCondition, TireLog, Vehicle } from '../types';
import { VEHICLE_LAYOUTS, VEHICLE_TYPE_OPTIONS, formatTirePosition } from '../constants/vehicleLayouts';
import { TIRE_CONDITION_OPTIONS, getTireConditionMeta } from '../constants/tireConditions';
import {
  PrintableReportPayload,
  ReportSummaryMetric,
  ReportTableColumn,
  downloadCsvReport,
  downloadFormattedHtmlReport,
  downloadJsonReport,
  downloadMultiSectionCsvReport,
} from '../lib/reportExports';
import InvoiceDistributionReport from '../components/InvoiceDistributionReport';

type ReportTab =
  | 'summary'
  | 'invoices'
  | 'stock'
  | 'installations'
  | 'fleet'
  | 'inventory'
  | 'maintenance'
  | 'scrap'
  | 'team';
type DatePreset = 'all' | 'today' | '7d' | '30d' | 'month' | 'custom';

const VEHICLE_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  VEHICLE_TYPE_OPTIONS.map((opt) => [opt.value, opt.shortLabel])
);

const TIRE_STATUS_LABELS: Record<string, string> = {
  mounted: 'مركبة على مركبة',
  stock: 'في المخزن',
  scrap: 'متلفة',
};

const LOG_ACTION_LABELS: Record<string, string> = {
  install: 'تركيب',
  remove: 'فك',
  rotate: 'تدوير',
  add: 'إضافة',
  update: 'تحديث',
  scrap: 'إتلاف',
  delete: 'حذف',
};

const REPORT_TABS: Array<{
  id: ReportTab;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'summary',
    label: 'الملخص التنفيذي',
    description: 'نظرة شاملة على جاهزية الأسطول وتوزيع العجلات وأنشطة الورشة',
    icon: BarChart3,
  },
  {
    id: 'invoices',
    label: 'تقرير الفواتير',
    description: 'توزيع إطارات الفواتير حسب أول تركيب للمركبات والمتبقي في المخزن',
    icon: Receipt,
  },
  {
    id: 'stock',
    label: 'عجلات المخزن',
    description: 'قائمة العجلات المتاحة بالمخزن مع الفلترة حسب الماركة أو المقاس أو التاريخ',
    icon: Package,
  },
  {
    id: 'installations',
    label: 'سجل التركيب',
    description: 'عرض كل عجلة والمركبة التي تم تركيبها عليها مع الموضع والتاريخ والفني',
    icon: ClipboardCheck,
  },
  {
    id: 'maintenance',
    label: 'سجل صيانة المركبة',
    description: 'سجل عمليات التركيب والفك والتدوير لمركبة محددة أو للأسطول بالكامل',
    icon: Wrench,
  },
  {
    id: 'scrap',
    label: 'سجل الإتلاف',
    description: 'العجلات المتلفة وخروجها من الخدمة مع التصفية حسب المصدر والماركة والمقاس والتاريخ',
    icon: Trash2,
  },
  {
    id: 'fleet',
    label: 'الأسطول والمركبات',
    description: 'حالة المركبات والمقطورات وتغطية المواقع والتنبيهات الفنية',
    icon: Truck,
  },
  {
    id: 'inventory',
    label: 'جرد جميع العجلات',
    description: 'كشف تفصيلي بجميع العجلات المركبة والمخزنة والمتلفة وحالاتها',
    icon: Disc,
  },
  {
    id: 'team',
    label: 'السائقون والفنيون',
    description: 'توزيع المركبات على السائقين وإنتاجية الفنيين خلال الفترة',
    icon: Users,
  },
];

const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: 'all', label: 'كل الأوقات' },
  { id: 'month', label: 'هذا الشهر' },
  { id: '30d', label: 'آخر 30 يوماً' },
  { id: '7d', label: 'آخر 7 أيام' },
  { id: 'today', label: 'اليوم' },
  { id: 'custom', label: 'فترة مخصصة' },
];

function getVehicleSlotCount(layoutType: string): number {
  const layout = VEHICLE_LAYOUTS[layoutType];
  if (!layout) return 0;
  return layout.axles.reduce((sum, axle) => sum + axle.tireCount, 0);
}

function formatDateTimeSafe(value?: string | null, pattern = 'yyyy/MM/dd HH:mm'): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (!isValid(parsed)) return '-';
  return format(parsed, pattern);
}

function getUniqueSortedValues(values: Array<string | null | undefined>): string[] {
  const set = new Set<string>();
  values.forEach((v) => {
    const trimmed = (v || '').trim();
    if (trimmed) set.add(trimmed);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
}

export default function Reports() {
  const { storeName, profile, user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [tires, setTires] = useState<Tire[]>([]);
  const [logs, setLogs] = useState<TireLog[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vouchers, setVouchers] = useState<ReceivingVoucher[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const validTabIds = useMemo(() => new Set<ReportTab>(REPORT_TABS.map((t) => t.id)), []);
  const urlTabParam = searchParams.get('tab') as ReportTab | null;
  const urlVouchersParam = searchParams.get('vouchers') || '';
  const initialInvoiceVoucherIds = useMemo(
    () =>
      urlVouchersParam
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    [urlVouchersParam]
  );

  const [activeTab, setActiveTab] = useState<ReportTab>(() =>
    urlTabParam && REPORT_TABS.some((t) => t.id === urlTabParam) ? urlTabParam : 'summary'
  );

  useEffect(() => {
    if (urlTabParam && validTabIds.has(urlTabParam)) {
      setActiveTab(urlTabParam);
    }
  }, [urlTabParam, validTabIds]);
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState<string>(() =>
    format(subDays(new Date(), 30), 'yyyy-MM-dd')
  );
  const [customEnd, setCustomEnd] = useState<string>(() => format(new Date(), 'yyyy-MM-dd'));

  // Contextual filters
  const [searchQuery, setSearchQuery] = useState('');

  // Warehouse Stock filters
  const [stockBrandFilter, setStockBrandFilter] = useState<string>('all');
  const [stockSizeFilter, setStockSizeFilter] = useState<string>('all');
  const [stockConditionFilter, setStockConditionFilter] = useState<string>('all');

  // Fleet filters
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<string>('all');

  // Full Inventory filters
  const [tireStatusFilter, setTireStatusFilter] = useState<string>('all');
  const [tireConditionFilter, setTireConditionFilter] = useState<string>('all');
  const [inventoryBrandFilter, setInventoryBrandFilter] = useState<string>('all');
  const [inventorySizeFilter, setInventorySizeFilter] = useState<string>('all');

  // Vehicle Maintenance filters
  const [maintenanceVehicleFilter, setMaintenanceVehicleFilter] = useState<string>('all');
  const [logActionFilter, setLogActionFilter] = useState<string>('all');

  // Scrap Log filters
  const [scrapSourceFilter, setScrapSourceFilter] = useState<string>('all');
  const [scrapBrandFilter, setScrapBrandFilter] = useState<string>('all');
  const [scrapSizeFilter, setScrapSizeFilter] = useState<string>('all');

  // Installation Log filters
  const [installViewMode, setInstallViewMode] = useState<'history' | 'mounted_only'>('history');
  const [installVehicleFilter, setInstallVehicleFilter] = useState<string>('all');
  const [installBrandFilter, setInstallBrandFilter] = useState<string>('all');
  const [installSizeFilter, setInstallSizeFilter] = useState<string>('all');
  const [installTechFilter, setInstallTechFilter] = useState<string>('all');

  const workspaceName = storeName || 'ورشة العجلات';
  const currentUserName = profile?.name || user?.email?.split('@')[0] || 'المستخدم';

  const notifyDownload = useCallback((message: string) => {
    setDownloadNotice(message);
    window.setTimeout(() => {
      setDownloadNotice((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const fetchAllData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorMsg(null);

    try {
      const token = localStorage.getItem('auth_token') || '';
      const [vehiclesRes, tiresRes, logsRes, driversRes, vouchersFetchRes] = await Promise.all([
        db.from('vehicles').select('*').order('created_at', { ascending: false }),
        db.from('tires').select('*').order('created_at', { ascending: false }),
        db.from('logs').select('*').order('timestamp', { ascending: false }),
        db.from('drivers').select('*').order('created_at', { ascending: false }),
        fetch('/api/receiving-vouchers', {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
          },
        })
          .then(async (res) => {
            const body = await res.json().catch(() => ({}));
            if (!res.ok) return { data: [] as ReceivingVoucher[] };
            return { data: (body?.data || []) as ReceivingVoucher[] };
          })
          .catch(() => ({ data: [] as ReceivingVoucher[] })),
      ]);

      if (vehiclesRes.error || tiresRes.error || logsRes.error || driversRes.error) {
        throw new Error(
          vehiclesRes.error?.message ||
            tiresRes.error?.message ||
            logsRes.error?.message ||
            driversRes.error?.message ||
            'تعذر تحميل بيانات التقارير'
        );
      }

      setVehicles(
        (vehiclesRes.data || []).map((v: any) => ({
          ...v,
          plateNumber: v.plateNumber || v.plate_number || '',
          layoutType: v.layoutType || v.layout_type || 'tractor_4x2',
          driverId: v.driverId ?? v.driver_id ?? undefined,
          createdAt: v.createdAt || v.created_at || '',
        })) as Vehicle[]
      );

      setTires(
        (tiresRes.data || []).map((t: any) => ({
          ...t,
          serialNumber: t.serialNumber || t.serial_number || '',
          brand: t.brand || '',
          size: t.size || '',
          status: (t.status || 'stock') as Tire['status'],
          condition: (t.condition || 'new') as TireCondition,
          currentVehicleId: t.currentVehicleId ?? t.current_vehicle_id ?? undefined,
          currentPosition: t.currentPosition ?? t.current_position ?? undefined,
          mileageAtInstall: t.mileageAtInstall ?? t.mileage_at_install ?? undefined,
          scrapReason: t.scrapReason ?? t.scrap_reason ?? null,
          scrappedAt: t.scrappedAt ?? t.scrapped_at ?? null,
          receivingVoucherId: t.receivingVoucherId ?? t.receiving_voucher_id ?? null,
          createdAt: t.createdAt || t.created_at || '',
        })) as Tire[]
      );

      setLogs(
        (logsRes.data || []).map((l: any) => ({
          ...l,
          vehicleId: l.vehicleId ?? l.vehicle_id ?? '',
          positionIndex: l.positionIndex ?? l.position_index ?? 0,
          tireId: l.tireId ?? l.tire_id ?? '',
          tireSerialNumber: l.tireSerialNumber ?? l.tire_serial_number ?? '',
          techId: l.techId ?? l.tech_id ?? '',
          techName: l.techName ?? l.tech_name ?? 'غير مسجل',
          driverId: l.driverId ?? l.driver_id ?? undefined,
          driverName: l.driverName ?? l.driver_name ?? undefined,
          timestamp: l.timestamp || l.createdAt || l.created_at || '',
        })) as TireLog[]
      );

      setDrivers(
        (driversRes.data || []).map((d: any) => ({
          ...d,
          licenseNumber: d.licenseNumber ?? d.license_number ?? null,
          createdAt: d.createdAt || d.created_at || '',
        })) as Driver[]
      );

      setVouchers(vouchersFetchRes.data || []);
    } catch (err: any) {
      console.error('Error loading reports data:', err);
      setErrorMsg(err?.message || 'حدث خطأ أثناء تحميل بيانات التقارير');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();

    return db.subscribe(
      ['vehicles', 'tires', 'logs', 'drivers', 'receiving_vouchers', 'receiving_voucher_items'],
      () => fetchAllData(true)
    );
  }, [fetchAllData]);

  // Date range calculation
  const dateRange = useMemo(() => {
    const now = new Date();
    if (datePreset === 'all') {
      return {
        start: null as Date | null,
        end: null as Date | null,
        label: 'كامل السجل (كل الأوقات)',
      };
    }
    if (datePreset === 'today') {
      return {
        start: startOfDay(now),
        end: endOfDay(now),
        label: `اليوم (${format(now, 'yyyy/MM/dd')})`,
      };
    }
    if (datePreset === '7d') {
      const start = startOfDay(subDays(now, 6));
      return {
        start,
        end: endOfDay(now),
        label: `آخر 7 أيام (${format(start, 'yyyy/MM/dd')} - ${format(now, 'yyyy/MM/dd')})`,
      };
    }
    if (datePreset === '30d') {
      const start = startOfDay(subDays(now, 29));
      return {
        start,
        end: endOfDay(now),
        label: `آخر 30 يوماً (${format(start, 'yyyy/MM/dd')} - ${format(now, 'yyyy/MM/dd')})`,
      };
    }
    if (datePreset === 'month') {
      const start = startOfMonth(now);
      return {
        start,
        end: endOfDay(now),
        label: `هذا الشهر (${format(now, 'MMMM yyyy', { locale: ar })})`,
      };
    }
    const start = customStart ? startOfDay(new Date(`${customStart}T00:00:00`)) : null;
    const end = customEnd ? endOfDay(new Date(`${customEnd}T23:59:59`)) : null;
    return {
      start: start && isValid(start) ? start : null,
      end: end && isValid(end) ? end : null,
      label: `من ${customStart || '...'} إلى ${customEnd || '...'}`,
    };
  }, [datePreset, customStart, customEnd]);

  const isInDateRange = useCallback(
    (dateValue?: string | null) => {
      if (!dateRange.start && !dateRange.end) return true;
      if (!dateValue) return false;
      const d = new Date(dateValue);
      if (!isValid(d)) return false;
      if (dateRange.start && d < dateRange.start) return false;
      if (dateRange.end && d > dateRange.end) return false;
      return true;
    },
    [dateRange]
  );

  // Lookup maps
  const vehiclesById = useMemo(() => {
    const map: Record<string, Vehicle> = {};
    vehicles.forEach((v) => {
      map[v.id] = v;
    });
    return map;
  }, [vehicles]);

  const driversById = useMemo(() => {
    const map: Record<string, Driver> = {};
    drivers.forEach((d) => {
      map[d.id] = d;
    });
    return map;
  }, [drivers]);

  const tiresById = useMemo(() => {
    const map: Record<string, Tire> = {};
    tires.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  }, [tires]);

  const tiresBySerial = useMemo(() => {
    const map: Record<string, Tire> = {};
    tires.forEach((t) => {
      if (t.serialNumber) {
        map[t.serialNumber.toLowerCase()] = t;
      }
    });
    return map;
  }, [tires]);

  const scrapLogByTireId = useMemo(() => {
    const map: Record<string, TireLog> = {};
    logs.forEach((l) => {
      if (l.action === 'scrap' && l.tireId && !map[l.tireId]) {
        map[l.tireId] = l;
      }
    });
    return map;
  }, [logs]);

  const latestInstallLogByTireId = useMemo(() => {
    const map: Record<string, TireLog> = {};
    logs.forEach((l) => {
      if ((l.action === 'install' || l.action === 'rotate') && l.tireId && !map[l.tireId]) {
        map[l.tireId] = l;
      }
    });
    return map;
  }, [logs]);

  const installTechNames = useMemo(
    () =>
      getUniqueSortedValues(
        logs
          .filter((l) => l.action === 'install' || l.action === 'rotate')
          .map((l) => l.techName)
      ),
    [logs]
  );

  // Period-filtered collections
  const periodLogs = useMemo(
    () => logs.filter((l) => isInDateRange(l.timestamp)),
    [logs, isInDateRange]
  );

  const mountedTires = useMemo(() => tires.filter((t) => t.status === 'mounted'), [tires]);
  const stockTires = useMemo(() => tires.filter((t) => t.status === 'stock'), [tires]);
  const allScrappedTires = useMemo(() => tires.filter((t) => t.status === 'scrap'), [tires]);

  const periodScrappedTires = useMemo(
    () =>
      allScrappedTires.filter((t) => {
        const scrapDate = t.scrappedAt || scrapLogByTireId[t.id]?.timestamp || t.createdAt;
        return isInDateRange(scrapDate);
      }),
    [allScrappedTires, scrapLogByTireId, isInDateRange]
  );

  // Distinct dropdown options for Brand & Size filters
  const stockBrands = useMemo(
    () => getUniqueSortedValues(stockTires.map((t) => t.brand)),
    [stockTires]
  );
  const stockSizes = useMemo(
    () => getUniqueSortedValues(stockTires.map((t) => t.size)),
    [stockTires]
  );

  const allBrands = useMemo(() => getUniqueSortedValues(tires.map((t) => t.brand)), [tires]);
  const allSizes = useMemo(() => getUniqueSortedValues(tires.map((t) => t.size)), [tires]);

  const scrapBrands = useMemo(
    () => getUniqueSortedValues(allScrappedTires.map((t) => t.brand)),
    [allScrappedTires]
  );
  const scrapSizes = useMemo(
    () => getUniqueSortedValues(allScrappedTires.map((t) => t.size)),
    [allScrappedTires]
  );

  // Core KPI metrics
  const kpis = useMemo(() => {
    const tractors = vehicles.filter((v) => v.type === 'tractor').length;
    const trucks = vehicles.filter((v) => v.type === 'truck').length;
    const trailers = vehicles.filter(
      (v) =>
        v.type === 'trailer' ||
        v.type === 'tanker_trailer' ||
        v.type === 'full_trailer' ||
        v.type === 'lowbed'
    ).length;
    const others = Math.max(0, vehicles.length - tractors - trucks - trailers);

    const totalRequiredSlots = vehicles.reduce(
      (sum, v) => sum + getVehicleSlotCount(v.layoutType),
      0
    );
    const mountedOnKnownVehicles = mountedTires.filter(
      (t) => t.currentVehicleId && vehiclesById[t.currentVehicleId]
    ).length;
    const emptySlots = Math.max(0, totalRequiredSlots - mountedOnKnownVehicles);
    const coveragePct =
      totalRequiredSlots > 0
        ? Math.min(100, Math.round((mountedOnKnownVehicles / totalRequiredSlots) * 100))
        : 0;

    const actionCounts = {
      install: 0,
      remove: 0,
      rotate: 0,
      scrap: 0,
      add: 0,
      update: 0,
      delete: 0,
    };
    periodLogs.forEach((l) => {
      if (l.action in actionCounts) {
        actionCounts[l.action as keyof typeof actionCounts] += 1;
      }
    });

    const wornOrDamagedActive = tires.filter(
      (t) => t.status !== 'scrap' && (t.condition === 'worn' || t.condition === 'damaged')
    ).length;

    return {
      tractors,
      trucks,
      trailers,
      others,
      totalRequiredSlots,
      mountedOnKnownVehicles,
      emptySlots,
      coveragePct,
      actionCounts,
      wornOrDamagedActive,
    };
  }, [vehicles, mountedTires, vehiclesById, periodLogs, tires]);

  // Executive breakdown datasets
  const conditionBreakdown = useMemo(() => {
    const activeTires = tires.filter((t) => t.status !== 'scrap');
    const total = activeTires.length;
    return TIRE_CONDITION_OPTIONS.map((opt) => {
      const count = activeTires.filter((t) => (t.condition || 'new') === opt.value).length;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return {
        value: opt.value,
        label: opt.label,
        count,
        pct,
      };
    });
  }, [tires]);

  const brandBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { brand: string; total: number; mounted: number; stock: number; scrap: number }
    >();
    tires.forEach((t) => {
      const key = (t.brand || 'غير محدد').trim() || 'غير محدد';
      const entry = map.get(key) || { brand: key, total: 0, mounted: 0, stock: 0, scrap: 0 };
      entry.total += 1;
      if (t.status === 'mounted') entry.mounted += 1;
      else if (t.status === 'stock') entry.stock += 1;
      else if (t.status === 'scrap') entry.scrap += 1;
      map.set(key, entry);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [tires]);

  const scrapReasonBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    periodScrappedTires.forEach((t) => {
      const reason = (t.scrapReason || scrapLogByTireId[t.id]?.notes || 'إتلاف لعدم الصلاحية').trim();
      map.set(reason, (map.get(reason) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  }, [periodScrappedTires, scrapLogByTireId]);

  // Warehouse Stock rows (filtered by brand, size, condition, date range, search)
  const stockRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stockTires
      .filter((t) => {
        if (!isInDateRange(t.createdAt)) return false;
        if (stockBrandFilter !== 'all' && (t.brand || '').trim() !== stockBrandFilter) return false;
        if (stockSizeFilter !== 'all' && (t.size || '').trim() !== stockSizeFilter) return false;
        if (stockConditionFilter !== 'all' && (t.condition || 'new') !== stockConditionFilter) {
          return false;
        }
        if (!q) return true;
        return (
          t.serialNumber.toLowerCase().includes(q) ||
          t.brand.toLowerCase().includes(q) ||
          t.size.toLowerCase().includes(q)
        );
      })
      .map((t) => ({
        id: t.id,
        serialNumber: t.serialNumber,
        brand: t.brand || '-',
        size: t.size || '-',
        condition: t.condition || 'new',
        conditionLabel: getTireConditionMeta(t.condition).label,
        createdAt: formatDateTimeSafe(t.createdAt, 'yyyy/MM/dd'),
        createdDateTime: formatDateTimeSafe(t.createdAt),
      }));
  }, [
    stockTires,
    isInDateRange,
    stockBrandFilter,
    stockSizeFilter,
    stockConditionFilter,
    searchQuery,
  ]);

  // Stock summary by brand + size
  const stockSizeSummary = useMemo(() => {
    const map = new Map<string, { brand: string; size: string; count: number }>();
    stockRows.forEach((row) => {
      const key = `${row.brand}|||${row.size}`;
      const existing = map.get(key) || { brand: row.brand, size: row.size, count: 0 };
      existing.count += 1;
      map.set(key, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [stockRows]);

  // Installation Log rows (shows every tire and the exact vehicle it was installed on)
  const installationRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    type InstallRow = {
      id: string;
      tireSerial: string;
      brand: string;
      size: string;
      vehicleId: string;
      vehiclePlate: string;
      vehicleType: string;
      position: string;
      installType: string;
      techName: string;
      driverName: string;
      installDate: string;
      rawTimestamp: string;
      currentStatusLabel: string;
      currentStatusTone: 'active' | 'moved' | 'stock' | 'scrap';
      notes: string;
    };

    const resolveCurrentStatus = (
      tire: Tire | undefined,
      installedVehicleId: string
    ): { label: string; tone: InstallRow['currentStatusTone'] } => {
      if (!tire) return { label: 'غير محدد', tone: 'stock' };
      if (tire.status === 'scrap') return { label: 'متلفة', tone: 'scrap' };
      if (tire.status === 'stock') return { label: 'أُعيدت للمخزن', tone: 'stock' };
      if (tire.currentVehicleId === installedVehicleId) {
        return { label: 'مركبة حالياً', tone: 'active' };
      }
      const otherPlate = tire.currentVehicleId
        ? vehiclesById[tire.currentVehicleId]?.plateNumber
        : null;
      return {
        label: otherPlate ? `نُقلت إلى ${otherPlate}` : 'مركبة على مركبة أخرى',
        tone: 'moved',
      };
    };

    let baseRows: InstallRow[] = [];

    if (installViewMode === 'mounted_only') {
      baseRows = mountedTires
        .filter((t) => Boolean(t.currentVehicleId))
        .map((t) => {
          const vehicle = t.currentVehicleId ? vehiclesById[t.currentVehicleId] : undefined;
          const latestLog = latestInstallLogByTireId[t.id];
          const rawTs = latestLog?.timestamp || t.createdAt || '';
          const driverName =
            latestLog?.driverName ||
            (vehicle?.driverId ? driversById[vehicle.driverId]?.name : undefined) ||
            '-';

          return {
            id: `mounted_${t.id}`,
            tireSerial: t.serialNumber || '-',
            brand: t.brand || '-',
            size: t.size || '-',
            vehicleId: t.currentVehicleId || '',
            vehiclePlate: vehicle?.plateNumber || 'مركبة غير مسجلة',
            vehicleType: vehicle ? VEHICLE_TYPE_LABELS[vehicle.type] || vehicle.type : '-',
            position: formatTirePosition(t.currentPosition, { short: true }),
            installType: latestLog?.action === 'rotate' ? 'تدوير / استبدال' : 'تركيب',
            techName: latestLog?.techName || 'غير مسجل',
            driverName,
            installDate: formatDateTimeSafe(rawTs),
            rawTimestamp: rawTs,
            currentStatusLabel: 'مركبة حالياً',
            currentStatusTone: 'active',
            notes: latestLog?.notes || '-',
          };
        })
        .filter((row) => isInDateRange(row.rawTimestamp))
        .sort((a, b) => (b.rawTimestamp || '').localeCompare(a.rawTimestamp || ''));
    } else {
      const loggedTireIds = new Set<string>();
      const fromLogs: InstallRow[] = periodLogs
        .filter((l) => (l.action === 'install' || l.action === 'rotate') && Boolean(l.vehicleId))
        .map((l) => {
          if (l.tireId) loggedTireIds.add(l.tireId);
          const tire =
            (l.tireId ? tiresById[l.tireId] : undefined) ||
            (l.tireSerialNumber ? tiresBySerial[l.tireSerialNumber.toLowerCase()] : undefined);
          const vehicle = l.vehicleId ? vehiclesById[l.vehicleId] : undefined;
          const driverName =
            l.driverName ||
            (vehicle?.driverId ? driversById[vehicle.driverId]?.name : undefined) ||
            '-';
          const statusMeta = resolveCurrentStatus(tire, l.vehicleId);

          return {
            id: l.id,
            tireSerial: l.tireSerialNumber || tire?.serialNumber || (l.tireId ? l.tireId.slice(0, 8) : '-'),
            brand: tire?.brand || '-',
            size: tire?.size || '-',
            vehicleId: l.vehicleId,
            vehiclePlate: vehicle?.plateNumber || 'مركبة محذوفة',
            vehicleType: vehicle ? VEHICLE_TYPE_LABELS[vehicle.type] || vehicle.type : '-',
            position: formatTirePosition(l.positionIndex, { short: true }),
            installType: l.action === 'rotate' ? 'تدوير / استبدال' : 'تركيب جديد',
            techName: l.techName || 'غير مسجل',
            driverName,
            installDate: formatDateTimeSafe(l.timestamp),
            rawTimestamp: l.timestamp,
            currentStatusLabel: statusMeta.label,
            currentStatusTone: statusMeta.tone,
            notes: l.notes || '-',
          };
        });

      // Include any currently mounted tire that has no install/rotate log at all
      const mountedWithoutLogs: InstallRow[] = mountedTires
        .filter(
          (t) =>
            Boolean(t.currentVehicleId) &&
            !loggedTireIds.has(t.id) &&
            !latestInstallLogByTireId[t.id] &&
            isInDateRange(t.createdAt)
        )
        .map((t) => {
          const vehicle = t.currentVehicleId ? vehiclesById[t.currentVehicleId] : undefined;
          const driverName =
            vehicle?.driverId ? driversById[vehicle.driverId]?.name || '-' : '-';
          return {
            id: `fallback_${t.id}`,
            tireSerial: t.serialNumber || '-',
            brand: t.brand || '-',
            size: t.size || '-',
            vehicleId: t.currentVehicleId || '',
            vehiclePlate: vehicle?.plateNumber || 'مركبة غير مسجلة',
            vehicleType: vehicle ? VEHICLE_TYPE_LABELS[vehicle.type] || vehicle.type : '-',
            position: formatTirePosition(t.currentPosition, { short: true }),
            installType: 'مركبة بالنظام',
            techName: 'غير مسجل',
            driverName,
            installDate: formatDateTimeSafe(t.createdAt),
            rawTimestamp: t.createdAt || '',
            currentStatusLabel: 'مركبة حالياً',
            currentStatusTone: 'active',
            notes: '-',
          };
        });

      baseRows = [...fromLogs, ...mountedWithoutLogs].sort((a, b) =>
        (b.rawTimestamp || '').localeCompare(a.rawTimestamp || '')
      );
    }

    return baseRows.filter((row) => {
      if (installVehicleFilter !== 'all' && row.vehicleId !== installVehicleFilter) return false;
      if (installBrandFilter !== 'all' && row.brand.trim() !== installBrandFilter) return false;
      if (installSizeFilter !== 'all' && row.size.trim() !== installSizeFilter) return false;
      if (installTechFilter !== 'all' && row.techName.trim() !== installTechFilter) return false;
      if (!q) return true;
      return (
        row.tireSerial.toLowerCase().includes(q) ||
        row.vehiclePlate.toLowerCase().includes(q) ||
        row.brand.toLowerCase().includes(q) ||
        row.size.toLowerCase().includes(q) ||
        row.techName.toLowerCase().includes(q) ||
        row.driverName.toLowerCase().includes(q) ||
        row.notes.toLowerCase().includes(q)
      );
    });
  }, [
    installViewMode,
    mountedTires,
    periodLogs,
    tiresById,
    tiresBySerial,
    vehiclesById,
    driversById,
    latestInstallLogByTireId,
    isInDateRange,
    installVehicleFilter,
    installBrandFilter,
    installSizeFilter,
    installTechFilter,
    searchQuery,
  ]);

  // Fleet rows
  const fleetRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles
      .filter((v) => {
        if (vehicleTypeFilter !== 'all' && v.type !== vehicleTypeFilter) return false;
        if (!q) return true;
        const driverName = v.driverId ? driversById[v.driverId]?.name || '' : '';
        return (
          v.plateNumber.toLowerCase().includes(q) ||
          driverName.toLowerCase().includes(q) ||
          (VEHICLE_LAYOUTS[v.layoutType]?.name || '').toLowerCase().includes(q)
        );
      })
      .map((v) => {
        const vTires = mountedTires.filter((t) => t.currentVehicleId === v.id);
        const totalSlots = getVehicleSlotCount(v.layoutType);
        const mountedCount = vTires.length;
        const emptySlots = Math.max(0, totalSlots - mountedCount);
        const alertCount = vTires.filter(
          (t) => t.condition === 'worn' || t.condition === 'damaged'
        ).length;
        const vehicleLogsCount = periodLogs.filter((l) => l.vehicleId === v.id).length;
        const readiness =
          emptySlots === 0 && alertCount === 0
            ? 'جاهزة بالكامل'
            : alertCount > 0
            ? `تحتاج فحص (${alertCount})`
            : `نقص عجلات (${emptySlots})`;

        return {
          id: v.id,
          plateNumber: v.plateNumber,
          typeLabel: VEHICLE_TYPE_LABELS[v.type] || v.type,
          layoutName: VEHICLE_LAYOUTS[v.layoutType]?.name || v.layoutType,
          driverName: v.driverId ? driversById[v.driverId]?.name || 'غير معين' : 'غير معين',
          totalSlots,
          mountedCount,
          emptySlots,
          alertCount,
          vehicleLogsCount,
          readiness,
          createdAt: formatDateTimeSafe(v.createdAt, 'yyyy/MM/dd'),
        };
      });
  }, [vehicles, vehicleTypeFilter, searchQuery, driversById, mountedTires, periodLogs]);

  // Full tire inventory rows
  const inventoryRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tires
      .filter((t) => {
        if (!isInDateRange(t.createdAt)) return false;
        if (tireStatusFilter !== 'all' && t.status !== tireStatusFilter) return false;
        if (tireConditionFilter !== 'all' && (t.condition || 'new') !== tireConditionFilter) {
          return false;
        }
        if (inventoryBrandFilter !== 'all' && (t.brand || '').trim() !== inventoryBrandFilter) {
          return false;
        }
        if (inventorySizeFilter !== 'all' && (t.size || '').trim() !== inventorySizeFilter) {
          return false;
        }
        if (!q) return true;
        const plate = t.currentVehicleId ? vehiclesById[t.currentVehicleId]?.plateNumber || '' : '';
        return (
          t.serialNumber.toLowerCase().includes(q) ||
          t.brand.toLowerCase().includes(q) ||
          t.size.toLowerCase().includes(q) ||
          plate.toLowerCase().includes(q)
        );
      })
      .map((t) => {
        const plate = t.currentVehicleId ? vehiclesById[t.currentVehicleId]?.plateNumber : null;
        const location =
          t.status === 'mounted'
            ? plate
              ? `${plate} (${formatTirePosition(t.currentPosition, { short: true })})`
              : 'مركبة غير مسجلة'
            : t.status === 'stock'
            ? 'المخزن الرئيسي'
            : 'سجل الإتلاف';

        return {
          id: t.id,
          serialNumber: t.serialNumber,
          brand: t.brand || '-',
          size: t.size || '-',
          status: t.status,
          statusLabel: TIRE_STATUS_LABELS[t.status] || t.status,
          condition: t.condition || 'new',
          conditionLabel: getTireConditionMeta(t.condition).label,
          location,
          mileage: t.mileageAtInstall ? `${t.mileageAtInstall.toLocaleString('en-US')} كم` : '-',
          createdAt: formatDateTimeSafe(t.createdAt, 'yyyy/MM/dd'),
        };
      });
  }, [
    tires,
    isInDateRange,
    tireStatusFilter,
    tireConditionFilter,
    inventoryBrandFilter,
    inventorySizeFilter,
    searchQuery,
    vehiclesById,
  ]);

  // Selected vehicle object for maintenance report
  const selectedMaintenanceVehicle = useMemo(
    () => (maintenanceVehicleFilter !== 'all' ? vehiclesById[maintenanceVehicleFilter] || null : null),
    [maintenanceVehicleFilter, vehiclesById]
  );

  // Maintenance log rows (supports filtering by a specific vehicle)
  const maintenanceRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodLogs
      .filter((l) => {
        if (maintenanceVehicleFilter !== 'all' && l.vehicleId !== maintenanceVehicleFilter) {
          return false;
        }
        if (logActionFilter !== 'all' && l.action !== logActionFilter) return false;
        if (!q) return true;
        const plate = l.vehicleId ? vehiclesById[l.vehicleId]?.plateNumber || '' : '';
        return (
          (l.tireSerialNumber || '').toLowerCase().includes(q) ||
          (l.techName || '').toLowerCase().includes(q) ||
          (l.driverName || '').toLowerCase().includes(q) ||
          (l.notes || '').toLowerCase().includes(q) ||
          plate.toLowerCase().includes(q)
        );
      })
      .map((l) => ({
        id: l.id,
        date: formatDateTimeSafe(l.timestamp),
        action: l.action,
        actionLabel: LOG_ACTION_LABELS[l.action] || l.action,
        tireSerial: l.tireSerialNumber || (l.tireId ? l.tireId.slice(0, 8) : '-'),
        vehiclePlate: l.vehicleId ? vehiclesById[l.vehicleId]?.plateNumber || '-' : '-',
        position: l.vehicleId ? formatTirePosition(l.positionIndex, { short: true }) : '-',
        techName: l.techName || 'غير مسجل',
        driverName: l.driverName || '-',
        notes: l.notes || '-',
      }));
  }, [periodLogs, maintenanceVehicleFilter, logActionFilter, searchQuery, vehiclesById]);

  // Scrap rows (filtered by source/vehicle, brand, size, date range, search)
  const scrapRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodScrappedTires
      .filter((t) => {
        const scrapLog = scrapLogByTireId[t.id];
        if (scrapSourceFilter === 'stock') {
          if (scrapLog?.vehicleId && vehiclesById[scrapLog.vehicleId]) return false;
        } else if (scrapSourceFilter !== 'all') {
          if (scrapLog?.vehicleId !== scrapSourceFilter) return false;
        }
        if (scrapBrandFilter !== 'all' && (t.brand || '').trim() !== scrapBrandFilter) return false;
        if (scrapSizeFilter !== 'all' && (t.size || '').trim() !== scrapSizeFilter) return false;

        if (!q) return true;
        const reason = t.scrapReason || scrapLog?.notes || '';
        const plate = scrapLog?.vehicleId ? vehiclesById[scrapLog.vehicleId]?.plateNumber || '' : '';
        return (
          t.serialNumber.toLowerCase().includes(q) ||
          t.brand.toLowerCase().includes(q) ||
          t.size.toLowerCase().includes(q) ||
          reason.toLowerCase().includes(q) ||
          plate.toLowerCase().includes(q) ||
          (scrapLog?.techName || '').toLowerCase().includes(q)
        );
      })
      .map((t) => {
        const scrapLog = scrapLogByTireId[t.id];
        const sourceVehicle = scrapLog?.vehicleId ? vehiclesById[scrapLog.vehicleId] : null;
        const scrapDate = t.scrappedAt || scrapLog?.timestamp || t.createdAt;
        return {
          id: t.id,
          serialNumber: t.serialNumber,
          brand: t.brand || '-',
          size: t.size || '-',
          source: sourceVehicle ? sourceVehicle.plateNumber : 'المخزن',
          techName: scrapLog?.techName || 'غير مسجل',
          reason: t.scrapReason || scrapLog?.notes || 'إتلاف لعدم الصلاحية',
          scrapDate: formatDateTimeSafe(scrapDate),
        };
      });
  }, [
    periodScrappedTires,
    scrapLogByTireId,
    vehiclesById,
    scrapSourceFilter,
    scrapBrandFilter,
    scrapSizeFilter,
    searchQuery,
  ]);

  const filteredScrapReasonSummary = useMemo(() => {
    const map = new Map<string, number>();
    scrapRows.forEach((row) => {
      map.set(row.reason, (map.get(row.reason) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  }, [scrapRows]);

  // Team rows: Drivers + Technicians
  const driverRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drivers
      .filter((d) => {
        if (!q) return true;
        return (
          d.name.toLowerCase().includes(q) ||
          (d.phone || '').toLowerCase().includes(q) ||
          (d.licenseNumber || '').toLowerCase().includes(q)
        );
      })
      .map((d) => {
        const assignedVehicles = vehicles.filter((v) => v.driverId === d.id);
        const vehicleIds = new Set(assignedVehicles.map((v) => v.id));
        const assignedMountedTires = mountedTires.filter(
          (t) => t.currentVehicleId && vehicleIds.has(t.currentVehicleId)
        ).length;

        return {
          id: d.id,
          name: d.name,
          phone: d.phone || '-',
          licenseNumber: d.licenseNumber || '-',
          vehiclesCount: assignedVehicles.length,
          vehiclePlates:
            assignedVehicles.length > 0
              ? assignedVehicles.map((v) => v.plateNumber).join('، ')
              : 'غير معين',
          mountedTiresCount: assignedMountedTires,
          createdAt: formatDateTimeSafe(d.createdAt, 'yyyy/MM/dd'),
        };
      });
  }, [drivers, vehicles, mountedTires, searchQuery]);

  const techRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<
      string,
      {
        techName: string;
        install: number;
        remove: number;
        rotate: number;
        add: number;
        scrap: number;
        other: number;
        total: number;
        lastActivity: string;
      }
    >();

    periodLogs.forEach((l) => {
      const name = (l.techName || 'غير مسجل').trim() || 'غير مسجل';
      const entry = map.get(name) || {
        techName: name,
        install: 0,
        remove: 0,
        rotate: 0,
        add: 0,
        scrap: 0,
        other: 0,
        total: 0,
        lastActivity: l.timestamp,
      };
      if (l.action === 'install') entry.install += 1;
      else if (l.action === 'remove') entry.remove += 1;
      else if (l.action === 'rotate') entry.rotate += 1;
      else if (l.action === 'add') entry.add += 1;
      else if (l.action === 'scrap') entry.scrap += 1;
      else entry.other += 1;
      entry.total += 1;
      if (l.timestamp && (!entry.lastActivity || l.timestamp > entry.lastActivity)) {
        entry.lastActivity = l.timestamp;
      }
      map.set(name, entry);
    });

    return Array.from(map.values())
      .filter((t) => (!q ? true : t.techName.toLowerCase().includes(q)))
      .sort((a, b) => b.total - a.total)
      .map((t) => ({
        ...t,
        lastActivityFormatted: formatDateTimeSafe(t.lastActivity),
      }));
  }, [periodLogs, searchQuery]);

  // Build printable / exportable report payload for any report tab
  const buildReportPayload = useCallback(
    (tab: ReportTab, overrideVehicleId?: string): PrintableReportPayload => {
      const generatedAt = new Date();
      const baseMetrics: ReportSummaryMetric[] = [
        {
          label: 'المركبات والمقطورات',
          value: vehicles.length,
          detail: `${kpis.tractors} تريلا · ${kpis.trucks} شاحنة · ${kpis.trailers} مقطورة${
            kpis.others > 0 ? ` · ${kpis.others} أخرى` : ''
          }`,
        },
        {
          label: 'إجمالي العجلات',
          value: tires.length,
          detail: `${mountedTires.length} مركبة · ${stockTires.length} مخزن · ${allScrappedTires.length} متلفة`,
        },
        {
          label: 'تغطية الأسطول',
          value: `${kpis.coveragePct}%`,
          detail: `${kpis.mountedOnKnownVehicles} من ${kpis.totalRequiredSlots} موقع`,
        },
        {
          label: 'عمليات الفترة',
          value: periodLogs.length,
          detail: `${kpis.actionCounts.install} تركيب · ${kpis.actionCounts.remove} فك · ${kpis.actionCounts.scrap} إتلاف`,
        },
      ];

      if (tab === 'summary') {
        const brandCols: ReportTableColumn[] = [
          { key: 'brand', label: 'الماركة' },
          { key: 'total', label: 'الإجمالي', align: 'center' },
          { key: 'mounted', label: 'مركبة', align: 'center' },
          { key: 'stock', label: 'بالمخزن', align: 'center' },
          { key: 'scrap', label: 'متلفة', align: 'center' },
        ];
        const conditionCols: ReportTableColumn[] = [
          { key: 'label', label: 'حالة العجلة' },
          { key: 'count', label: 'العدد', align: 'center' },
          { key: 'pct', label: 'النسبة', align: 'center' },
        ];
        const actionCols: ReportTableColumn[] = [
          { key: 'action', label: 'نوع العملية' },
          { key: 'count', label: 'عدد العمليات', align: 'center' },
        ];
        const scrapCols: ReportTableColumn[] = [
          { key: 'reason', label: 'سبب الإتلاف' },
          { key: 'count', label: 'العدد', align: 'center' },
        ];

        return {
          storeName: workspaceName,
          reportTitle: 'الملخص التنفيذي الشامل للورشة',
          reportSubtitle: 'ملخص الأسطول، المخزن، توزيع الماركات والحالات، وعمليات الصيانة',
          periodLabel: dateRange.label,
          generatedAt,
          generatedBy: currentUserName,
          metrics: baseMetrics,
          sections: [
            {
              title: 'توزيع العجلات النشطة حسب الحالة الفنية',
              columns: conditionCols,
              rows: conditionBreakdown.map((c) => ({
                label: c.label,
                count: c.count,
                pct: `${c.pct}%`,
              })),
            },
            {
              title: 'ملخص العجلات حسب الماركة',
              columns: brandCols,
              rows: brandBreakdown,
              emptyText: 'لا توجد عجلات مسجلة بعد',
            },
            {
              title: 'ملخص عمليات الصيانة خلال الفترة',
              columns: actionCols,
              rows: Object.entries(LOG_ACTION_LABELS).map(([key, label]) => ({
                action: label,
                count: kpis.actionCounts[key as keyof typeof kpis.actionCounts] || 0,
              })),
            },
            {
              title: 'أبرز أسباب الإتلاف خلال الفترة',
              columns: scrapCols,
              rows: scrapReasonBreakdown,
              emptyText: 'لا توجد عمليات إتلاف خلال الفترة المحددة',
            },
          ],
        };
      }

      if (tab === 'stock') {
        const activeFilterParts: string[] = [];
        if (stockBrandFilter !== 'all') activeFilterParts.push(`الماركة: ${stockBrandFilter}`);
        if (stockSizeFilter !== 'all') activeFilterParts.push(`المقاس: ${stockSizeFilter}`);
        if (stockConditionFilter !== 'all') {
          activeFilterParts.push(`الحالة: ${getTireConditionMeta(stockConditionFilter).label}`);
        }
        const filterSubtitle =
          activeFilterParts.length > 0
            ? `قائمة العجلات المتاحة بالمخزن (${activeFilterParts.join(' · ')})`
            : 'قائمة جميع العجلات المتاحة حالياً في المخزن';

        const stockCols: ReportTableColumn[] = [
          { key: 'serialNumber', label: 'الرقم التسلسلي' },
          { key: 'brand', label: 'الماركة' },
          { key: 'size', label: 'المقاس' },
          { key: 'conditionLabel', label: 'الحالة الفنية' },
          { key: 'createdAt', label: 'تاريخ الإضافة للمخزن', align: 'center' },
        ];

        const distinctBrandsInResult = new Set(stockRows.map((r) => r.brand)).size;
        const distinctSizesInResult = new Set(stockRows.map((r) => r.size)).size;

        return {
          storeName: workspaceName,
          reportTitle: 'تقرير قائمة العجلات في المخزن',
          reportSubtitle: filterSubtitle,
          periodLabel: dateRange.label,
          generatedAt,
          generatedBy: currentUserName,
          metrics: [
            { label: 'عدد العجلات المطابقة', value: stockRows.length },
            { label: 'إجمالي المخزن الكلي', value: stockTires.length },
            { label: 'الماركات المطابقة', value: distinctBrandsInResult },
            { label: 'المقاسات المطابقة', value: distinctSizesInResult },
          ],
          sections: [
            {
              title: 'قائمة العجلات المتاحة في المخزن',
              columns: stockCols,
              rows: stockRows,
              emptyText: 'لا توجد عجلات في المخزن تطابق معايير الفلترة المحددة',
            },
            {
              title: 'ملخص الكميات حسب الماركة والمقاس',
              columns: [
                { key: 'brand', label: 'الماركة' },
                { key: 'size', label: 'المقاس' },
                { key: 'count', label: 'الكمية المتاحة', align: 'center' },
              ],
              rows: stockSizeSummary,
              emptyText: 'لا توجد بيانات ملخصة',
            },
          ],
        };
      }

      if (tab === 'installations') {
        const selectedVeh =
          installVehicleFilter !== 'all' ? vehiclesById[installVehicleFilter] : null;
        const filterBits: string[] = [];
        if (installViewMode === 'mounted_only') filterBits.push('المركبة حالياً فقط');
        if (selectedVeh) filterBits.push(`المركبة: ${selectedVeh.plateNumber}`);
        if (installBrandFilter !== 'all') filterBits.push(`الماركة: ${installBrandFilter}`);
        if (installSizeFilter !== 'all') filterBits.push(`المقاس: ${installSizeFilter}`);
        if (installTechFilter !== 'all') filterBits.push(`الفني: ${installTechFilter}`);

        const columns: ReportTableColumn[] = [
          { key: 'tireSerial', label: 'رقم العجلة' },
          { key: 'brand', label: 'الماركة' },
          { key: 'size', label: 'المقاس' },
          { key: 'vehiclePlate', label: 'المركبة المركب عليها' },
          { key: 'vehicleType', label: 'نوع المركبة' },
          { key: 'position', label: 'الموضع', align: 'center' },
          { key: 'installType', label: 'نوع العملية' },
          { key: 'techName', label: 'الفني' },
          { key: 'driverName', label: 'السائق' },
          { key: 'installDate', label: 'تاريخ التركيب' },
          { key: 'currentStatusLabel', label: 'الوضع الحالي' },
        ];

        const uniqueTires = new Set(installationRows.map((r) => r.tireSerial)).size;
        const uniqueVehicles = new Set(installationRows.map((r) => r.vehicleId).filter(Boolean)).size;
        const currentlyActiveCount = installationRows.filter(
          (r) => r.currentStatusTone === 'active'
        ).length;

        return {
          storeName: workspaceName,
          reportTitle: selectedVeh
            ? `سجل تركيب العجلات — ${selectedVeh.plateNumber}`
            : 'تقرير سجل تركيب العجلات على المركبات',
          reportSubtitle:
            filterBits.length > 0
              ? `تتبع كل عجلة والمركبة التي تم تركيبها عليها (${filterBits.join(' · ')})`
              : 'تتبع كل عجلة والمركبة التي تم تركيبها عليها مع الموضع والتاريخ والفني',
          periodLabel: dateRange.label,
          generatedAt,
          generatedBy: currentUserName,
          metrics: [
            { label: 'إجمالي سجلات التركيب', value: installationRows.length },
            { label: 'العجلات المشمولة', value: uniqueTires },
            { label: 'المركبات المشمولة', value: uniqueVehicles },
            { label: 'لا تزال مركبة حالياً', value: currentlyActiveCount },
          ],
          sections: [
            {
              title:
                installViewMode === 'mounted_only'
                  ? 'قائمة العجلات المركبة حالياً على المركبات'
                  : 'سجل عمليات تركيب العجلات على المركبات',
              columns,
              rows: installationRows,
              emptyText: 'لا توجد سجلات تركيب تطابق معايير الفلترة المحددة',
            },
          ],
        };
      }

      if (tab === 'fleet') {
        const columns: ReportTableColumn[] = [
          { key: 'plateNumber', label: 'رقم اللوحة' },
          { key: 'typeLabel', label: 'النوع' },
          { key: 'layoutName', label: 'مخطط العجلات' },
          { key: 'driverName', label: 'السائق' },
          { key: 'mountedCount', label: 'المركبة', align: 'center' },
          { key: 'totalSlots', label: 'إجمالي المواقع', align: 'center' },
          { key: 'emptySlots', label: 'الشاغرة', align: 'center' },
          { key: 'alertCount', label: 'تنبيهات (مستهلكة/تالفة)', align: 'center' },
          { key: 'readiness', label: 'الحالة التشغيلية' },
        ];
        return {
          storeName: workspaceName,
          reportTitle: 'تقرير الأسطول والمركبات',
          reportSubtitle: 'تفاصيل جاهزية الشاحنات والمقطورات وتغطية العجلات في كل مركبة',
          periodLabel: dateRange.label,
          generatedAt,
          generatedBy: currentUserName,
          metrics: [
            { label: 'عدد المركبات المعروضة', value: fleetRows.length },
            { label: 'إجمالي المواقع المطلوبة', value: kpis.totalRequiredSlots },
            { label: 'العجلات المركبة', value: kpis.mountedOnKnownVehicles },
            { label: 'المواقع الشاغرة', value: kpis.emptySlots },
          ],
          sections: [
            {
              title: 'قائمة المركبات والمقطورات',
              columns,
              rows: fleetRows,
              emptyText: 'لا توجد مركبات تطابق معايير التصفية',
            },
          ],
        };
      }

      if (tab === 'inventory') {
        const columns: ReportTableColumn[] = [
          { key: 'serialNumber', label: 'الرقم التسلسلي' },
          { key: 'brand', label: 'الماركة' },
          { key: 'size', label: 'المقاس' },
          { key: 'statusLabel', label: 'الوضع' },
          { key: 'conditionLabel', label: 'الحالة الفنية' },
          { key: 'location', label: 'الموقع الحالي' },
          { key: 'mileage', label: 'العداد عند التركيب', align: 'center' },
          { key: 'createdAt', label: 'تاريخ الإضافة', align: 'center' },
        ];
        return {
          storeName: workspaceName,
          reportTitle: 'تقرير جرد جميع العجلات',
          reportSubtitle: 'كشف شامل بالعجلات المسجلة ومواقعها الحالية وحالتها الفنية',
          periodLabel: dateRange.label,
          generatedAt,
          generatedBy: currentUserName,
          metrics: [
            { label: 'العجلات في التقرير', value: inventoryRows.length },
            { label: 'مركبة على الأسطول', value: mountedTires.length },
            { label: 'متاحة بالمخزن', value: stockTires.length },
            { label: 'مستهلكة / تالفة نشطة', value: kpis.wornOrDamagedActive },
          ],
          sections: [
            {
              title: 'سجل جرد العجلات',
              columns,
              rows: inventoryRows,
              emptyText: 'لا توجد عجلات تطابق معايير التصفية',
            },
          ],
        };
      }

      if (tab === 'maintenance') {
        const targetVehicleId = overrideVehicleId || (maintenanceVehicleFilter !== 'all' ? maintenanceVehicleFilter : undefined);
        const targetVehicle = targetVehicleId ? vehiclesById[targetVehicleId] : null;

        const targetRows = targetVehicleId
          ? periodLogs
              .filter((l) => l.vehicleId === targetVehicleId)
              .map((l) => ({
                id: l.id,
                date: formatDateTimeSafe(l.timestamp),
                action: l.action,
                actionLabel: LOG_ACTION_LABELS[l.action] || l.action,
                tireSerial: l.tireSerialNumber || (l.tireId ? l.tireId.slice(0, 8) : '-'),
                vehiclePlate: targetVehicle?.plateNumber || '-',
                position: formatTirePosition(l.positionIndex, { short: true }),
                techName: l.techName || 'غير مسجل',
                driverName: l.driverName || '-',
                notes: l.notes || '-',
              }))
          : maintenanceRows;

        const installCount = targetRows.filter((r) => r.action === 'install').length;
        const removeRotateCount = targetRows.filter(
          (r) => r.action === 'remove' || r.action === 'rotate'
        ).length;
        const scrapCount = targetRows.filter((r) => r.action === 'scrap').length;

        const columns: ReportTableColumn[] = [
          { key: 'date', label: 'التاريخ والوقت' },
          { key: 'actionLabel', label: 'الإجراء' },
          { key: 'tireSerial', label: 'رقم العجلة' },
          { key: 'vehiclePlate', label: 'المركبة' },
          { key: 'position', label: 'الموقع' },
          { key: 'techName', label: 'الفني' },
          { key: 'driverName', label: 'السائق' },
          { key: 'notes', label: 'الملاحظات' },
        ];

        const vehicleDriverName = targetVehicle?.driverId
          ? driversById[targetVehicle.driverId]?.name || 'غير معين'
          : 'غير معين';

        return {
          storeName: workspaceName,
          reportTitle: targetVehicle
            ? `سجل صيانة المركبة — ${targetVehicle.plateNumber}`
            : 'تقرير سجل صيانة المركبات',
          reportSubtitle: targetVehicle
            ? `${VEHICLE_TYPE_LABELS[targetVehicle.type] || targetVehicle.type} · ${
                VEHICLE_LAYOUTS[targetVehicle.layoutType]?.name || targetVehicle.layoutType
              } · السائق: ${vehicleDriverName}`
            : 'حركة التركيب والفك والتدوير والتحديث خلال الفترة المحددة',
          periodLabel: dateRange.label,
          generatedAt,
          generatedBy: currentUserName,
          metrics: [
            { label: 'إجمالي العمليات', value: targetRows.length },
            { label: 'عمليات التركيب', value: installCount },
            { label: 'عمليات الفك والتدوير', value: removeRotateCount },
            { label: 'عمليات الإتلاف', value: scrapCount },
          ],
          sections: [
            {
              title: targetVehicle
                ? `سجل صيانة المركبة (${targetVehicle.plateNumber})`
                : 'سجل عمليات الصيانة التفصيلي',
              columns,
              rows: targetRows,
              emptyText: 'لا توجد عمليات صيانة مسجلة ضمن الفترة المحددة',
            },
          ],
        };
      }

      if (tab === 'scrap') {
        const columns: ReportTableColumn[] = [
          { key: 'serialNumber', label: 'رقم العجلة' },
          { key: 'brand', label: 'الماركة' },
          { key: 'size', label: 'المقاس' },
          { key: 'source', label: 'المصدر' },
          { key: 'techName', label: 'القائم بالإتلاف' },
          { key: 'reason', label: 'سبب الإتلاف' },
          { key: 'scrapDate', label: 'تاريخ الإتلاف' },
        ];
        const filterBits: string[] = [];
        if (scrapSourceFilter === 'stock') filterBits.push('المصدر: المخزن');
        else if (scrapSourceFilter !== 'all' && vehiclesById[scrapSourceFilter]) {
          filterBits.push(`المركبة: ${vehiclesById[scrapSourceFilter].plateNumber}`);
        }
        if (scrapBrandFilter !== 'all') filterBits.push(`الماركة: ${scrapBrandFilter}`);
        if (scrapSizeFilter !== 'all') filterBits.push(`المقاس: ${scrapSizeFilter}`);

        return {
          storeName: workspaceName,
          reportTitle: 'تقرير سجل الإتلاف والاستهلاك',
          reportSubtitle:
            filterBits.length > 0
              ? `العجلات المتلفة وخروجها من الخدمة (${filterBits.join(' · ')})`
              : 'العجلات المتلفة وخروجها من الخدمة مع تصنيف الأسباب خلال الفترة',
          periodLabel: dateRange.label,
          generatedAt,
          generatedBy: currentUserName,
          metrics: [
            { label: 'إتلافات التقرير', value: scrapRows.length },
            { label: 'إجمالي المتلف تاريخياً', value: allScrappedTires.length },
            { label: 'أسباب مميزة مسجلة', value: filteredScrapReasonSummary.length },
          ],
          sections: [
            {
              title: 'تفاصيل العجلات المتلفة',
              columns,
              rows: scrapRows,
              emptyText: 'لا توجد عجلات متلفة خلال الفترة المحددة',
            },
            {
              title: 'ملخص أسباب الإتلاف',
              columns: [
                { key: 'reason', label: 'السبب' },
                { key: 'count', label: 'العدد', align: 'center' },
              ],
              rows: filteredScrapReasonSummary,
              emptyText: 'لا توجد بيانات إتلاف',
            },
          ],
        };
      }

      // team
      return {
        storeName: workspaceName,
        reportTitle: 'تقرير السائقين وأداء الفنيين',
        reportSubtitle: 'توزيع المركبات على السائقين وإحصائيات إنجاز الفنيين خلال الفترة',
        periodLabel: dateRange.label,
        generatedAt,
        generatedBy: currentUserName,
        metrics: [
          { label: 'إجمالي السائقين', value: drivers.length },
          {
            label: 'سائقون على مركبات',
            value: driverRows.filter((d) => d.vehiclesCount > 0).length,
          },
          { label: 'الفنيون النشطون بالفترة', value: techRows.length },
          { label: 'إجمالي العمليات المنجزة', value: periodLogs.length },
        ],
        sections: [
          {
            title: 'نشاط وإنتاجية الفنيين خلال الفترة',
            columns: [
              { key: 'techName', label: 'اسم الفني' },
              { key: 'install', label: 'تركيب', align: 'center' },
              { key: 'remove', label: 'فك', align: 'center' },
              { key: 'rotate', label: 'تدوير', align: 'center' },
              { key: 'add', label: 'إضافة', align: 'center' },
              { key: 'scrap', label: 'إتلاف', align: 'center' },
              { key: 'total', label: 'الإجمالي', align: 'center' },
              { key: 'lastActivityFormatted', label: 'آخر نشاط' },
            ],
            rows: techRows,
            emptyText: 'لا توجد عمليات مسجلة للفنيين خلال الفترة المحددة',
          },
          {
            title: 'قائمة السائقين والمركبات المعينة',
            columns: [
              { key: 'name', label: 'اسم السائق' },
              { key: 'phone', label: 'رقم الهاتف' },
              { key: 'licenseNumber', label: 'رقم الرخصة' },
              { key: 'vehiclesCount', label: 'عدد المركبات', align: 'center' },
              { key: 'vehiclePlates', label: 'المركبات المعينة' },
              { key: 'mountedTiresCount', label: 'العجلات بعهدته', align: 'center' },
            ],
            rows: driverRows,
            emptyText: 'لا يوجد سائقون مسجلون حالياً',
          },
        ],
      };
    },
    [
      vehicles.length,
      vehiclesById,
      driversById,
      tires.length,
      mountedTires.length,
      stockTires.length,
      allScrappedTires.length,
      periodLogs,
      kpis,
      workspaceName,
      dateRange.label,
      currentUserName,
      conditionBreakdown,
      brandBreakdown,
      scrapReasonBreakdown,
      stockBrandFilter,
      stockSizeFilter,
      stockConditionFilter,
      stockRows,
      stockSizeSummary,
      installViewMode,
      installVehicleFilter,
      installBrandFilter,
      installSizeFilter,
      installTechFilter,
      installationRows,
      fleetRows,
      inventoryRows,
      maintenanceVehicleFilter,
      maintenanceRows,
      scrapSourceFilter,
      scrapBrandFilter,
      scrapSizeFilter,
      scrapRows,
      filteredScrapReasonSummary,
      drivers.length,
      driverRows,
      techRows,
    ]
  );

  // Download handlers
  const handleDownloadCsv = useCallback(
    (tab: ReportTab, overrideVehicleId?: string) => {
      const payload = buildReportPayload(tab, overrideVehicleId);
      const vehicleSlug = overrideVehicleId
        ? `_${(vehiclesById[overrideVehicleId]?.plateNumber || 'vehicle').replace(/\s+/g, '-')}`
        : tab === 'maintenance' && selectedMaintenanceVehicle
        ? `_${selectedMaintenanceVehicle.plateNumber.replace(/\s+/g, '-')}`
        : '';
      const fileSlug = `workshop_${tab}${vehicleSlug}_report`;

      if (payload.sections.length === 1) {
        const sec = payload.sections[0];
        downloadCsvReport(fileSlug, sec.columns, sec.rows, [
          ['الورشة', payload.storeName],
          ['التقرير', payload.reportTitle],
          ['التفاصيل', payload.reportSubtitle],
          ['الفترة', payload.periodLabel],
          ['تاريخ الإصدار', format(payload.generatedAt, 'yyyy/MM/dd HH:mm')],
          ['أُعد بواسطة', payload.generatedBy],
        ]);
      } else {
        downloadMultiSectionCsvReport(fileSlug, payload);
      }

      notifyDownload(`تم تنزيل "${payload.reportTitle}" بصيغة CSV (Excel)`);
    },
    [buildReportPayload, vehiclesById, selectedMaintenanceVehicle, notifyDownload]
  );

  const handleDownloadHtml = useCallback(
    (tab: ReportTab, overrideVehicleId?: string) => {
      const payload = buildReportPayload(tab, overrideVehicleId);
      const vehicleSlug = overrideVehicleId
        ? `_${(vehiclesById[overrideVehicleId]?.plateNumber || 'vehicle').replace(/\s+/g, '-')}`
        : tab === 'maintenance' && selectedMaintenanceVehicle
        ? `_${selectedMaintenanceVehicle.plateNumber.replace(/\s+/g, '-')}`
        : '';
      downloadFormattedHtmlReport(`workshop_${tab}${vehicleSlug}_summary`, payload);
      notifyDownload(`تم تنزيل "${payload.reportTitle}" كملف منسق للطباعة (HTML)`);
    },
    [buildReportPayload, vehiclesById, selectedMaintenanceVehicle, notifyDownload]
  );

  const handleDownloadJson = useCallback(
    (tab: ReportTab) => {
      const payload = buildReportPayload(tab);
      downloadJsonReport(`workshop_${tab}_data`, {
        storeName: payload.storeName,
        reportTitle: payload.reportTitle,
        reportSubtitle: payload.reportSubtitle,
        period: payload.periodLabel,
        generatedAt: payload.generatedAt.toISOString(),
        generatedBy: payload.generatedBy,
        metrics: payload.metrics,
        sections: payload.sections.map((s) => ({
          title: s.title,
          count: s.rows.length,
          rows: s.rows,
        })),
      });
      notifyDownload(`تم تنزيل "${payload.reportTitle}" بصيغة JSON`);
    },
    [buildReportPayload, notifyDownload]
  );

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const resetActiveTabFilters = useCallback(() => {
    setSearchQuery('');
    if (activeTab === 'stock') {
      setStockBrandFilter('all');
      setStockSizeFilter('all');
      setStockConditionFilter('all');
      setDatePreset('all');
    } else if (activeTab === 'installations') {
      setInstallViewMode('history');
      setInstallVehicleFilter('all');
      setInstallBrandFilter('all');
      setInstallSizeFilter('all');
      setInstallTechFilter('all');
      setDatePreset('all');
    } else if (activeTab === 'fleet') {
      setVehicleTypeFilter('all');
    } else if (activeTab === 'inventory') {
      setTireStatusFilter('all');
      setTireConditionFilter('all');
      setInventoryBrandFilter('all');
      setInventorySizeFilter('all');
      setDatePreset('all');
    } else if (activeTab === 'maintenance') {
      setMaintenanceVehicleFilter('all');
      setLogActionFilter('all');
      setDatePreset('all');
    } else if (activeTab === 'scrap') {
      setScrapSourceFilter('all');
      setScrapBrandFilter('all');
      setScrapSizeFilter('all');
      setDatePreset('all');
    }
  }, [activeTab]);

  const hasActiveFilters = useMemo(() => {
    if (searchQuery.trim() !== '') return true;
    if (datePreset !== 'all') return true;
    if (activeTab === 'stock') {
      return (
        stockBrandFilter !== 'all' ||
        stockSizeFilter !== 'all' ||
        stockConditionFilter !== 'all'
      );
    }
    if (activeTab === 'installations') {
      return (
        installViewMode !== 'history' ||
        installVehicleFilter !== 'all' ||
        installBrandFilter !== 'all' ||
        installSizeFilter !== 'all' ||
        installTechFilter !== 'all'
      );
    }
    if (activeTab === 'fleet') return vehicleTypeFilter !== 'all';
    if (activeTab === 'inventory') {
      return (
        tireStatusFilter !== 'all' ||
        tireConditionFilter !== 'all' ||
        inventoryBrandFilter !== 'all' ||
        inventorySizeFilter !== 'all'
      );
    }
    if (activeTab === 'maintenance') {
      return maintenanceVehicleFilter !== 'all' || logActionFilter !== 'all';
    }
    if (activeTab === 'scrap') {
      return (
        scrapSourceFilter !== 'all' ||
        scrapBrandFilter !== 'all' ||
        scrapSizeFilter !== 'all'
      );
    }
    return false;
  }, [
    activeTab,
    searchQuery,
    datePreset,
    stockBrandFilter,
    stockSizeFilter,
    stockConditionFilter,
    installViewMode,
    installVehicleFilter,
    installBrandFilter,
    installSizeFilter,
    installTechFilter,
    vehicleTypeFilter,
    tireStatusFilter,
    tireConditionFilter,
    inventoryBrandFilter,
    inventorySizeFilter,
    maintenanceVehicleFilter,
    logActionFilter,
    scrapSourceFilter,
    scrapBrandFilter,
    scrapSizeFilter,
  ]);

  const activeTabMeta = REPORT_TABS.find((t) => t.id === activeTab) || REPORT_TABS[0];

  const activeRecordCount = useMemo(() => {
    switch (activeTab) {
      case 'summary':
        return vehicles.length + tires.length + periodLogs.length;
      case 'invoices':
        return vouchers.length;
      case 'stock':
        return stockRows.length;
      case 'installations':
        return installationRows.length;
      case 'fleet':
        return fleetRows.length;
      case 'inventory':
        return inventoryRows.length;
      case 'maintenance':
        return maintenanceRows.length;
      case 'scrap':
        return scrapRows.length;
      case 'team':
        return driverRows.length + techRows.length;
    }
  }, [
    activeTab,
    vehicles.length,
    tires.length,
    periodLogs.length,
    vouchers.length,
    stockRows.length,
    installationRows.length,
    fleetRows.length,
    inventoryRows.length,
    maintenanceRows.length,
    scrapRows.length,
    driverRows.length,
    techRows.length,
  ]);

  const handleTabSelect = useCallback(
    (tabId: ReportTab) => {
      setActiveTab(tabId);
      setSearchQuery('');
      const nextParams = new URLSearchParams(searchParams);
      if (tabId === 'summary') {
        nextParams.delete('tab');
        nextParams.delete('vouchers');
      } else {
        nextParams.set('tab', tabId);
        if (tabId !== 'invoices') {
          nextParams.delete('vouchers');
        }
      }
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const handleInvoiceSelectionChange = useCallback(
    (selectedIds: string[]) => {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('tab', 'invoices');
      if (selectedIds.length > 0) {
        nextParams.set('vouchers', selectedIds.join(','));
      } else {
        nextParams.delete('vouchers');
      }
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const editionStr = useMemo(() => format(new Date(), 'dd/MM/yyyy'), []);

  const brandTotals = useMemo(
    () =>
      brandBreakdown.reduce(
        (acc, b) => ({
          total: acc.total + b.total,
          mounted: acc.mounted + b.mounted,
          stock: acc.stock + b.stock,
          scrap: acc.scrap + b.scrap,
        }),
        { total: 0, mounted: 0, stock: 0, scrap: 0 }
      ),
    [brandBreakdown]
  );

  const fleetTotals = useMemo(
    () =>
      fleetRows.reduce(
        (acc, r) => ({
          mountedCount: acc.mountedCount + r.mountedCount,
          totalSlots: acc.totalSlots + r.totalSlots,
          emptySlots: acc.emptySlots + r.emptySlots,
          alertCount: acc.alertCount + r.alertCount,
        }),
        { mountedCount: 0, totalSlots: 0, emptySlots: 0, alertCount: 0 }
      ),
    [fleetRows]
  );

  const inventoryTotals = useMemo(
    () =>
      inventoryRows.reduce(
        (acc, r) => ({
          mounted: acc.mounted + (r.status === 'mounted' ? 1 : 0),
          stock: acc.stock + (r.status === 'stock' ? 1 : 0),
          scrap: acc.scrap + (r.status === 'scrap' ? 1 : 0),
        }),
        { mounted: 0, stock: 0, scrap: 0 }
      ),
    [inventoryRows]
  );

  const techTotals = useMemo(
    () =>
      techRows.reduce(
        (acc, r) => ({
          install: acc.install + r.install,
          remove: acc.remove + r.remove,
          rotate: acc.rotate + r.rotate,
          add: acc.add + r.add,
          scrap: acc.scrap + r.scrap,
          total: acc.total + r.total,
        }),
        { install: 0, remove: 0, rotate: 0, add: 0, scrap: 0, total: 0 }
      ),
    [techRows]
  );

  const driverTotals = useMemo(
    () =>
      driverRows.reduce(
        (acc, r) => ({
          vehiclesCount: acc.vehiclesCount + r.vehiclesCount,
          mountedTiresCount: acc.mountedTiresCount + r.mountedTiresCount,
        }),
        { vehiclesCount: 0, mountedTiresCount: 0 }
      ),
    [driverRows]
  );

  const activeSheetTitle =
    activeTab === 'maintenance' && selectedMaintenanceVehicle
      ? `سجل صيانة المركبة — ${selectedMaintenanceVehicle.plateNumber}`
      : activeTab === 'summary'
      ? 'الملخص التنفيذي الشامل لورشة الإطارات'
      : activeTabMeta.label;

  return (
    <div className="space-y-6 print:space-y-0" dir="rtl">
      {/* Screen Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-1">التقارير والملخصات</h1>
          <p className="text-slate-500 text-sm">
            تصدير قائمة عجلات المخزن، سجل صيانة المركبات، وسجل الإتلاف مع الفلترة حسب الماركة والمقاس والتاريخ
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => fetchAllData(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-700 hover:bg-[#fff7ed] hover:border-[#f7c593] rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>تحديث البيانات</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadHtml('summary')}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#9b1c1c] hover:bg-[#7f1d1d] text-white rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>تنزيل الملخص الشامل</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {downloadNotice && (
        <div
          role="status"
          className="flex items-center gap-2.5 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm font-medium print:hidden"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{downloadNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-sm print:hidden"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchAllData(true)}
            className="text-xs font-semibold text-rose-700 underline whitespace-nowrap shrink-0"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Date Range Control Bar (hidden on invoices tab) */}
      {activeTab !== 'invoices' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 ml-2">
              <Calendar className="w-4 h-4 text-[#9b1c1c]" />
              <span>الفترة الزمنية</span>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl flex-wrap">
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDatePreset(preset.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    datePreset === preset.id
                      ? 'bg-[#9b1c1c] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#9b1c1c]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {datePreset === 'custom' ? (
            <div className="flex items-center gap-3 flex-wrap">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <span>من</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#c85a11] focus:bg-white"
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <span>إلى</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#c85a11] focus:bg-white"
                />
              </label>
            </div>
          ) : (
            <div className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              النطاق النشط: <span className="font-semibold text-[#7f1d1d]">{dateRange.label}</span>
            </div>
          )}
        </div>
      )}

      {/* KPI Summary Strip (always hidden on print so A4 sheet prints cleanly) */}
      <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-200 print:hidden">
        {loading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="p-5 space-y-2.5 animate-pulse">
              <div className="h-3.5 w-28 bg-slate-100 rounded" />
              <div className="h-7 w-16 bg-slate-200 rounded" />
              <div className="h-3 w-40 bg-slate-100 rounded" />
            </div>
          ))
        ) : (
          <>
            <div className="p-5">
              <p className="text-xs font-semibold text-slate-500 mb-1.5">المركبات والمقطورات</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{vehicles.length}</p>
              <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
                {kpis.tractors} تريلا · {kpis.trucks} شاحنة · {kpis.trailers} مقطورة
                {kpis.others > 0 ? ` · ${kpis.others} أخرى` : ''}
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-semibold text-slate-500 mb-1.5">إجمالي العجلات المسجلة</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{tires.length}</p>
              <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
                {mountedTires.length} مركبة · {stockTires.length} بالمخزن · {allScrappedTires.length} متلفة
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-semibold text-slate-500 mb-1.5">تغطية عجلات الأسطول</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{kpis.coveragePct}%</p>
              <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
                {kpis.mountedOnKnownVehicles} من {kpis.totalRequiredSlots} موقع · {kpis.emptySlots} شاغر
              </p>
            </div>

            <div className="p-5">
              <p className="text-xs font-semibold text-slate-500 mb-1.5">عمليات الصيانة بالفترة</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{periodLogs.length}</p>
              <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
                {kpis.actionCounts.install} تركيب · {kpis.actionCounts.remove} فك ·{' '}
                {kpis.actionCounts.rotate} تدوير · {kpis.actionCounts.scrap} إتلاف
              </p>
            </div>
          </>
        )}
      </div>

      {/* Report Navigation Tabs */}
      <div className="border-b border-slate-200 overflow-x-auto print:hidden">
        <nav className="flex items-center gap-1 min-w-max" aria-label="أنواع التقارير">
          {REPORT_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabSelect(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-[#9b1c1c] text-[#9b1c1c]'
                    : 'border-transparent text-slate-500 hover:text-[#7f1d1d] hover:border-[#f7c593]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Report Container */}
      {activeTab === 'invoices' ? (
        <InvoiceDistributionReport
          vouchers={vouchers}
          tires={tires}
          logs={logs}
          vehicles={vehicles}
          drivers={drivers}
          storeName={workspaceName}
          preparedBy={currentUserName}
          initialVoucherIds={initialInvoiceVoucherIds}
          loading={loading}
          onNotify={notifyDownload}
          onSelectionChange={handleInvoiceSelectionChange}
        />
      ) : (
        <div className="space-y-5 print:space-y-0">
          {/* Action Toolbar & Contextual Filters (Hidden on Print) */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
            <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{activeSheetTitle}</h2>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {activeTabMeta.description} · {activeRecordCount} سجل
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#9b1c1c] hover:bg-[#7f1d1d] text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadHtml(activeTab)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#c85a11] hover:bg-[#a94a0d] text-white rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <FileText className="w-4 h-4" />
                  <span>ملف طباعة (HTML)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv(activeTab)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-[#fff7ed] text-slate-700 border border-slate-200 hover:border-[#f7c593] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  <span>تصدير Excel (CSV)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadJson(activeTab)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-[#fff7ed] text-slate-700 border border-slate-200 hover:border-[#f7c593] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <FileJson className="w-4 h-4 text-[#c85a11]" />
                  <span>JSON</span>
                </button>
              </div>
            </div>

            {/* Contextual Filter Row */}
            {activeTab !== 'summary' && (
              <div className="px-5 py-3.5 bg-[#fffbf7] flex flex-col lg:flex-row lg:items-center gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[210px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeTab === 'stock'
                        ? 'بحث بالرقم التسلسلي أو الماركة أو المقاس...'
                        : activeTab === 'installations'
                        ? 'بحث برقم العجلة، رقم لوحة المركبة، الماركة أو الفني...'
                        : activeTab === 'maintenance'
                        ? 'بحث برقم العجلة، الفني، السائق أو الملاحظات...'
                        : activeTab === 'scrap'
                        ? 'بحث برقم العجلة، السبب، الفني أو المركبة...'
                        : 'تصفية سريعة داخل التقرير...'
                    }
                    className="w-full pr-10 pl-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                  />
                </div>

                {activeTab === 'stock' && (
                  <>
                    <select
                      value={stockBrandFilter}
                      onChange={(e) => setStockBrandFilter(e.target.value)}
                      aria-label="تصفية عجلات المخزن حسب الماركة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الماركات</option>
                      {stockBrands.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                    </select>
                    <select
                      value={stockSizeFilter}
                      onChange={(e) => setStockSizeFilter(e.target.value)}
                      aria-label="تصفية عجلات المخزن حسب المقاس"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل المقاسات</option>
                      {stockSizes.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                    <select
                      value={stockConditionFilter}
                      onChange={(e) => setStockConditionFilter(e.target.value)}
                      aria-label="تصفية عجلات المخزن حسب الحالة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الحالات</option>
                      {TIRE_CONDITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {activeTab === 'installations' && (
                  <>
                    <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setInstallViewMode('history')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          installViewMode === 'history'
                            ? 'bg-white text-[#9b1c1c] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        كل عمليات التركيب
                      </button>
                      <button
                        type="button"
                        onClick={() => setInstallViewMode('mounted_only')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          installViewMode === 'mounted_only'
                            ? 'bg-white text-[#9b1c1c] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        المركبة حالياً فقط
                      </button>
                    </div>
                    <select
                      value={installVehicleFilter}
                      onChange={(e) => setInstallVehicleFilter(e.target.value)}
                      aria-label="تصفية سجل التركيب حسب المركبة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">جميع المركبات ({vehicles.length})</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plateNumber} — {VEHICLE_TYPE_LABELS[v.type] || v.type}
                        </option>
                      ))}
                    </select>
                    <select
                      value={installBrandFilter}
                      onChange={(e) => setInstallBrandFilter(e.target.value)}
                      aria-label="تصفية سجل التركيب حسب الماركة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الماركات</option>
                      {allBrands.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                    </select>
                    <select
                      value={installSizeFilter}
                      onChange={(e) => setInstallSizeFilter(e.target.value)}
                      aria-label="تصفية سجل التركيب حسب المقاس"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل المقاسات</option>
                      {allSizes.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                    <select
                      value={installTechFilter}
                      onChange={(e) => setInstallTechFilter(e.target.value)}
                      aria-label="تصفية سجل التركيب حسب الفني"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الفنيين</option>
                      {installTechNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {activeTab === 'fleet' && (
                  <select
                    value={vehicleTypeFilter}
                    onChange={(e) => setVehicleTypeFilter(e.target.value)}
                    aria-label="تصفية حسب نوع المركبة"
                    className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                  >
                    <option value="all">جميع الأنواع</option>
                    {VEHICLE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.shortLabel}
                      </option>
                    ))}
                  </select>
                )}

                {activeTab === 'inventory' && (
                  <>
                    <select
                      value={tireStatusFilter}
                      onChange={(e) => setTireStatusFilter(e.target.value)}
                      aria-label="تصفية حسب وضع العجلة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الأوضاع</option>
                      <option value="mounted">مركبة على مركبة</option>
                      <option value="stock">في المخزن</option>
                      <option value="scrap">متلفة</option>
                    </select>
                    <select
                      value={inventoryBrandFilter}
                      onChange={(e) => setInventoryBrandFilter(e.target.value)}
                      aria-label="تصفية حسب الماركة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الماركات</option>
                      {allBrands.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                    </select>
                    <select
                      value={inventorySizeFilter}
                      onChange={(e) => setInventorySizeFilter(e.target.value)}
                      aria-label="تصفية حسب المقاس"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل المقاسات</option>
                      {allSizes.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                    <select
                      value={tireConditionFilter}
                      onChange={(e) => setTireConditionFilter(e.target.value)}
                      aria-label="تصفية حسب الحالة الفنية"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الحالات الفنية</option>
                      {TIRE_CONDITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {activeTab === 'maintenance' && (
                  <>
                    <select
                      value={maintenanceVehicleFilter}
                      onChange={(e) => setMaintenanceVehicleFilter(e.target.value)}
                      aria-label="اختر المركبة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">جميع المركبات ({vehicles.length})</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plateNumber} — {VEHICLE_TYPE_LABELS[v.type] || v.type}
                        </option>
                      ))}
                    </select>
                    <select
                      value={logActionFilter}
                      onChange={(e) => setLogActionFilter(e.target.value)}
                      aria-label="تصفية حسب نوع الإجراء"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الإجراءات</option>
                      {Object.entries(LOG_ACTION_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {activeTab === 'scrap' && (
                  <>
                    <select
                      value={scrapSourceFilter}
                      onChange={(e) => setScrapSourceFilter(e.target.value)}
                      aria-label="تصفية سجل الإتلاف حسب المصدر"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل المصادر</option>
                      <option value="stock">المخزن فقط</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          مركبة: {v.plateNumber}
                        </option>
                      ))}
                    </select>
                    <select
                      value={scrapBrandFilter}
                      onChange={(e) => setScrapBrandFilter(e.target.value)}
                      aria-label="تصفية سجل الإتلاف حسب الماركة"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل الماركات</option>
                      {scrapBrands.map((brand) => (
                        <option key={brand} value={brand}>
                          {brand}
                        </option>
                      ))}
                    </select>
                    <select
                      value={scrapSizeFilter}
                      onChange={(e) => setScrapSizeFilter(e.target.value)}
                      aria-label="تصفية سجل الإتلاف حسب المقاس"
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c85a11]"
                    >
                      <option value="all">كل المقاسات</option>
                      {scrapSizes.map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetActiveTabFilters}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#7f1d1d] hover:bg-[#f9cfa6]/50 rounded-xl transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إعادة ضبط</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Official Unified A4 Report Sheet (Screen Preview & Direct Print) */}
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 space-y-3 animate-pulse print:hidden">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-10 bg-slate-100 rounded-lg" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
              <article
                dir="rtl"
                lang="ar"
                className="invoice-report-sheet max-w-[960px] min-w-[680px] mx-auto bg-white px-5 pt-4.5 pb-6 rounded-xl border border-slate-200 shadow-sm text-[#111827] text-[11px] leading-[1.45] [print-color-adjust:exact] [-webkit-print-color-adjust:exact] print:max-w-none print:min-w-0 print:mx-0 print:p-0 print:rounded-none print:border-none print:shadow-none"
              >
                {/* Top Peach Strip */}
                <div className="bg-[#f7c593] text-[#8b1e1e] px-3.5 py-2 flex items-center justify-between font-extrabold text-[13px] mb-1">
                  <span>{workspaceName}</span>
                  <span className="text-[11px] font-bold text-[#7c2d12] tabular-nums">
                    تاريخ الإصدار : {editionStr}
                  </span>
                </div>

                {/* Dark Maroon Title Banner */}
                <div className="bg-[#9b1c1c] text-white text-center px-3.5 py-2.5 mb-3">
                  <h1 className="m-0 text-[15px] font-extrabold tracking-[0.01em] text-white">
                    {activeSheetTitle}
                  </h1>
                  <div className="mt-0.5 text-[10.5px] text-[#fde8e8] font-medium tabular-nums">
                    {activeTabMeta.description} &nbsp;·&nbsp; الفترة: {dateRange.label} &nbsp;·&nbsp;{' '}
                    {activeRecordCount} سجل
                  </div>
                </div>

                {/* ================= TAB 1: SUMMARY ================= */}
                {activeTab === 'summary' && (
                  <div className="space-y-4">
                    {/* Warm KPI Cards Inside Sheet */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="bg-[#fff7ed] border border-[#f7c593] border-t-[3px] border-t-[#9b1c1c] rounded-md px-3 py-2.5">
                        <p className="text-[10.5px] font-bold text-[#7c2d12]">المركبات والمقطورات</p>
                        <p className="text-[18px] font-extrabold text-[#0f172a] tabular-nums mt-0.5 leading-tight">
                          {vehicles.length}
                        </p>
                        <p className="text-[9.5px] text-slate-600 tabular-nums mt-1">
                          {kpis.tractors} تريلا · {kpis.trucks} شاحنة · {kpis.trailers} مقطورة
                          {kpis.others > 0 ? ` · ${kpis.others} أخرى` : ''}
                        </p>
                      </div>
                      <div className="bg-[#fff7ed] border border-[#f7c593] border-t-[3px] border-t-[#9b1c1c] rounded-md px-3 py-2.5">
                        <p className="text-[10.5px] font-bold text-[#7c2d12]">إجمالي العجلات</p>
                        <p className="text-[18px] font-extrabold text-[#0f172a] tabular-nums mt-0.5 leading-tight">
                          {tires.length}
                        </p>
                        <p className="text-[9.5px] text-slate-600 tabular-nums mt-1">
                          {mountedTires.length} مركبة · {stockTires.length} مخزن · {allScrappedTires.length} متلفة
                        </p>
                      </div>
                      <div className="bg-[#fff7ed] border border-[#f7c593] border-t-[3px] border-t-[#9b1c1c] rounded-md px-3 py-2.5">
                        <p className="text-[10.5px] font-bold text-[#7c2d12]">تغطية الأسطول</p>
                        <p className="text-[18px] font-extrabold text-[#0f172a] tabular-nums mt-0.5 leading-tight">
                          {kpis.coveragePct}%
                        </p>
                        <p className="text-[9.5px] text-slate-600 tabular-nums mt-1">
                          {kpis.mountedOnKnownVehicles} من {kpis.totalRequiredSlots} موقع · {kpis.emptySlots} شاغر
                        </p>
                      </div>
                      <div className="bg-[#fff7ed] border border-[#f7c593] border-t-[3px] border-t-[#9b1c1c] rounded-md px-3 py-2.5">
                        <p className="text-[10.5px] font-bold text-[#7c2d12]">عمليات الصيانة</p>
                        <p className="text-[18px] font-extrabold text-[#0f172a] tabular-nums mt-0.5 leading-tight">
                          {periodLogs.length}
                        </p>
                        <p className="text-[9.5px] text-slate-600 tabular-nums mt-1">
                          {kpis.actionCounts.install} تركيب · {kpis.actionCounts.remove} فك · {kpis.actionCounts.scrap} إتلاف
                        </p>
                      </div>
                    </div>

                    {/* Section 1: Active Tire Conditions */}
                    <section className="[break-inside:avoid] [page-break-inside:avoid]">
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>توزيع العجلات النشطة حسب الحالة الفنية</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {mountedTires.length + stockTires.length} عجلة نشطة
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] w-[28%]">
                              الحالة الفنية
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] w-[42%]">
                              مؤشر التوزيع
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center w-[15%]">
                              العدد
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center w-[15%]">
                              النسبة
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {conditionBreakdown.map((item) => {
                            const barColor =
                              item.value === 'new'
                                ? 'bg-emerald-600'
                                : item.value === 'used'
                                ? 'bg-[#c85a11]'
                                : item.value === 'worn'
                                ? 'bg-amber-500'
                                : 'bg-[#9b1c1c]';
                            return (
                              <tr
                                key={item.value}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2.5 py-[6px] font-bold text-[#0f172a]">
                                  {item.label}
                                </td>
                                <td className="px-2.5 py-[6px]">
                                  <div className="h-2 bg-[#f1f5f9] rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${barColor}`}
                                      style={{ width: `${item.pct}%` }}
                                    />
                                  </div>
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-bold text-[#0f172a]">
                                  {item.count}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-semibold text-slate-700">
                                  {item.pct}%
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={2} className="px-2.5 py-[6px]">
                              مجموع العجلات النشطة
                            </td>
                            <td className="px-2.5 py-[6px] text-center">
                              {mountedTires.length + stockTires.length}
                            </td>
                            <td className="px-2.5 py-[6px] text-center">
                              {mountedTires.length + stockTires.length > 0 ? '100%' : '0%'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    {/* Section 2: Maintenance Operations Breakdown */}
                    <section className="[break-inside:avoid] [page-break-inside:avoid]">
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>توزيع عمليات الصيانة خلال الفترة</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {periodLogs.length} عملية
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              نوع العملية
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center w-[22%]">
                              عدد العمليات
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center w-[22%]">
                              النسبة من الإجمالي
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(LOG_ACTION_LABELS).map(([key, label]) => {
                            const count =
                              kpis.actionCounts[key as keyof typeof kpis.actionCounts] || 0;
                            const pct =
                              periodLogs.length > 0
                                ? Math.round((count / periodLogs.length) * 100)
                                : 0;
                            return (
                              <tr
                                key={key}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2.5 py-[6px] font-semibold text-[#1e293b]">
                                  {label}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-bold text-[#0f172a]">
                                  {count}
                                </td>
                                <td className="px-2.5 py-[6px] text-center text-slate-600">
                                  {pct}%
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td className="px-2.5 py-[6px]">إجمالي عمليات الصيانة بالفترة</td>
                            <td className="px-2.5 py-[6px] text-center">{periodLogs.length}</td>
                            <td className="px-2.5 py-[6px] text-center">
                              {periodLogs.length > 0 ? '100%' : '0%'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    {/* Section 3: Brand Breakdown */}
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>ملخص المخزون والأسطول حسب الماركة</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {brandBreakdown.length} ماركة
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              الماركة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              الإجمالي
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              مركبة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              في المخزن
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              متلفة
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {brandBreakdown.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                                لا توجد عجلات مسجلة بعد
                              </td>
                            </tr>
                          ) : (
                            brandBreakdown.map((b) => (
                              <tr
                                key={b.brand}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2.5 py-[6px] font-bold text-[#0f172a]">
                                  {b.brand}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-extrabold text-[#0f172a]">
                                  {b.total}
                                </td>
                                <td className="px-2.5 py-[6px] text-center text-slate-700">
                                  {b.mounted}
                                </td>
                                <td className="px-2.5 py-[6px] text-center text-slate-700">
                                  {b.stock}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-semibold text-[#9b1c1c]">
                                  {b.scrap}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td className="px-2.5 py-[6px]">
                              مجموع جميع الماركات ({brandBreakdown.length})
                            </td>
                            <td className="px-2.5 py-[6px] text-center">{brandTotals.total}</td>
                            <td className="px-2.5 py-[6px] text-center">{brandTotals.mounted}</td>
                            <td className="px-2.5 py-[6px] text-center">{brandTotals.stock}</td>
                            <td className="px-2.5 py-[6px] text-center text-[#9b1c1c]">
                              {brandTotals.scrap}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    {/* Section 4: Scrap Reasons */}
                    <section className="[break-inside:avoid] [page-break-inside:avoid]">
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>أسباب الإتلاف المسجلة خلال الفترة</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {periodScrappedTires.length} عجلة متلفة
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              سبب الإتلاف
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center w-[20%]">
                              العدد
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center w-[20%]">
                              النسبة
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {scrapReasonBreakdown.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="px-4 py-6 text-center text-slate-400">
                                لا توجد عمليات إتلاف مسجلة خلال الفترة المحددة
                              </td>
                            </tr>
                          ) : (
                            scrapReasonBreakdown.map((item) => {
                              const pct =
                                periodScrappedTires.length > 0
                                  ? Math.round((item.count / periodScrappedTires.length) * 100)
                                  : 0;
                              return (
                                <tr
                                  key={item.reason}
                                  className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                                >
                                  <td className="px-2.5 py-[6px] text-[#1e293b] font-medium">
                                    {item.reason}
                                  </td>
                                  <td className="px-2.5 py-[6px] text-center font-bold text-[#9b1c1c]">
                                    {item.count}
                                  </td>
                                  <td className="px-2.5 py-[6px] text-center text-slate-600">
                                    {pct}%
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td className="px-2.5 py-[6px]">إجمالي العجلات المتلفة بالفترة</td>
                            <td className="px-2.5 py-[6px] text-center text-[#9b1c1c]">
                              {periodScrappedTires.length}
                            </td>
                            <td className="px-2.5 py-[6px] text-center">
                              {periodScrappedTires.length > 0 ? '100%' : '0%'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    {/* Grand Total Bar */}
                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام للورشة : {tires.length} عجلة · {vehicles.length} مركبة
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        مركبة: {mountedTires.length} · مخزن: {stockTires.length} · متلفة:{' '}
                        {allScrappedTires.length} · عمليات الفترة: {periodLogs.length}
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 2: STOCK ================= */}
                {activeTab === 'stock' && (
                  <div className="space-y-4">
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>قائمة العجلات المتاحة في المخزن</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {stockRows.length} عجلة
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center w-10">
                              #
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              الرقم التسلسلي
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              الماركة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              المقاس
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              الحالة الفنية
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              تاريخ الإضافة للمخزن
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {stockRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                                لا توجد عجلات في المخزن تطابق معايير الفلترة الحالية
                              </td>
                            </tr>
                          ) : (
                            stockRows.map((row, idx) => (
                              <tr
                                key={row.id}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2.5 py-[6px] text-center text-slate-500">
                                  {idx + 1}
                                </td>
                                <td className="px-2.5 py-[6px] font-mono font-bold text-[#0f172a]">
                                  {row.serialNumber}
                                </td>
                                <td className="px-2.5 py-[6px] font-semibold text-[#1e293b]">
                                  {row.brand}
                                </td>
                                <td className="px-2.5 py-[6px] text-slate-700">{row.size}</td>
                                <td className="px-2.5 py-[6px]">
                                  <span
                                    className={`font-bold ${
                                      row.condition === 'damaged'
                                        ? 'text-rose-700'
                                        : row.condition === 'worn'
                                        ? 'text-amber-700'
                                        : row.condition === 'used'
                                        ? 'text-[#c85a11]'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {row.conditionLabel}
                                  </span>
                                </td>
                                <td className="px-2.5 py-[6px] text-center text-slate-600">
                                  {row.createdAt}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={5} className="px-2.5 py-[6px]">
                              إجمالي عجلات المخزن المطابقة
                            </td>
                            <td className="px-2.5 py-[6px] text-center">
                              {stockRows.length} عجلة
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    {stockSizeSummary.length > 0 && (
                      <section className="[break-inside:avoid] [page-break-inside:avoid]">
                        <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-2 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                          <span>ملخص الكميات المتاحة حسب الماركة والمقاس</span>
                          <span className="text-[10.5px] font-bold tabular-nums">
                            {stockSizeSummary.length} صنف
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {stockSizeSummary.map((item) => (
                            <div
                              key={`${item.brand}-${item.size}`}
                              className="px-3 py-2 bg-[#fff7ed] border border-[#f7c593] rounded-md flex items-center justify-between gap-2"
                            >
                              <span className="text-[#1e293b] truncate">
                                <strong className="text-[#7f1d1d]">{item.brand}</strong> ·{' '}
                                {item.size}
                              </span>
                              <span className="font-extrabold text-[#9b1c1c] tabular-nums shrink-0">
                                {item.count} عجلة
                              </span>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Grand Total Bar */}
                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام لعجلات المخزن : {stockRows.length} عجلة
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        عدد الأصناف: {stockSizeSummary.length} · إجمالي المخزن الكلي:{' '}
                        {stockTires.length} عجلة
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 3: INSTALLATIONS ================= */}
                {activeTab === 'installations' && (
                  <div className="space-y-4">
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>
                          {installViewMode === 'mounted_only'
                            ? 'العجلات المركبة حالياً على المركبات'
                            : 'سجل عمليات تركيب وتدوير العجلات'}
                        </span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {installationRows.length} سجل
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              رقم العجلة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الماركة والمقاس
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              المركبة المركب عليها
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] text-center">
                              الموضع
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              نوع العملية
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الفني
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              السائق
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              تاريخ التركيب
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الوضع الحالي
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {installationRows.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                                لا توجد سجلات تركيب تطابق معايير الفلترة الحالية
                              </td>
                            </tr>
                          ) : (
                            installationRows.map((row) => (
                              <tr
                                key={row.id}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2 py-[6px] font-mono font-bold text-[#0f172a]">
                                  {row.tireSerial}
                                </td>
                                <td className="px-2 py-[6px]">
                                  <div className="font-semibold text-[#1e293b]">{row.brand}</div>
                                  <div className="text-[10px] text-slate-500">{row.size}</div>
                                </td>
                                <td className="px-2 py-[6px]">
                                  <div className="font-extrabold text-[#9b1c1c]">
                                    {row.vehiclePlate}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {row.vehicleType}
                                  </div>
                                </td>
                                <td className="px-2 py-[6px] text-center text-slate-700 font-semibold">
                                  {row.position}
                                </td>
                                <td className="px-2 py-[6px] font-semibold text-slate-700">
                                  {row.installType}
                                </td>
                                <td className="px-2 py-[6px] text-slate-800 font-medium">
                                  {row.techName}
                                </td>
                                <td className="px-2 py-[6px] text-slate-600">{row.driverName}</td>
                                <td className="px-2 py-[6px] text-[10px] text-slate-600 whitespace-nowrap">
                                  {row.installDate}
                                </td>
                                <td className="px-2 py-[6px]">
                                  <span
                                    className={`font-bold ${
                                      row.currentStatusTone === 'active'
                                        ? 'text-emerald-700'
                                        : row.currentStatusTone === 'moved'
                                        ? 'text-[#c85a11]'
                                        : row.currentStatusTone === 'scrap'
                                        ? 'text-[#9b1c1c]'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {row.currentStatusLabel}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={8} className="px-2 py-[6px]">
                              إجمالي سجلات التركيب المعروضة
                            </td>
                            <td className="px-2 py-[6px] text-center">
                              {installationRows.length} سجل
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام لسجل التركيب : {installationRows.length} سجل
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        مركبة حالياً:{' '}
                        {installationRows.filter((r) => r.currentStatusTone === 'active').length} ·
                        الفترة: {dateRange.label}
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 4: FLEET ================= */}
                {activeTab === 'fleet' && (
                  <div className="space-y-4">
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>حالة الأسطول والمركبات وتغطية المواقع</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {fleetRows.length} مركبة
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              رقم اللوحة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              النوع
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              مخطط العجلات
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              السائق
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              المركبة / الإجمالي
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              الشاغرة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              الحالة التشغيلية
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-left print:hidden">
                              سجل الصيانة
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {fleetRows.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                                لا توجد مركبات مطابقة لمعايير التصفية الحالية
                              </td>
                            </tr>
                          ) : (
                            fleetRows.map((row) => (
                              <tr
                                key={row.id}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2.5 py-[6px] font-extrabold text-[#9b1c1c]">
                                  {row.plateNumber}
                                </td>
                                <td className="px-2.5 py-[6px] text-slate-700">{row.typeLabel}</td>
                                <td className="px-2.5 py-[6px] text-slate-600">{row.layoutName}</td>
                                <td className="px-2.5 py-[6px] text-slate-800 font-medium">
                                  {row.driverName}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-bold text-[#0f172a]">
                                  {row.mountedCount} / {row.totalSlots}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-semibold text-slate-700">
                                  {row.emptySlots}
                                </td>
                                <td className="px-2.5 py-[6px]">
                                  <span
                                    className={`font-bold ${
                                      row.alertCount > 0
                                        ? 'text-[#9b1c1c]'
                                        : row.emptySlots > 0
                                        ? 'text-[#c85a11]'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {row.readiness}
                                  </span>
                                </td>
                                <td className="px-2.5 py-[6px] text-left print:hidden">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setMaintenanceVehicleFilter(row.id);
                                        setActiveTab('maintenance');
                                      }}
                                      className="px-2 py-1 text-[10.5px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                                    >
                                      عرض ({row.vehicleLogsCount})
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadCsv('maintenance', row.id)}
                                      title={`تنزيل سجل صيانة ${row.plateNumber} (CSV)`}
                                      className="px-2 py-1 text-[10.5px] font-bold text-[#7f1d1d] bg-[#fff7ed] hover:bg-[#f9cfa6] border border-[#f7c593] rounded-md transition-colors whitespace-nowrap shrink-0"
                                    >
                                      CSV
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadHtml('maintenance', row.id)}
                                      title={`تنزيل ملخص صيانة ${row.plateNumber} للطباعة`}
                                      className="px-2 py-1 text-[10.5px] font-bold text-white bg-[#c85a11] hover:bg-[#a94a0d] rounded-md transition-colors whitespace-nowrap shrink-0"
                                    >
                                      ملخص
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={4} className="px-2.5 py-[6px]">
                              مجموع الأسطول ({fleetRows.length} مركبة)
                            </td>
                            <td className="px-2.5 py-[6px] text-center">
                              {fleetTotals.mountedCount} / {fleetTotals.totalSlots}
                            </td>
                            <td className="px-2.5 py-[6px] text-center">
                              {fleetTotals.emptySlots}
                            </td>
                            <td className="px-2.5 py-[6px] text-[#9b1c1c]">
                              {fleetTotals.alertCount > 0
                                ? `${fleetTotals.alertCount} تنبيه فني`
                                : 'لا توجد تنبيهات'}
                            </td>
                            <td className="px-2.5 py-[6px] print:hidden" />
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام للأسطول : {fleetRows.length} مركبة
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        مركبة: {fleetTotals.mountedCount} من {fleetTotals.totalSlots} موقع · شاغرة:{' '}
                        {fleetTotals.emptySlots} · تنبيهات: {fleetTotals.alertCount}
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 5: FULL INVENTORY ================= */}
                {activeTab === 'inventory' && (
                  <div className="space-y-4">
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>الجرد الشامل لجميع العجلات</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {inventoryRows.length} عجلة
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الرقم التسلسلي
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الماركة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              المقاس
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الوضع
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الحالة الفنية
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الموقع الحالي
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] text-center">
                              العداد
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px] text-center">
                              تاريخ الإضافة
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {inventoryRows.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                                لا توجد عجلات مطابقة لمعايير التصفية الحالية
                              </td>
                            </tr>
                          ) : (
                            inventoryRows.map((row) => (
                              <tr
                                key={row.id}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2 py-[6px] font-mono font-bold text-[#0f172a]">
                                  {row.serialNumber}
                                </td>
                                <td className="px-2 py-[6px] font-semibold text-[#1e293b]">
                                  {row.brand}
                                </td>
                                <td className="px-2 py-[6px] text-slate-700">{row.size}</td>
                                <td className="px-2 py-[6px] text-slate-700 font-medium">
                                  {row.statusLabel}
                                </td>
                                <td className="px-2 py-[6px]">
                                  <span
                                    className={`font-bold ${
                                      row.condition === 'damaged'
                                        ? 'text-[#9b1c1c]'
                                        : row.condition === 'worn'
                                        ? 'text-amber-700'
                                        : row.condition === 'used'
                                        ? 'text-[#c85a11]'
                                        : 'text-emerald-700'
                                    }`}
                                  >
                                    {row.conditionLabel}
                                  </span>
                                </td>
                                <td className="px-2 py-[6px] text-slate-700">{row.location}</td>
                                <td className="px-2 py-[6px] text-center text-slate-600">
                                  {row.mileage}
                                </td>
                                <td className="px-2 py-[6px] text-center text-slate-500">
                                  {row.createdAt}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={7} className="px-2 py-[6px]">
                              إجمالي العجلات في الجرد الشامل
                            </td>
                            <td className="px-2 py-[6px] text-center">
                              {inventoryRows.length} عجلة
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام للجرد : {inventoryRows.length} عجلة
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        مركبة: {inventoryTotals.mounted} · بالمخزن: {inventoryTotals.stock} · متلفة:{' '}
                        {inventoryTotals.scrap}
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 6: MAINTENANCE LOG ================= */}
                {activeTab === 'maintenance' && (
                  <div className="space-y-4">
                    {/* Selected Vehicle Warm Info Strip */}
                    {selectedMaintenanceVehicle && (
                      <div className="px-3.5 py-2.5 bg-[#fff7ed] border border-[#f7c593] rounded-md flex flex-wrap items-center justify-between gap-2 text-[11px] [break-inside:avoid] [page-break-inside:avoid]">
                        <div className="flex flex-wrap items-center gap-2 text-slate-700 tabular-nums">
                          <span className="font-extrabold text-[#9b1c1c]">
                            المركبة: {selectedMaintenanceVehicle.plateNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {VEHICLE_TYPE_LABELS[selectedMaintenanceVehicle.type] ||
                              selectedMaintenanceVehicle.type}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {VEHICLE_LAYOUTS[selectedMaintenanceVehicle.layoutType]?.name ||
                              selectedMaintenanceVehicle.layoutType}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            السائق:{' '}
                            <strong className="text-[#0f172a]">
                              {selectedMaintenanceVehicle.driverId
                                ? driversById[selectedMaintenanceVehicle.driverId]?.name || 'غير معين'
                                : 'غير معين'}
                            </strong>
                          </span>
                        </div>
                        <span className="font-extrabold text-[#7f1d1d] tabular-nums">
                          {maintenanceRows.length} عملية مطابقة
                        </span>
                      </div>
                    )}

                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>
                          {selectedMaintenanceVehicle
                            ? `سجل عمليات صيانة المركبة ${selectedMaintenanceVehicle.plateNumber}`
                            : 'سجل عمليات صيانة العجلات'}
                        </span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {maintenanceRows.length} عملية
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              التاريخ والوقت
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الإجراء
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              رقم العجلة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              المركبة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الموقع
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الفني
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              السائق
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الملاحظات
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {maintenanceRows.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                                لا توجد عمليات صيانة مسجلة ضمن المعايير المحددة
                              </td>
                            </tr>
                          ) : (
                            maintenanceRows.map((row) => (
                              <tr
                                key={row.id}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2 py-[6px] text-[10px] text-slate-600 whitespace-nowrap">
                                  {row.date}
                                </td>
                                <td className="px-2 py-[6px]">
                                  <span
                                    className={`font-bold ${
                                      row.action === 'install'
                                        ? 'text-emerald-700'
                                        : row.action === 'remove' ||
                                          row.action === 'scrap' ||
                                          row.action === 'delete'
                                        ? 'text-[#9b1c1c]'
                                        : row.action === 'rotate'
                                        ? 'text-[#c85a11]'
                                        : 'text-slate-800'
                                    }`}
                                  >
                                    {row.actionLabel}
                                  </span>
                                </td>
                                <td className="px-2 py-[6px] font-mono font-bold text-[#0f172a]">
                                  {row.tireSerial}
                                </td>
                                <td className="px-2 py-[6px] font-bold text-[#9b1c1c]">
                                  {row.vehiclePlate}
                                </td>
                                <td className="px-2 py-[6px] text-slate-700">{row.position}</td>
                                <td className="px-2 py-[6px] font-medium text-slate-800">
                                  {row.techName}
                                </td>
                                <td className="px-2 py-[6px] text-slate-600">{row.driverName}</td>
                                <td
                                  className="px-2 py-[6px] text-slate-600 max-w-[200px] break-words"
                                  title={row.notes}
                                >
                                  {row.notes}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={7} className="px-2 py-[6px]">
                              إجمالي عمليات الصيانة المعروضة
                            </td>
                            <td className="px-2 py-[6px] text-center">
                              {maintenanceRows.length} عملية
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام لعمليات الصيانة : {maintenanceRows.length} عملية
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        الفترة: {dateRange.label}
                        {selectedMaintenanceVehicle
                          ? ` · المركبة: ${selectedMaintenanceVehicle.plateNumber}`
                          : ''}
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 7: SCRAP LOG ================= */}
                {activeTab === 'scrap' && (
                  <div className="space-y-4">
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>سجل العجلات المتلفة وخروجها من الخدمة</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {scrapRows.length} عجلة
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              رقم العجلة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              الماركة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              المقاس
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              المصدر
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              القائم بالإتلاف
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              سبب الإتلاف
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2 py-[7px]">
                              تاريخ الإتلاف
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {scrapRows.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                                لا توجد عجلات متلفة مطابقة لمعايير التصفية الحالية
                              </td>
                            </tr>
                          ) : (
                            scrapRows.map((row) => (
                              <tr
                                key={row.id}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2 py-[6px] font-mono font-bold text-[#0f172a]">
                                  {row.serialNumber}
                                </td>
                                <td className="px-2 py-[6px] font-semibold text-[#1e293b]">
                                  {row.brand}
                                </td>
                                <td className="px-2 py-[6px] text-slate-700">{row.size}</td>
                                <td className="px-2 py-[6px] font-bold text-[#9b1c1c]">
                                  {row.source}
                                </td>
                                <td className="px-2 py-[6px] text-slate-700">{row.techName}</td>
                                <td
                                  className="px-2 py-[6px] text-slate-600 max-w-[220px] break-words"
                                  title={row.reason}
                                >
                                  {row.reason}
                                </td>
                                <td className="px-2 py-[6px] text-[10px] text-slate-600 whitespace-nowrap">
                                  {row.scrapDate}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={6} className="px-2 py-[6px]">
                              إجمالي العجلات المتلفة المعروضة
                            </td>
                            <td className="px-2 py-[6px] text-center text-[#9b1c1c]">
                              {scrapRows.length} عجلة
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام لسجل الإتلاف : {scrapRows.length} عجلة
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        أسباب مميزة: {filteredScrapReasonSummary.length} · الفترة: {dateRange.label}
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 8: TEAM (TECHS & DRIVERS) ================= */}
                {activeTab === 'team' && (
                  <div className="space-y-4">
                    {/* Section 1: Technicians */}
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>إنتاجية الفنيين خلال الفترة</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {techRows.length} فني
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              الفني
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              تركيب
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              فك
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              تدوير
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              إضافة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              إتلاف
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              الإجمالي
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              آخر نشاط
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {techRows.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                                لا يوجد نشاط فني مسجل خلال الفترة المحددة
                              </td>
                            </tr>
                          ) : (
                            techRows.map((row) => (
                              <tr
                                key={row.techName}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2.5 py-[6px] font-bold text-[#0f172a]">
                                  {row.techName}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-semibold text-emerald-700">
                                  {row.install}
                                </td>
                                <td className="px-2.5 py-[6px] text-center text-slate-700">
                                  {row.remove}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-semibold text-[#c85a11]">
                                  {row.rotate}
                                </td>
                                <td className="px-2.5 py-[6px] text-center text-slate-700">
                                  {row.add}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-semibold text-[#9b1c1c]">
                                  {row.scrap}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-extrabold text-[#0f172a]">
                                  {row.total}
                                </td>
                                <td className="px-2.5 py-[6px] text-[10px] text-slate-500 whitespace-nowrap">
                                  {row.lastActivityFormatted}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td className="px-2.5 py-[6px]">
                              مجموع عمليات الفنيين ({techRows.length})
                            </td>
                            <td className="px-2.5 py-[6px] text-center text-emerald-800">
                              {techTotals.install}
                            </td>
                            <td className="px-2.5 py-[6px] text-center">{techTotals.remove}</td>
                            <td className="px-2.5 py-[6px] text-center text-[#9a3412]">
                              {techTotals.rotate}
                            </td>
                            <td className="px-2.5 py-[6px] text-center">{techTotals.add}</td>
                            <td className="px-2.5 py-[6px] text-center text-[#9b1c1c]">
                              {techTotals.scrap}
                            </td>
                            <td className="px-2.5 py-[6px] text-center">{techTotals.total}</td>
                            <td className="px-2.5 py-[6px]" />
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    {/* Section 2: Drivers */}
                    <section>
                      <div className="bg-[#f9cfa6] border-[1.5px] border-[#9b1c1c] text-[#7f1d1d] font-extrabold text-[12.5px] px-3 py-1.5 mb-1.5 flex items-center justify-between [break-after:avoid] [page-break-after:avoid]">
                        <span>قائمة السائقين والمركبات المعينة</span>
                        <span className="text-[10.5px] font-bold tabular-nums">
                          {driverRows.length} سائق
                        </span>
                      </div>
                      <table className="w-full border-collapse text-right tabular-nums">
                        <thead>
                          <tr>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              اسم السائق
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              الهاتف
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              رقم الرخصة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px]">
                              المركبات المعينة
                            </th>
                            <th className="bg-[#c85a11] text-white font-bold text-[11px] px-2.5 py-[7px] text-center">
                              العجلات بعهدته
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {driverRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                                لا يوجد سائقون مسجلون حالياً
                              </td>
                            </tr>
                          ) : (
                            driverRows.map((row) => (
                              <tr
                                key={row.id}
                                className="even:bg-[#fffbf7] hover:bg-[#fff7ed] border-b border-[#f1f5f9]"
                              >
                                <td className="px-2.5 py-[6px] font-bold text-[#0f172a]">
                                  {row.name}
                                </td>
                                <td className="px-2.5 py-[6px] text-slate-600" dir="ltr">
                                  {row.phone}
                                </td>
                                <td className="px-2.5 py-[6px] text-slate-600">
                                  {row.licenseNumber}
                                </td>
                                <td className="px-2.5 py-[6px] font-semibold text-[#9b1c1c]">
                                  {row.vehiclePlates}
                                </td>
                                <td className="px-2.5 py-[6px] text-center font-extrabold text-[#0f172a]">
                                  {row.mountedTiresCount}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        <tfoot>
                          <tr className="bg-[#dfdfdf] font-extrabold text-[#0f172a]">
                            <td colSpan={3} className="px-2.5 py-[6px]">
                              إجمالي السائقين ({driverRows.length} سائق)
                            </td>
                            <td className="px-2.5 py-[6px]">
                              {driverTotals.vehiclesCount} مركبة معينة
                            </td>
                            <td className="px-2.5 py-[6px] text-center">
                              {driverTotals.mountedTiresCount} عجلة
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </section>

                    <div className="mt-4 bg-[#c85a11] text-white px-3 py-2 flex items-center justify-between flex-wrap gap-2 tabular-nums [break-inside:avoid] [page-break-inside:avoid]">
                      <div className="font-extrabold text-[12.5px]">
                        المجموع العام للفريق : {techRows.length} فني · {driverRows.length} سائق
                      </div>
                      <div className="text-[10.5px] font-bold text-[#fff7ed]">
                        إجمالي عمليات الفنيين: {techTotals.total} · العجلات بعهدة السائقين:{' '}
                        {driverTotals.mountedTiresCount}
                      </div>
                    </div>
                  </div>
                )}

                {/* Official Document Footer */}
                <div className="mt-4 pt-2 border-t border-[#e2e8f0] flex items-center justify-between gap-4 text-[9.5px] text-[#64748b] tabular-nums">
                  <span>{workspaceName} — نظام إدارة ورشة إطارات الشاحنات</span>
                  <span>
                    أُعد بواسطة: {currentUserName} · {editionStr}
                  </span>
                </div>
              </article>
            </div>
          )}
        </div>
      )}

      {/* Quick Download Shelf for All Reports */}
      {activeTab !== 'invoices' && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">تنزيل سريع للتقارير والملخصات</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                تُطبق الفلاتر والفترة الزمنية المختارة ({dateRange.label}) تلقائياً عند التنزيل
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {REPORT_TABS.map((tab) => (
              <div
                key={tab.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#fffbf7] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {tab.id === 'maintenance' && selectedMaintenanceVehicle
                      ? `سجل صيانة المركبة (${selectedMaintenanceVehicle.plateNumber})`
                      : tab.label}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{tab.description}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {tab.id === 'invoices' ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleTabSelect('invoices');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#9b1c1c] hover:bg-[#7f1d1d] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>فتح تقرير الفواتير</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDownloadHtml(tab.id)}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#c85a11] hover:bg-[#a94a0d] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>ملف طباعة (HTML)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadCsv(tab.id)}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#7f1d1d] bg-[#fff7ed] hover:bg-[#f9cfa6]/70 border border-[#f7c593] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Excel / CSV</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
