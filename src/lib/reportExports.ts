import { format } from 'date-fns';
import { ar } from 'date-fns/locale';

export interface ReportTableColumn {
  key: string;
  label: string;
  align?: 'right' | 'left' | 'center';
}

export interface ReportSummaryMetric {
  label: string;
  value: string | number;
  detail?: string;
}

export interface PrintableReportPayload {
  storeName: string;
  reportTitle: string;
  reportSubtitle: string;
  periodLabel: string;
  generatedAt: Date;
  generatedBy: string;
  metrics: ReportSummaryMetric[];
  sections: Array<{
    title: string;
    columns: ReportTableColumn[];
    rows: Array<Record<string, string | number>>;
    emptyText?: string;
  }>;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value).replace(/\r?\n/g, ' ').trim();
  if (/[",\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildFileTimestamp(date = new Date()): string {
  return format(date, 'yyyy-MM-dd_HH-mm');
}

export function downloadCsvReport(
  filenameBase: string,
  columns: ReportTableColumn[],
  rows: Array<Record<string, string | number>>,
  headerMeta?: Array<[string, string]>
) {
  const lines: string[] = [];

  if (headerMeta && headerMeta.length > 0) {
    headerMeta.forEach(([label, val]) => {
      lines.push(`${escapeCsvCell(label)},${escapeCsvCell(val)}`);
    });
    lines.push('');
  }

  lines.push(columns.map((c) => escapeCsvCell(c.label)).join(','));
  rows.forEach((row) => {
    lines.push(columns.map((c) => escapeCsvCell(row[c.key] ?? '')).join(','));
  });

  // UTF-8 BOM ensures Microsoft Excel opens Arabic text cleanly without garbling
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `${filenameBase}_${buildFileTimestamp()}.csv`);
}

export function downloadMultiSectionCsvReport(
  filenameBase: string,
  payload: PrintableReportPayload
) {
  const lines: string[] = [];
  lines.push(`${escapeCsvCell('الورشة / المركز')},${escapeCsvCell(payload.storeName)}`);
  lines.push(`${escapeCsvCell('التقرير')},${escapeCsvCell(payload.reportTitle)}`);
  lines.push(`${escapeCsvCell('الفترة')},${escapeCsvCell(payload.periodLabel)}`);
  lines.push(
    `${escapeCsvCell('تاريخ الإصدار')},${escapeCsvCell(format(payload.generatedAt, 'yyyy/MM/dd HH:mm'))}`
  );
  lines.push(`${escapeCsvCell('أُعد بواسطة')},${escapeCsvCell(payload.generatedBy)}`);
  lines.push('');

  if (payload.metrics.length > 0) {
    lines.push(`${escapeCsvCell('المؤشر')},${escapeCsvCell('القيمة')},${escapeCsvCell('تفاصيل')}`);
    payload.metrics.forEach((m) => {
      lines.push(
        [escapeCsvCell(m.label), escapeCsvCell(m.value), escapeCsvCell(m.detail || '')].join(',')
      );
    });
    lines.push('');
  }

  payload.sections.forEach((section) => {
    lines.push(escapeCsvCell(section.title));
    lines.push(section.columns.map((c) => escapeCsvCell(c.label)).join(','));
    if (section.rows.length === 0) {
      lines.push(escapeCsvCell(section.emptyText || 'لا توجد بيانات مسجلة ضمن هذه الفترة'));
    } else {
      section.rows.forEach((row) => {
        lines.push(section.columns.map((c) => escapeCsvCell(row[c.key] ?? '')).join(','));
      });
    }
    lines.push('');
  });

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `${filenameBase}_${buildFileTimestamp()}.csv`);
}

export function downloadJsonReport(filenameBase: string, data: unknown) {
  const jsonContent = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
  triggerBlobDownload(blob, `${filenameBase}_${buildFileTimestamp()}.json`);
}

