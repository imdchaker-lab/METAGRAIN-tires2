export interface ScrapMountedTireParams {
  tireId: string;
  scrapReason?: string;
  scrapImageUrl?: string | null;
  techId?: string;
  timestampIso?: string;
}

export async function scrapMountedTire(
  params: ScrapMountedTireParams
): Promise<{ data: any; error: { message: string } | null }> {
  const token = localStorage.getItem('auth_token') || '';
  const res = await fetch(`/api/tires/${encodeURIComponent(params.tireId)}/scrap`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    },
    body: JSON.stringify({
      scrapReason: params.scrapReason,
      scrapImageUrl: params.scrapImageUrl ?? null,
      techId: params.techId,
      timestamp: params.timestampIso,
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      (typeof body?.error === 'string' ? body.error : body?.error?.message) ||
      'تعذر تنفيذ عملية إتلاف العجلة';
    return { data: null, error: { message: errMsg } };
  }

  return { data: body.data, error: null };
}
