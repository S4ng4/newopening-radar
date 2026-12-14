/**
 * Pure RFC 4180 CSV generator and browser download helper.
 */

import { buildMapsUrl } from './adapter.js';

const CRM_LABELS = {
  contacted: 'Contacted',
  interested: 'Interested',
  contattato: 'Contacted',
  interessante: 'Interested',
};

/**
 * Escape a single CSV cell per RFC 4180 (handles commas, double quotes, CR/LF, and null/undefined).
 */
export function escapeCsvField(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Format export filename as new-openings-YYYY-MM-DD.csv.
 */
export function formatExportFilename(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `new-openings-${year}-${month}-${day}.csv`;
}

/**
 * Pure function returning the full CSV string (with UTF-8 BOM for Excel compatibility)
 * matching the exact filteredRows passed in.
 *
 * @param {Array<object>} filteredRows
 * @param {Record<string, { status?: string }>} [leadStatuses]
 */
export function generateCsvContent(filteredRows, leadStatuses = {}) {
  const headers = [
    'ID',
    'Venue Name',
    'Legal Name',
    'Owner / Contact',
    'Address',
    'City',
    'State',
    'Metro Area',
    'Venue Type',
    'License Type',
    'License Code',
    'License Status',
    'Filing Date',
    'Estimated Opening',
    'CRM Status',
    'Google Maps URL',
    'Data Source',
  ];

  const lines = [headers.map(escapeCsvField).join(',')];

  for (const row of filteredRows || []) {
    if (!row) continue;
    const crmKey = leadStatuses[row.id]?.status || '';
    const cells = [
      row.id,
      row.businessName,
      row.legalName || '',
      row.ownerName || '',
      row.address,
      row.city,
      row.state,
      row.metroName,
      row.venueTypeLabel || row.venueType,
      row.licenseType,
      row.licenseCode,
      row.statusLabel || row.status,
      row.filingDate || '',
      row.estimatedOpening || '',
      CRM_LABELS[crmKey] || '',
      buildMapsUrl(row),
      row.pageUrl || row.source || '',
    ];
    lines.push(cells.map(escapeCsvField).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generate and download filtered leads as new-openings-YYYY-MM-DD.csv.
 *
 * @param {Array<object>} filteredRows
 * @param {Record<string, { status?: string }>} [leadStatuses]
 * @param {{ date?: Date, triggerDownload?: boolean }} [options]
 */
export function exportToCSV(filteredRows, leadStatuses = {}, options = {}) {
  const rows = Array.isArray(filteredRows) ? filteredRows : [];
  const filename = formatExportFilename(options.date || new Date());
  const csv = generateCsvContent(rows, leadStatuses);

  if (options.triggerDownload !== false && typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return {
    filename,
    rowCount: rows.length,
    csv,
  };
}
