/**
 * Client-side search, combinable filtering, sorting, and pagination engine.
 * Supports multi-tenant CRM pipeline stages, lead score tiers, and full provenance search.
 */

import { isPointInBounds } from './geo.js';

const textCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const STAGE_ALIASES = {
  interested: 'qualified',
  interessante: 'qualified',
  contattato: 'contacted',
};

function resolveStage(crmEntry) {
  const raw = crmEntry?.stage || crmEntry?.status || '';
  if (!raw) return '';
  return STAGE_ALIASES[raw] || raw;
}

const SCORE_TIER_ALIASES = {
  hot: 'High-Priority',
  'high-priority': 'High-Priority',
  warm: 'Potential',
  potential: 'Potential',
  qualify: 'Qualify',
  monitor: 'Qualify',
  'low priority': 'Low Priority',
  'low-priority': 'Low Priority',
};

function normalizeScoreTierFilter(raw) {
  if (!raw || raw === 'all') return null;
  const key = String(raw).trim().toLowerCase();
  return SCORE_TIER_ALIASES[key] || String(raw);
}

/**
 * Filter normalized/enriched lead records by combinable criteria.
 */
export function filterRecords(records, criteria = {}, leadCrmMap = {}) {
  if (!Array.isArray(records) || records.length === 0) return [];

  const q = String(criteria.query || '').trim().toLowerCase();
  const metro = criteria.metro && criteria.metro !== 'all' ? String(criteria.metro).toLowerCase() : null;
  const licenseType = criteria.licenseType && criteria.licenseType !== 'all' ? String(criteria.licenseType) : null;
  const status = criteria.status && criteria.status !== 'all' ? String(criteria.status).toLowerCase() : null;
  const scoreTier = normalizeScoreTierFilter(criteria.scoreTier);
  const bounds = criteria.bounds && typeof criteria.bounds === 'object' ? criteria.bounds : null;
  const rawCrmFilter = criteria.crmTag && criteria.crmTag !== 'all' ? String(criteria.crmTag).toLowerCase() : null;
  const crmFilter = rawCrmFilter ? (STAGE_ALIASES[rawCrmFilter] || rawCrmFilter) : null;

  return records.filter((rec) => {
    if (!rec) return false;

    if (metro && rec.metro !== metro) return false;
    if (licenseType && rec.licenseType !== licenseType) return false;
    if (status && rec.status !== status) return false;
    if (scoreTier && rec.scoreTier !== scoreTier) return false;
    if (bounds && !isPointInBounds(rec.geo, bounds)) return false;

    if (crmFilter) {
      const currentStage = resolveStage(leadCrmMap[rec.id]);
      if (crmFilter === 'unworked') {
        if (currentStage && currentStage !== 'unworked') return false;
      } else if (currentStage !== crmFilter) {
        return false;
      }
    }

    if (q) {
      const crm = leadCrmMap[rec.id];
      const haystack = [
        rec.businessName,
        rec.legalName,
        rec.ownerName,
        rec.address,
        rec.rawStreet,
        rec.city,
        rec.state,
        rec.zip,
        rec.metroName,
        rec.licenseType,
        rec.licenseCode,
        rec.venueTypeLabel,
        rec.source,
        rec.scoreTier,
        rec.enrichment?.signalConfidence?.label,
        rec.enrichment?.commercialWindow?.label,
        crm?.contactName,
        crm?.contactEmail,
        crm?.contactPhone,
        crm?.assignee,
        crm?.note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const tokens = q.split(/\s+/).filter(Boolean);
      for (const token of tokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });
}

/**
 * Stable sort using Intl.Collator for strings and numeric comparison for scores/timestamps.
 */
export function sortRecords(records, { key = 'filingDate', direction = 'descending' } = {}) {
  if (!Array.isArray(records)) return [];
  const factor = direction === 'ascending' ? 1 : -1;

  return [...records].sort((a, b) => {
    let cmp = 0;
    switch (key) {
      case 'leadScore':
        cmp = (a.leadScore || 0) - (b.leadScore || 0);
        if (cmp === 0) cmp = (a.filingTimestamp || 0) - (b.filingTimestamp || 0);
        break;
      case 'quality':
        cmp = (a.dataQuality?.score || 0) - (b.dataQuality?.score || 0);
        break;
      case 'businessName':
        cmp = textCollator.compare(a.businessName || '', b.businessName || '');
        break;
      case 'city':
        cmp = textCollator.compare(`${a.city || ''} ${a.state || ''}`, `${b.city || ''} ${b.state || ''}`);
        break;
      case 'licenseType':
        cmp = textCollator.compare(`${a.licenseType || ''} ${a.licenseCode || ''}`, `${b.licenseType || ''} ${b.licenseCode || ''}`);
        break;
      case 'filingDate':
      default:
        cmp = (a.filingTimestamp || 0) - (b.filingTimestamp || 0);
        if (cmp === 0) {
          cmp = (a.leadScore || 0) - (b.leadScore || 0);
        }
        if (cmp === 0) {
          cmp = textCollator.compare(a.businessName || '', b.businessName || '');
        }
        break;
    }
    return cmp * factor;
  });
}

/**
 * Paginate an array of records (default 25 per page).
 */
export function paginateRecords(records, requestedPage = 1, pageSize = 25) {
  const safeList = Array.isArray(records) ? records : [];
  const safeSize = Math.max(1, Number(pageSize) || 25);
  const totalItems = safeList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const page = Math.min(Math.max(1, Math.floor(Number(requestedPage) || 1)), totalPages);
  const startIndex = (page - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);

  return {
    items: safeList.slice(startIndex, endIndex),
    page,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
  };
}

/**
 * Extract sorted select dropdown options with live counts from the dataset.
 */
export function extractFacetOptions(records) {
  const metroMap = new Map();
  const licenseMap = new Map();
  const citiesSet = new Set();

  for (const rec of records || []) {
    if (!rec) continue;
    const prevMetro = metroMap.get(rec.metro) || {
      slug: rec.metro,
      name: rec.metroName || rec.metro,
      state: rec.state || '',
      count: 0,
    };
    prevMetro.count += 1;
    metroMap.set(rec.metro, prevMetro);

    const licKey = rec.licenseType || 'Alcohol License';
    licenseMap.set(licKey, (licenseMap.get(licKey) || 0) + 1);

    if (rec.city) {
      citiesSet.add(`${rec.city.toLowerCase()}|${rec.state || ''}`);
    }
  }

  const metros = [...metroMap.values()].sort((a, b) => textCollator.compare(a.name, b.name));
  const licenseTypes = [...licenseMap.entries()]
    .map(([label, count]) => ({ value: label, label, count }))
    .sort((a, b) => b.count - a.count || textCollator.compare(a.label, b.label));

  return {
    metros,
    licenseTypes,
    uniqueCitiesCount: citiesSet.size,
  };
}
