import { TireLog } from '../types';

export const REVERTIBLE_LOG_ACTIONS = new Set<string>(['install', 'scrap', 'remove', 'rotate']);

export interface RevertLogPreview {
  logId: string;
  action: string;
  tireId: string;
  tireSerialNumber: string;
  targetStatus: 'stock' | 'mounted';
  targetVehicleId: string | null;
  targetVehiclePlate: string | null;
  targetPosition: number | null;
  targetPositionLabel: string | null;
  restoredCondition: string;
  slotOccupied: boolean;
  occupantSerial: string | null;
  canFallbackToStock: boolean;
  summaryAr: string;
}

export interface RevertLogResult {
  deletedLogId: string;
  revertedAction: string;
  targetStatus: 'stock' | 'mounted';
  targetVehicleId: string | null;
  targetVehiclePlate: string | null;
  targetPosition: number | null;
  targetPositionLabel: string | null;
  summaryAr: string;
}

export function isRevertibleLogAction(action?: string | null): boolean {
  return Boolean(action && REVERTIBLE_LOG_ACTIONS.has(action));
}

export function getRevertActionTitle(action?: string | null): string {
  switch (action) {
    case 'install':
      return 'إلغاء التركيب';
    case 'scrap':
      return 'إلغاء الإتلاف';
    case 'remove':
      return 'إلغاء الفك';
    case 'rotate':
      return 'إلغاء التدوير / الاستبدال';
    default:
      return 'إلغاء العملية';
  }
}

export function getLogActionArabicName(action?: string | null): string {
  switch (action) {
    case 'install':
      return 'تركيب';
    case 'scrap':
      return 'إتلاف';
    case 'remove':
      return 'فك';
    case 'rotate':
      return 'تدوير / استبدال';
    case 'add':
      return 'إضافة';
    case 'delete':
      return 'حذف';
    default:
      return 'تحديث';
  }
}

/**
 * Returns the set of log IDs that are the latest state-changing action for their tire
 * within the provided log list (sorted by timestamp desc / createdAt desc).
 */
export function getLatestRevertibleLogIds(logs: TireLog[]): Set<string> {
  const latestByTire = new Map<string, TireLog>();

  for (const log of logs) {
    if (!log.tireId || !isRevertibleLogAction(log.action)) continue;

    const existing = latestByTire.get(log.tireId);
    if (!existing) {
      latestByTire.set(log.tireId, log);
      continue;
    }

    const existingTs = new Date(existing.timestamp || 0).getTime();
    const candidateTs = new Date(log.timestamp || 0).getTime();
    if (candidateTs > existingTs) {
      latestByTire.set(log.tireId, log);
    } else if (candidateTs === existingTs) {
      const existingCreated = new Date((existing as any).createdAt || (existing as any).created_at || 0).getTime();
      const candidateCreated = new Date((log as any).createdAt || (log as any).created_at || 0).getTime();
      if (candidateCreated > existingCreated) {
        latestByTire.set(log.tireId, log);
      }
    }
  }

  const ids = new Set<string>();
  for (const log of latestByTire.values()) {
    ids.add(log.id);
  }
  return ids;
}

export async function fetchRevertLogPreview(
  logId: string
): Promise<{ data: RevertLogPreview | null; error: string | null; code?: string }> {
  try {
    const token = localStorage.getItem('auth_token') || '';
    const res = await fetch(`/api/admin/logs/${encodeURIComponent(logId)}/revert-preview`, {
      method: 'GET',
      headers: {
        Authorization: token ? `Bearer ${token}` : '',
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        data: null,
        error: body?.error || 'تعذر التحقق من إمكانية إلغاء هذه العملية',
        code: body?.code,
      };
    }
    return { data: (body?.data || null) as RevertLogPreview | null, error: null };
  } catch (err) {
    console.error('Failed to preview log revert:', err);
    return { data: null, error: 'تعذر الاتصال بالخادم لفحص العملية' };
  }
}

export async function executeRevertLogAction(
  logId: string,
  options?: { fallbackToStockIfOccupied?: boolean }
): Promise<{ data: RevertLogResult | null; error: string | null; code?: string }> {
  try {
    const token = localStorage.getItem('auth_token') || '';
    const res = await fetch(`/api/admin/logs/${encodeURIComponent(logId)}/revert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token ? `Bearer ${token}` : '',
      },
      body: JSON.stringify({
        fallbackToStockIfOccupied: Boolean(options?.fallbackToStockIfOccupied),
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        data: null,
        error: body?.error || 'تعذر إلغاء العملية',
        code: body?.code,
      };
    }
    return { data: (body?.data || null) as RevertLogResult | null, error: null };
  } catch (err) {
    console.error('Failed to revert log action:', err);
    return { data: null, error: 'حدث خطأ في الاتصال بالخادم أثناء تنفيذ الإلغاء' };
  }
}
