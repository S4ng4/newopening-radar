/**
 * Entity Resolution & Deduplication Engine.
 *
 * Resolves 1..N administrative SourceRecords into canonical CommercialLeads.
 * Preserves full traceability via `lead.sourceRecords[]` and reports exact
 * deduplication telemetry (`totalSourceRecords`, `resolvedLeads`, `mergedDuplicates`).
 */

import { hashKey } from './records.js';

const LEGAL_SUFFIX_RE = /\b(llc|l\.l\.c\.|inc|inc\.|incorporated|corp|corp\.|corporation|ltd|ltd\.|lp|l\.p\.|llp|co|co\.|company|group|holdings|hospitality|enterprises|ventures|operating|dba)\b/gi;
const STREET_SUFFIX_MAP = {
  street: 'st',
  avenue: 'ave',
  boulevard: 'blvd',
  road: 'rd',
  drive: 'dr',
  lane: 'ln',
  place: 'pl',
  court: 'ct',
  highway: 'hwy',
  parkway: 'pkwy',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
};

/**
 * Normalize a business/legal name for cross-filing entity matching.
 */
export function normalizeEntityName(name) {
  if (typeof name !== 'string') return '';
  return name
    .toLowerCase()
    .replace(LEGAL_SUFFIX_RE, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize a street line for location-aware entity matching.
 */
export function normalizeStreetCore(address) {
  if (typeof address !== 'string' || address === 'Address pending') return '';
  const tokens = address
    .toLowerCase()
    .replace(/\b(suite|ste|apt|unit|space|fl|floor|#)\s*[a-z0-9-]*\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => STREET_SUFFIX_MAP[t] || t);
  return tokens.join(' ').trim();
}

/**
 * Build a deterministic entity resolution key so multiple filings for the same
 * venue (e.g., TX FB + MB filings, or duplicate L&I / DOB + SLA filings) merge cleanly.
 */
export function buildEntityResolutionKey(record) {
  const metro = String(record.metro || 'us').toLowerCase();
  const normName = normalizeEntityName(record.tradeName || record.businessName || record.legalName || '');
  const normStreet = normalizeStreetCore(record.address || '');
  const normCity = String(record.city || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const state = String(record.state || '').toLowerCase();

  // If we have both a meaningful name and a street address, match across filings & sources
  if (normName.length >= 3 && normStreet.length >= 3) {
    return `${metro}|${state}|${normCity}|${normName}|${normStreet}`;
  }
  // Otherwise fall back to explicit source slug when available
  if (record.venueSlug) {
    return `${metro}|slug|${record.venueSlug}`;
  }
  return `${metro}|fallback|${record.sourceRecordId}`;
}

/**
 * Build a stable backward-compatible Lead ID so existing localStorage CRM records
 * continue matching the exact same venue across upgrades.
 */
function buildLeadId(primaryRecord, resolutionKey) {
  if (primaryRecord.venueSlug) {
    return `${primaryRecord.metro}__${primaryRecord.venueSlug}`;
  }
  return `${primaryRecord.metro || 'us'}__${hashKey(resolutionKey)}`;
}

const STATUS_PRIORITY = {
  approved: 3,
  in_buildout: 2,
  new: 1,
  unknown: 0,
};

/**
 * Resolve an array of administrative SourceRecords into deduplicated CommercialLeads.
 *
 * @param {Array<object>} sourceRecords
 * @returns {{ leads: Array<object>, stats: { totalSourceRecords: number, resolvedLeads: number, mergedDuplicates: number } }}
 */
export function resolveEntities(sourceRecords) {
  const safeRecords = Array.isArray(sourceRecords) ? sourceRecords.filter(Boolean) : [];
  const groups = new Map();
  const seenRecordIds = new Set();

  for (const rec of safeRecords) {
    // Skip exact duplicate sourceRecordId
    if (rec.sourceRecordId && seenRecordIds.has(rec.sourceRecordId)) continue;
    if (rec.sourceRecordId) seenRecordIds.add(rec.sourceRecordId);

    const key = buildEntityResolutionKey(rec);
    const list = groups.get(key) || [];
    list.push(rec);
    groups.set(key, list);
  }

  const leads = [];

  for (const [resolutionKey, group] of groups.entries()) {
    // Sort records inside group: highest quality first, then most recent filingDate
    const ordered = [...group].sort((a, b) => {
      const qDiff = (b.quality?.score || 0) - (a.quality?.score || 0);
      if (qDiff !== 0) return qDiff;
      const dA = a.filingDate ? Date.parse(`${a.filingDate}T00:00:00Z`) || 0 : 0;
      const dB = b.filingDate ? Date.parse(`${b.filingDate}T00:00:00Z`) || 0 : 0;
      return dB - dA;
    });

    const primary = ordered[0];
    const tradeName = ordered.find((r) => r.tradeName)?.tradeName || null;
    const legalName = ordered.find((r) => r.legalName)?.legalName || null;
    const ownerName = ordered.find((r) => r.ownerName)?.ownerName || null;
    const address = ordered.find((r) => r.address && r.address !== 'Address pending')?.address || 'Address pending';
    const rawStreet = ordered.find((r) => r.rawAddress)?.rawAddress || null;
    const zip = ordered.find((r) => r.zip)?.zip || null;
    const pageUrl = ordered.find((r) => r.sourceUrl)?.sourceUrl || null;
    const geoRecord = ordered.find((r) => Number.isFinite(r.observedLat) && Number.isFinite(r.observedLng));
    const observedLat = geoRecord ? geoRecord.observedLat : null;
    const observedLng = geoRecord ? geoRecord.observedLng : null;

    // Earliest filing date & latest filing date across linked records
    const dated = ordered
      .map((r) => ({ date: r.filingDate, ts: r.filingDate ? Date.parse(`${r.filingDate}T00:00:00Z`) : NaN }))
      .filter((x) => Number.isFinite(x.ts))
      .sort((a, b) => b.ts - a.ts);

    const latestFilingDate = dated[0]?.date || null;
    const latestFilingTs = dated[0]?.ts || 0;
    const earliestFilingDate = dated[dated.length - 1]?.date || null;

    // Highest administrative status among linked filings
    const bestStatus = ordered.reduce((best, r) => {
      const cur = r.filingStatus || 'unknown';
      return (STATUS_PRIORITY[cur] || 0) > (STATUS_PRIORITY[best] || 0) ? cur : best;
    }, 'unknown');

    // Aggregate unique source identifiers & data quality
    const sourceIds = [...new Set(ordered.map((r) => r.sourceId).filter(Boolean))];
    const sourceNames = [...new Set(ordered.map((r) => r.sourceName).filter(Boolean))];
    const avgQualityScore = Math.round(
      ordered.reduce((sum, r) => sum + (r.quality?.score || 0), 0) / ordered.length
    );
    const qualityFlags = [...new Set(ordered.flatMap((r) => r.quality?.flags || []))];
    const qualityTier = avgQualityScore >= 80 ? 'High' : avgQualityScore >= 60 ? 'Medium' : 'Low';

    const collectedAt = ordered.map((r) => r.collectedAt).filter(Boolean).sort()[0] || new Date().toISOString();
    const lastVerifiedAt = ordered.map((r) => r.lastVerifiedAt).filter(Boolean).sort().slice(-1)[0] || collectedAt;

    const leadId = buildLeadId(primary, resolutionKey);
    const normalizedEntityName = normalizeEntityName(tradeName || primary.businessName || legalName || '');
    const normalizedAddress = normalizeStreetCore(address || '');

    leads.push({
      id: leadId,
      entityKey: resolutionKey,
      businessName: tradeName || primary.businessName,
      tradeName,
      legalName,
      ownerName,
      address,
      rawStreet,
      city: primary.city,
      state: primary.state,
      zip,
      observedLat,
      observedLng,
      metro: primary.metro,
      metroName: primary.metroName,
      filingDate: latestFilingDate,
      earliestFilingDate,
      filingTimestamp: latestFilingTs,
      status: bestStatus,
      pageUrl,
      source: sourceNames.join(' + '),
      sourceIds,
      sourceNames,
      sourceCount: ordered.length,
      collectedAt,
      lastVerifiedAt,
      deduplication: {
        isDeduplicated: true,
        entityKey: resolutionKey,
        normalizedEntityName,
        normalizedAddress,
        duplicateGroupSize: ordered.length,
        mergedFilingCount: Math.max(0, ordered.length - 1),
      },
      dataQuality: {
        score: avgQualityScore,
        tier: qualityTier,
        flags: qualityFlags,
      },
      // Strict traceability: every linked administrative SourceRecord is preserved intact
      sourceRecords: ordered,
      // Backward-compatible filing summary & raw reference for existing consumers
      filings: ordered.map((r) => ({
        source: r.agencyName,
        type: r.filingType,
        date: r.filingDate,
        license_type: r.filingCode,
        license_num: r.licenseNumber || null,
      })),
      raw: primary.originalRecord,
    });
  }

  return {
    leads,
    stats: {
      totalSourceRecords: safeRecords.length,
      resolvedLeads: leads.length,
      mergedDuplicates: Math.max(0, safeRecords.length - leads.length),
    },
  };
}

/**
 * Deduplicate an array of lead objects using Normalized Address + Normalized Entity Name,
 * keeping the highest-scoring / highest-quality lead when duplicates appear.
 */
export function deduplicateLeads(leads = []) {
  if (!Array.isArray(leads) || leads.length === 0) {
    return { leads: [], removedCount: 0 };
  }

  const byKey = new Map();
  let removedCount = 0;

  for (const lead of leads) {
    if (!lead) continue;
    const normName = normalizeEntityName(lead.tradeName || lead.businessName || lead.legalName || '');
    const normAddr = normalizeStreetCore(lead.address || '');
    const cityKey = String(lead.city || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const stateKey = String(lead.state || '').toLowerCase();
    const dedupeKey =
      normName.length >= 3 && normAddr.length >= 3
        ? `${stateKey}|${cityKey}|${normName}|${normAddr}`
        : lead.entityKey || lead.id;

    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, lead);
    } else {
      removedCount += 1;
      const existingRank = (existing.leadScore || 0) * 10 + (existing.sourceCount || 1);
      const currentRank = (lead.leadScore || 0) * 10 + (lead.sourceCount || 1);
      if (currentRank > existingRank) {
        byKey.set(dedupeKey, lead);
      }
    }
  }

  return {
    leads: [...byKey.values()],
    removedCount,
  };
}