function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadFormattedHtmlReport(
  filenameBase: string,
  payload: PrintableReportPayload
) {
  const formattedDate = format(payload.generatedAt, 'PPP - p', { locale: ar });

  const metricsHtml = payload.metrics
    .map(
      (m) => `
      <div class="metric-card">
        <div class="metric-label">${escapeHtml(m.label)}</div>
        <div class="metric-value">${escapeHtml(m.value)}</div>
        ${m.detail ? `<div class="metric-detail">${escapeHtml(m.detail)}</div>` : ''}
      </div>`
    )
    .join('');

  const sectionsHtml = payload.sections
    .map((section) => {
      const thead = section.columns
        .map(
          (col) =>
            `<th style="text-align:${col.align || 'right'}">${escapeHtml(col.label)}</th>`
        )
        .join('');

      const tbody =
        section.rows.length === 0
          ? `<tr><td colspan="${section.columns.length}" class="empty-cell">${escapeHtml(
              section.emptyText || 'لا توجد بيانات مطابقة ضمن الفترة المحددة'
            )}</td></tr>`
          : section.rows
              .map(
                (row) =>
                  `<tr>${section.columns
                    .map(
                      (col) =>
                        `<td style="text-align:${col.align || 'right'}">${escapeHtml(
                          row[col.key] ?? '-'
                        )}</td>`
                    )
                    .join('')}</tr>`
              )
              .join('');

      return `
        <section class="report-section">
          <div class="section-header">
            <h2>${escapeHtml(section.title)}</h2>
            <span class="section-count">${section.rows.length} سجل</span>
          </div>
          <table>
            <thead><tr>${thead}</tr></thead>
            <tbody>${tbody}</tbody>
          </table>
        </section>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(payload.reportTitle)} - ${escapeHtml(payload.storeName)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      margin: 0;
      padding: 28px;
      line-height: 1.55;
    }
    .sheet {
      max-width: 1020px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 32px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 20px;
      margin-bottom: 24px;
    }
    .store-name { font-size: 13px; font-weight: 700; color: #4f46e5; margin-bottom: 4px; }
    h1 { margin: 0 0 6px 0; font-size: 24px; font-weight: 800; color: #0f172a; }
    .subtitle { margin: 0; font-size: 13px; color: #475569; }
    .meta {
      text-align: left;
      font-size: 12px;
      color: #475569;
      white-space: nowrap;
    }
    .meta div { margin-bottom: 4px; }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      margin-bottom: 28px;
    }
    .metric-card {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 14px 16px;
      background: #f8fafc;
    }
    .metric-label { font-size: 12px; color: #475569; font-weight: 600; margin-bottom: 6px; }
    .metric-value { font-size: 22px; font-weight: 800; color: #0f172a; font-variant-numeric: tabular-nums; }
    .metric-detail { font-size: 11px; color: #64748b; margin-top: 4px; }
    .report-section { margin-bottom: 28px; page-break-inside: avoid; }
    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 10px;
    }
    h2 { margin: 0; font-size: 16px; font-weight: 700; color: #0f172a; }
    .section-count { font-size: 12px; color: #64748b; font-variant-numeric: tabular-nums; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      padding: 10px 12px;
      border-bottom: 1px solid #cbd5e1;
      white-space: nowrap;
    }
    td {
      padding: 9px 12px;
      border-bottom: 1px solid #e2e8f0;
      color: #1e293b;
      vertical-align: top;
    }
    tr:nth-child(even) td { background: #f8fafc; }
    .empty-cell { text-align: center !important; color: #64748b; padding: 24px; }
    .footer {
      border-top: 1px solid #e2e8f0;
      padding-top: 14px;
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #64748b;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="store-name">${escapeHtml(payload.storeName)}</div>
        <h1>${escapeHtml(payload.reportTitle)}</h1>
        <p class="subtitle">${escapeHtml(payload.reportSubtitle)}</p>
      </div>
      <div class="meta">
        <div><strong>الفترة:</strong> ${escapeHtml(payload.periodLabel)}</div>
        <div><strong>تاريخ الإصدار:</strong> ${escapeHtml(formattedDate)}</div>
        <div><strong>أُعد بواسطة:</strong> ${escapeHtml(payload.generatedBy)}</div>
      </div>
    </div>

    ${metricsHtml ? `<div class="metrics">${metricsHtml}</div>` : ''}
    ${sectionsHtml}

    <div class="footer">
      <span>${escapeHtml(payload.storeName)} — نظام إدارة ورشة إطارات الشاحنات</span>
      <span>تم التصدير في ${escapeHtml(formattedDate)}</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  triggerBlobDownload(blob, `${filenameBase}_${buildFileTimestamp()}.html`);
}
