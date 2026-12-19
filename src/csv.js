/**
 * Pure RFC 4180 CSV generator and browser download helper.
 * Includes full Data Governance provenance, inferred score columns, and multi-stage CRM data.
 */

import { buildMapsUrl } from './adapter.js';

const CRM_STAGE_LABELS = {
  unworked: 'Unworked',
  qualified: 'Qualified',
  interested: 'Qualified',
  interessante: 'Qualified',
  contacted: 'Contacted',
  contattato: 'Contacted',
  meeting: 'Meeting / Demo',
  won: 'Won',
  disqualified: 'Disqualified',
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
 */
export function generateCsvContent(filteredRows, leadCrmMap = {}) {
  const headers = [
    'Lead ID',
    'Venue Name',
    'Legal Name',
    'Owner / Contact',
    'Address',
    'City',
    'State',
    'ZIP',
    'Metro Area',
    'Latitude',
    'Longitude',
    'Geo Precision',
    'Lead Score (Inferred)',
    'Score Tier (Inferred)',
    'Data Quality Score',
    'Venue Segment (Inferred)',
    'License Class (Inferred)',
    'License Code',
    'Admin Filing Status',
    'Signal Stage (Inferred)',
    'Filing Date',
    'Est. Window (Inferred)',
    'Linked Source Records',
    'CRM Stage',
    'CRM Assignee',
    'Next Follow-Up',
    'CRM Note',
    'Google Maps URL',
    'Source Name',
    'Collected At',
    'Last Verified At',
  ];

  const lines = [headers.map(escapeCsvField).join(',')];

  for (const row of filteredRows || []) {
    if (!row) continue;
    const crm = leadCrmMap[row.id] || {};
    const stageKey = crm.stage || crm.status || '';
    const geoPrecision = row.geo
      ? (row.geo.isInferred ? `${row.geo.precision} (inferred)` : 'exact (observed)')
      : '';
    const cells = [
      row.id,
      row.businessName,
      row.legalName || '',
      row.ownerName || '',
      row.address,
      row.city,
      row.state,
      row.zip || '',
      row.metroName,
      row.geo?.lat ?? '',
      row.geo?.lng ?? '',
      geoPrecision,
      row.leadScore ?? '',
      row.scoreTier || '',
      row.dataQuality?.score ?? '',
      row.venueTypeLabel || row.venueType || '',
      row.licenseType || '',
      row.licenseCode || '',
      row.statusLabel || row.status || '',
      row.signalStage || '',
      row.filingDate || '',
      row.estimatedOpening || '',
      row.sourceCount || row.sourceRecords?.length || 1,
      CRM_STAGE_LABELS[stageKey] || '',
      crm.assignee || '',
      crm.followUpDate || '',
      crm.note || '',
      buildMapsUrl(row),
      row.source || '',
      row.collectedAt || '',
      row.lastVerifiedAt || '',
    ];
    lines.push(cells.map(escapeCsvField).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generate and download filtered leads as new-openings-YYYY-MM-DD.csv.
 */
export function exportToCSV(filteredRows, leadCrmMap = {}, options = {}) {
  const rows = Array.isArray(filteredRows) ? filteredRows : [];
  const filename = formatExportFilename(options.date || new Date());
  const csv = generateCsvContent(rows, leadCrmMap);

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
