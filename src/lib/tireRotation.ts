export interface RotateTirePositionParams {
  mode: 'same_vehicle' | 'other_vehicle';
  sourceTireId: string;
  targetPosition?: number;
  targetVehicleId?: string;
  targetTireId?: string;
  techId?: string;
  timestampIso?: string;
  notes?: string;
}

export async function rotateTirePosition(
  params: RotateTirePositionParams
): Promise<{ data: any; error: { message: string } | null }> {
  const token = localStorage.getItem('auth_token') || '';
  const res = await fetch('/api/tires/rotate-position', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    },
    body: JSON.stringify({
      mode: params.mode,
      sourceTireId: params.sourceTireId,
      targetPosition: params.targetPosition,
      targetVehicleId: params.targetVehicleId,
      targetTireId: params.targetTireId,
      techId: params.techId,
      timestamp: params.timestampIso,
      notes: params.notes,
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      (typeof body?.error === 'string' ? body.error : body?.error?.message) ||
      'تعذر تنفيذ عملية التدوير أو التبديل';
    return { data: null, error: { message: errMsg } };
  }

  return { data: body.data, error: null };
}
