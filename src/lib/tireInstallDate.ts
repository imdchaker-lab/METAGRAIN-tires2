export function toDateTimeLocalValue(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    return toDateTimeLocalValue(new Date());
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export interface UpdateTireInstallDateParams {
  tireId: string;
  installDateIso: string;
  logId?: string | null;
  reason?: string | null;
}

export async function updateTireInstallDate({
  tireId,
  installDateIso,
  logId,
  reason,
}: UpdateTireInstallDateParams): Promise<{ data: any; error: { message: string } | null }> {
  const token = localStorage.getItem('auth_token') || '';
  const res = await fetch(`/api/tires/${encodeURIComponent(tireId)}/install-date`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    },
    body: JSON.stringify({
      installDate: installDateIso,
      logId: logId || undefined,
      reason: reason?.trim() || undefined,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      (typeof body?.error === 'string' ? body.error : body?.error?.message) ||
      'تعذر تعديل تاريخ تركيب العجلة';
    return { data: null, error: { message: errMsg } };
  }

  return { data: body.data, error: null };
}
