/**
 * Pure RFC 4180 CSV & CRM-Ready JSON exporter.
 *
 * Presets supported:
 *  - 'standard'   : Full Data Governance + Actionable Enrichment CSV (default)
 *  - 'hubspot'    : HubSpot Import-Ready CSV (standard 13 CRM columns)
 *  - 'salesforce' : Salesforce Lead Data Loader CSV (Salesforce field names)
 *  - 'json'       : CRM-Ready structured JSON with enrichment + deduplication metadata
 *
 * Includes automatic deduplication by Normalized Address + Normalized Entity Name.
 */

import { buildMapsUrl } from './adapter.js';
import { buildDecisionMakerBlock } from './enrichment.js';
import { deduplicateLeads } from './entities.js';

export const EXPORT_PRESETS = {
  STANDARD: 'standard',
  HUBSPOT: 'hubspot',
  SALESFORCE: 'salesforce',
  JSON: 'json',
};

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
 * Format export filename per preset as new-openings[-preset]-YYYY-MM-DD.(csv|json).
 */
export function formatExportFilename(date = new Date(), preset = EXPORT_PRESETS.STANDARD) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const datePart = `${year}-${month}-${day}`;

  if (preset === EXPORT_PRESETS.HUBSPOT) return `new-openings-hubspot-${datePart}.csv`;
  if (preset === EXPORT_PRESETS.SALESFORCE) return `new-openings-salesforce-${datePart}.csv`;
  if (preset === EXPORT_PRESETS.JSON) return `new-openings-crm-${datePart}.json`;
  return `new-openings-${datePart}.csv`;
}

function buildCrmNotes(row, crm = {}) {
  const parts = [];
  if (crm.note) parts.push(crm.note);
  if (row.enrichment?.signalConfidence?.label) {
    parts.push(`Signal: ${row.enrichment.signalConfidence.label}`);
  }
  if (row.enrichment?.commercialWindow?.label) {
    parts.push(row.enrichment.commercialWindow.label);
  }
  if (row.licenseType) {
    parts.push(`License: ${row.licenseType}${row.licenseCode ? ` (${row.licenseCode})` : ''}`);
  }
  parts.push(`Maps: ${buildMapsUrl(row)}`);
  return parts.join(' | ');
}

function resolveContactFields(row, crm = {}) {
  const dm = buildDecisionMakerBlock(row, crm);
  return {
    contactName: dm.name || '',
    contactRole: dm.role || '',
    email: dm.email || '',
    phone: dm.phone || '',
    enrichmentStatus: dm.overallStatus,
  };
}

/**
 * Map a lead to the standardized 13-column CRM-ready object (HubSpot / generic B2B CRM).
 */
export function mapLeadToCrmRecord(row, leadCrmMap = {}) {
  const crm = leadCrmMap[row.id] || {};
  const contact = resolveContactFields(row, crm);
  const openingStage = row.enrichment?.signalConfidence?.label || row.signalStage || row.statusLabel || '';

  return {
    'Company Name': row.businessName || '',
    'Street Address': row.address || '',
    City: row.city || '',
    State: row.state || '',
    Zip: row.zip || '',
    'Contact Name': contact.contactName,
    Email: contact.email,
    Phone: contact.phone,
    'Lead Source': `New Opening Radar (${row.source || 'Public Registry'})`,
    'Filing Date': row.filingDate || '',
    'Opening Stage': openingStage,
    'Lead Score': row.leadScore ?? '',
    Notes: buildCrmNotes(row, crm),
  };
}

/**
 * Pure function returning HubSpot-compatible CSV with the 13 standardized CRM columns.
 */
