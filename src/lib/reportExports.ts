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

export interface PrintableReportSection {
  title: string;
  columns: ReportTableColumn[];
  rows: Array<Record<string, string | number>>;
  emptyText?: string;
  subtotalLabel?: string;
  subtotalValue?: string | number;
  subtotalCells?: Record<string, string | number>;
}

export interface PrintableReportPayload {
  storeName: string;
  reportTitle: string;
  reportSubtitle: string;
  periodLabel: string;
  generatedAt: Date;
  generatedBy: string;
  metrics: ReportSummaryMetric[];
  sections: PrintableReportSection[];
  grandTotalLabel?: string;
  grandTotalValue?: string | number;
  grandTotalDetail?: string;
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

function safeAlign(align?: 'right' | 'left' | 'center'): 'right' | 'left' | 'center' {
  if (align === 'left' || align === 'center') return align;
  return 'right';
}

export function downloadFormattedHtmlReport(
  filenameBase: string,
  payload: PrintableReportPayload
) {
  const editionDateStr = format(payload.generatedAt, 'dd/MM/yyyy');
  const formattedFullDate = format(payload.generatedAt, 'PPP - p', { locale: ar });
  const totalRecords = payload.sections.reduce((sum, s) => sum + s.rows.length, 0);

  const subtitleParts = [
    payload.reportSubtitle ? escapeHtml(payload.reportSubtitle) : '',
    payload.periodLabel ? `الفترة: ${escapeHtml(payload.periodLabel)}` : '',
    `إجمالي السجلات: ${totalRecords}`,
  ]
    .filter(Boolean)
    .join(' &nbsp;·&nbsp; ');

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
      const colCount = Math.max(1, section.columns.length);
      const thead = section.columns
        .map(
          (col) =>
            `<th style="text-align:${safeAlign(col.align)}">${escapeHtml(col.label)}</th>`
        )
        .join('');

      const tbody =
        section.rows.length === 0
          ? `<tr><td colspan="${colCount}" class="empty-cell">${escapeHtml(
              section.emptyText || 'لا توجد بيانات مطابقة ضمن الفترة المحددة'
            )}</td></tr>`
          : section.rows
              .map(
                (row) =>
                  `<tr>${section.columns
                    .map(
                      (col) =>
                        `<td style="text-align:${safeAlign(col.align)}">${escapeHtml(
                          row[col.key] ?? '—'
                        )}</td>`
                    )
                    .join('')}</tr>`
              )
              .join('');

      let tfootHtml = '';
      if (section.subtotalCells && Object.keys(section.subtotalCells).length > 0) {
        const cells = section.columns
          .map(
            (col) =>
              `<td style="text-align:${safeAlign(col.align)}">${escapeHtml(
                section.subtotalCells?.[col.key] ?? ''
              )}</td>`
          )
          .join('');
        tfootHtml = `<tfoot><tr class="subtotal-row">${cells}</tr></tfoot>`;
      } else if (colCount === 1) {
        tfootHtml = `<tfoot><tr class="subtotal-row"><td style="text-align:right">${escapeHtml(
          section.subtotalLabel || 'مجموع القسم'
        )} : ${escapeHtml(section.subtotalValue ?? `${section.rows.length} سجل`)}</td></tr></tfoot>`;
      } else {
        tfootHtml = `<tfoot><tr class="subtotal-row"><td colspan="${colCount - 1}" style="text-align:right">${escapeHtml(
          section.subtotalLabel || `مجموع ${section.title}`
        )}</td><td style="text-align:center">${escapeHtml(
          section.subtotalValue ?? `${section.rows.length} سجل`
        )}</td></tr></tfoot>`;
      }

      return `
        <section class="report-section">
          <div class="section-banner">
            <span class="section-title">${escapeHtml(section.title)}</span>
            <span class="section-count">${section.rows.length} سجل</span>
          </div>
          <table class="data-table">
            <thead><tr>${thead}</tr></thead>
            <tbody>${tbody}</tbody>
            ${tfootHtml}
          </table>
        </section>`;
    })
    .join('');

  const grandTotalLabel = payload.grandTotalLabel || 'المجموع العام للتقرير :';
  const grandTotalValue =
    payload.grandTotalValue !== undefined
      ? String(payload.grandTotalValue)
      : `${totalRecords} سجل`;
  const grandTotalDetail =
    payload.grandTotalDetail ||
    `عدد الأقسام: ${payload.sections.length} · الفترة: ${payload.periodLabel}`;

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(payload.reportTitle)} - ${escapeHtml(payload.storeName)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 10mm 14mm 10mm;
      @bottom-right {
        content: "صفحة " counter(page) " من " counter(pages);
        font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
        font-size: 9pt;
        color: #475569;
      }
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
      background: #f1f5f9;
      color: #111827;
      margin: 0;
      padding: 20px;
      font-size: 11px;
      line-height: 1.45;
    }
    .sheet {
      max-width: 920px;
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
      padding: 10px 14px;
      margin-bottom: 12px;
    }
    .title-banner h1 {
      margin: 0;
      font-size: 15.5px;
      font-weight: 800;
      letter-spacing: 0.01em;
      color: #ffffff;
    }
    .title-sub {
      margin-top: 3px;
      font-size: 10.5px;
      color: #fde8e8;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 10px;
      margin-bottom: 14px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .metric-card {
      background: #fff7ed;
      border: 1px solid #f7c593;
      border-top: 3px solid #9b1c1c;
      border-radius: 6px;
      padding: 10px 12px;
    }
    .metric-label {
      font-size: 10.5px;
      color: #7c2d12;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .metric-value {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
    }
    .metric-detail {
      font-size: 9.5px;
      color: #64748b;
      margin-top: 3px;
      font-variant-numeric: tabular-nums;
    }
    .report-section {
      margin-top: 14px;
    }
    .section-banner {
      background: #f9cfa6;
      border: 1.5px solid #9b1c1c;
      color: #7f1d1d;
      font-weight: 800;
      font-size: 12.5px;
      padding: 6px 12px;
      margin-bottom: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      break-after: avoid;
      page-break-after: avoid;
    }
    .section-count {
      font-size: 10.5px;
      font-weight: 700;
      color: #7f1d1d;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      font-variant-numeric: tabular-nums;
    }
    .data-table thead th {
      background: #c85a11;
      color: #ffffff;
      font-weight: 700;
      font-size: 11px;
      padding: 7px 8px;
      border: none;
      white-space: nowrap;
    }
    .data-table tbody td {
      padding: 6px 8px;
      border-bottom: 1px solid #f1f5f9;
      color: #1e293b;
      vertical-align: top;
      word-break: break-word;
    }
    .data-table tbody tr:nth-child(even) td {
      background: #fffbf7;
    }
    .data-table tbody tr:hover td {
      background: #fff7ed;
    }
    .data-table tbody tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .subtotal-row td {
      background: #dfdfdf !important;
      color: #0f172a;
      font-weight: 800;
      font-size: 10.5px;
      padding: 6px 8px;
      border-bottom: none;
    }
    .empty-cell {
      text-align: center !important;
      color: #64748b;
      padding: 18px !important;
      background: #ffffff !important;
    }
    .grand-total-bar {
      margin-top: 16px;
      background: #c85a11;
      color: #ffffff;
      padding: 9px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-variant-numeric: tabular-nums;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .grand-total-main {
      display: flex;
      align-items: baseline;
      gap: 10px;
      font-weight: 800;
      font-size: 12.5px;
    }
    .grand-total-detail {
      font-size: 10.5px;
      font-weight: 700;
      color: #fff7ed;
    }
    .doc-footer {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 9.5px;
      color: #64748b;
      font-variant-numeric: tabular-nums;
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
      <span>${escapeHtml(payload.storeName)}</span>
      <span class="top-edition">تاريخ الإصدار : ${escapeHtml(editionDateStr)}</span>
    </div>

    <div class="title-banner">
      <h1>${escapeHtml(payload.reportTitle)}</h1>
      <div class="title-sub">${subtitleParts}</div>
    </div>

    ${metricsHtml ? `<div class="metrics">${metricsHtml}</div>` : ''}
    ${sectionsHtml}

    <div class="grand-total-bar">
      <div class="grand-total-main">
        <span>${escapeHtml(grandTotalLabel)}</span>
        <span>${escapeHtml(grandTotalValue)}</span>
      </div>
      <div class="grand-total-detail">${escapeHtml(grandTotalDetail)}</div>
    </div>

    <div class="doc-footer">
      <span>${escapeHtml(payload.storeName)} — نظام إدارة ورشة إطارات الشاحنات</span>
      <span title="${escapeHtml(formattedFullDate)}">أُعد بواسطة: ${escapeHtml(payload.generatedBy)} · ${escapeHtml(editionDateStr)}</span>
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  triggerBlobDownload(blob, `${filenameBase}_${buildFileTimestamp()}.html`);
}