export function generateHubSpotCsvContent(filteredRows, leadCrmMap = {}, options = {}) {
  const safeRows = options.deduplicate !== false ? deduplicateLeads(filteredRows).leads : (filteredRows || []);
  const headers = [
    'Company Name',
    'Street Address',
    'City',
    'State',
    'Zip',
    'Contact Name',
    'Email',
    'Phone',
    'Lead Source',
    'Filing Date',
    'Opening Stage',
    'Lead Score',
    'Notes',
  ];

  const lines = [headers.map(escapeCsvField).join(',')];

  for (const row of safeRows) {
    if (!row) continue;
    const mapped = mapLeadToCrmRecord(row, leadCrmMap);
    lines.push(headers.map((h) => escapeCsvField(mapped[h])).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Pure function returning Salesforce Lead Data Loader CSV.
 */
export function generateSalesforceCsvContent(filteredRows, leadCrmMap = {}, options = {}) {
  const safeRows = options.deduplicate !== false ? deduplicateLeads(filteredRows).leads : (filteredRows || []);
  const headers = [
    'Company',
    'Street',
    'City',
    'State',
    'PostalCode',
    'LastName',
    'Title',
    'Email',
    'Phone',
    'LeadSource',
    'Filing_Date__c',
    'Opening_Stage__c',
    'Lead_Score__c',
    'Rating',
    'Description',
  ];

  const lines = [headers.map(escapeCsvField).join(',')];

  for (const row of safeRows) {
    if (!row) continue;
    const crm = leadCrmMap[row.id] || {};
    const contact = resolveContactFields(row, crm);
    const openingStage = row.enrichment?.signalConfidence?.label || row.signalStage || row.statusLabel || '';
    const sfRating =
      (row.leadScore || 0) >= 80
        ? 'Hot'
        : (row.leadScore || 0) >= 60
          ? 'Warm'
          : 'Cold';

    const cells = [
      row.businessName || '',
      row.address || '',
      row.city || '',
      row.state || '',
      row.zip || '',
      contact.contactName || 'Pending Enrichment',
      contact.contactRole || 'Owner / General Manager',
      contact.email,
      contact.phone,
      `New Opening Radar - ${row.source || 'Public Registry'}`,
      row.filingDate || '',
      openingStage,
      row.leadScore ?? '',
      sfRating,
      buildCrmNotes(row, crm),
    ];
    lines.push(cells.map(escapeCsvField).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Pure function returning full Governance + Enrichment CSV string (with UTF-8 BOM for Excel).
 */
export function generateCsvContent(filteredRows, leadCrmMap = {}, options = {}) {
  const safeRows = options.deduplicate !== false ? deduplicateLeads(filteredRows).leads : (filteredRows || []);
  const headers = [
    'Lead ID',
    'Dedupe Entity Key',
    'Venue Name',
    'Legal Name',
    'Owner / Contact',
    'Contact Email',
    'Contact Phone',
    'Decision Maker Status',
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
    'Signal Confidence',
    'Lead Freshness',
    'Liquor License Status',
    'Investment Tier (Est.)',
    'Commercial Window',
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

  for (const row of safeRows) {
    if (!row) continue;
    const crm = leadCrmMap[row.id] || {};
    const contact = resolveContactFields(row, crm);
    const stageKey = crm.stage || crm.status || '';
    const geoPrecision = row.geo
      ? (row.geo.isInferred ? `${row.geo.precision} (inferred)` : 'exact (observed)')
      : '';
    const cells = [
      row.id,
      row.deduplication?.entityKey || row.entityKey || '',
      row.businessName,
      row.legalName || '',
      contact.contactName || row.ownerName || '',
      contact.email,
      contact.phone,
      contact.enrichmentStatus,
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
      row.enrichment?.signalConfidence?.label || '',
      row.enrichment?.freshness?.filedLabel || '',
      row.enrichment?.operationalData?.liquorLicenseStatus || '',
      row.enrichment?.operationalData?.investmentTier || '',
      row.enrichment?.commercialWindow?.label || '',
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
 * Pure function generating CRM-ready structured JSON (HubSpot/Salesforce mapping + enrichment + dedupe metadata).
 */
export function generateCrmJsonContent(filteredRows, leadCrmMap = {}, options = {}) {
  const deduped =
    options.deduplicate !== false
      ? deduplicateLeads(filteredRows)
      : { leads: filteredRows || [], removedCount: 0 };

  const records = deduped.leads.filter(Boolean).map((row) => {
    const crm = leadCrmMap[row.id] || {};
    return {
      leadId: row.id,
      deduplication: row.deduplication || {
        isDeduplicated: options.deduplicate !== false,
        entityKey: row.entityKey || row.id,
      },
      crmFields: mapLeadToCrmRecord(row, leadCrmMap),
      score: {
        value: row.leadScore ?? 0,
        tier: row.scoreTier || 'Low Priority',
        breakdown: row.inferences?.leadScore?.breakdown || [],
      },
      enrichment: {
        ...(row.enrichment || {}),
        decisionMaker: buildDecisionMakerBlock(row, crm),
      },
      sourceRecordsCount: row.sourceCount || row.sourceRecords?.length || 1,
      collectedAt: row.collectedAt || null,
      lastVerifiedAt: row.lastVerifiedAt || null,
    };
  });

  return JSON.stringify(
    {
      schema: 'newopening-radar-crm-export-v2',
      exportedAt: (options.date || new Date()).toISOString(),
      deduplicated: options.deduplicate !== false,
      duplicatesRemoved: deduped.removedCount,
      totalLeads: records.length,
      leads: records,
    },
    null,
    2
  );
}

/**
 * Generate and download filtered leads in the requested CRM preset (CSV or JSON).
 */
export function exportToCSV(filteredRows, leadCrmMap = {}, options = {}) {
  const rows = Array.isArray(filteredRows) ? filteredRows : [];
  const preset = options.preset || EXPORT_PRESETS.STANDARD;
  const deduplicate = options.deduplicate !== false;
  const deduped = deduplicate ? deduplicateLeads(rows) : { leads: rows, removedCount: 0 };
  const effectiveRows = deduped.leads;
  const filename = formatExportFilename(options.date || new Date(), preset);

  let content = '';
  let mimeType = 'text/csv;charset=utf-8;';

  if (preset === EXPORT_PRESETS.HUBSPOT) {
    content = generateHubSpotCsvContent(effectiveRows, leadCrmMap, { deduplicate: false });
  } else if (preset === EXPORT_PRESETS.SALESFORCE) {
    content = generateSalesforceCsvContent(effectiveRows, leadCrmMap, { deduplicate: false });
  } else if (preset === EXPORT_PRESETS.JSON) {
    content = generateCrmJsonContent(effectiveRows, leadCrmMap, {
      deduplicate: false,
      date: options.date || new Date(),
    });
    mimeType = 'application/json;charset=utf-8;';
  } else {
    content = generateCsvContent(effectiveRows, leadCrmMap, { deduplicate: false });
  }

  if (options.triggerDownload !== false && typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([content], { type: mimeType });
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
    preset,
    rowCount: effectiveRows.length,
    duplicatesRemoved: deduped.removedCount,
    csv: content,
    content,
  };
}
