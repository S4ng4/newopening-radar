/**
 * Data Governance Layer — Administrative Source Records.
 *
 * Strictly separates raw administrative license/permit records from
 * resolved commercial leads. Every SourceRecord retains:
 *   - sourceId
 *   - sourceName
 *   - sourceRecordId
 *   - originalRecord (unmodified payload)
 *   - collectedAt
 *   - lastVerifiedAt
 *   - quality: { score (0..100), tier, flags[] }
 */

import { ALL_METROS, smartTitleCase } from './adapter.js';

export const SOURCE_IDS = {
  POURWIRE: 'pourwire_public_api',
  PHL_LI: 'opendataphilly_li_business_licenses',
};

const QUALITY_FLAG_LABELS = {
  missing_trade_name: 'Missing DBA / trade name (legal entity only)',
  missing_legal_name: 'Missing legal entity name',
  missing_owner_contact: 'No owner / contact name in public filing',
  missing_street_address: 'Street address missing',
  block_level_address: 'Block-level street only (no house number)',
  missing_zip: 'ZIP code missing',
  missing_filing_date: 'Filing date missing',
  missing_license_code: 'License class/code unspecified',
};

export function describeQualityFlag(flag) {
  return QUALITY_FLAG_LABELS[flag] || flag;
}

/**
 * Deterministic 32-bit FNV-1a hash for stable record identifiers.
 */
export function hashKey(input) {
  const str = String(input || '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Assess administrative record data completeness & quality indicators.
 */
export function computeDataQuality(fields) {
  const flags = [];
  let score = 100;

  if (!fields.tradeName) {
    flags.push('missing_trade_name');
    score -= 14;
  }
  if (!fields.legalName) {
    flags.push('missing_legal_name');
    score -= 8;
  }
  if (!fields.ownerName) {
    flags.push('missing_owner_contact');
    score -= 10;
  }
  if (!fields.address || fields.address === 'Address pending') {
    flags.push('missing_street_address');
    score -= 22;
  } else if (!/\d/.test(fields.address)) {
    flags.push('block_level_address');
    score -= 8;
  }
  if (!fields.zip) {
    flags.push('missing_zip');
    score -= 6;
  }
  if (!fields.filingDate) {
    flags.push('missing_filing_date');
    score -= 16;
  }
  if (!fields.filingCode) {
    flags.push('missing_license_code');
    score -= 8;
  }

  score = Math.max(0, Math.min(100, score));
  const tier = score >= 80 ? 'High' : score >= 60 ? 'Medium' : 'Low';
  return { score, tier, flags };
}

function cleanStreetLine(rawStreet, city, zip) {
  if (typeof rawStreet !== 'string') return '';
  let street = rawStreet.trim();
  if (!street) return '';
  const parts = street.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const cityNorm = String(city || '').trim().toLowerCase();
    const zipNorm = String(zip || '').trim().toLowerCase();
    const filtered = parts.filter((part, idx) => {
      if (idx === 0) return true;
      const lower = part.toLowerCase();
      if (zipNorm && lower === zipNorm) return false;
      if (cityNorm && lower === cityNorm) return false;
      return true;
    });
    street = filtered.join(', ');
  }
  return smartTitleCase(street);
}

function parsePhiladelphiaStreet(rawAddress, rawMailing, rawZip) {
  let zip = typeof rawZip === 'string' ? rawZip.trim().slice(0, 5) : '';
  const direct = typeof rawAddress === 'string' ? rawAddress.trim() : '';
  if (direct) {
    return { street: smartTitleCase(direct), zip: zip || null };
  }
  const mailing = typeof rawMailing === 'string' ? rawMailing.trim().replace(/\s+/g, ' ') : '';
  if (!mailing) {
    return { street: 'Address pending', zip: zip || null };
  }
  if (!zip) {
    const zipMatch = mailing.match(/\b(191\d{2})\b/);
    if (zipMatch) zip = zipMatch[1];
  }
  const cleaned = mailing
    .replace(/,?\s*philadelphia,*\s*,?\s*pa\b.*$/i, '')
    .replace(/,?\s*pa,*\s*,?\s*pa\b.*$/i, '')
    .replace(/,?\s*pa\s+\d{5}.*$/i, '')
    .replace(/\bUSA$/i, '')
    .replace(/[,\s]+$/g, '')
    .trim();
  return {
    street: cleaned ? smartTitleCase(cleaned) : smartTitleCase(mailing),
    zip: zip || null,
  };
}

/**
 * Convert a single PourWire opening payload into 1..N traceable SourceRecords
 * (one per underlying administrative filing, or one record if filings array is empty).
 */
export function buildPourWireSourceRecords(raw, meta = {}, timestamps = {}) {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const safeMeta = meta && typeof meta === 'object' ? meta : {};
  const nowIso = new Date().toISOString();
  const collectedAt = timestamps.collectedAt || nowIso;
  const lastVerifiedAt = timestamps.lastVerifiedAt || collectedAt;

  const metroSlug = String(safeMeta.metro || safeRaw.metro || 'unknown').trim().toLowerCase();
  const catalogEntry = ALL_METROS.find((m) => m.slug === metroSlug);
  const metroName = String(
    safeMeta.metro_name || safeRaw.metro_name || catalogEntry?.name || smartTitleCase(metroSlug.replace(/-/g, ' '))
  ).trim();
  const state = String(safeMeta.state || safeRaw.state || catalogEntry?.state || '').trim().toUpperCase();

  const tradeName = typeof safeRaw.business_name === 'string' && safeRaw.business_name.trim()
    ? smartTitleCase(safeRaw.business_name)
    : null;
  const legalName = typeof safeRaw.legal_name === 'string' && safeRaw.legal_name.trim()
    ? safeRaw.legal_name.trim()
    : null;
  const displayName = tradeName || (legalName ? smartTitleCase(legalName) : 'Unnamed Venue');

  const city = smartTitleCase(
    typeof safeRaw.city === 'string' && safeRaw.city.trim() ? safeRaw.city : metroName
  );
  const zip = typeof safeRaw.zip === 'string' && safeRaw.zip.trim() ? safeRaw.zip.trim() : null;
  const rawAddress = typeof safeRaw.street === 'string' && safeRaw.street.trim() ? safeRaw.street.trim() : null;
  const address = cleanStreetLine(rawAddress || '', city, zip || '') || 'Address pending';

  const rawFilings = Array.isArray(safeRaw.filings) && safeRaw.filings.length > 0
    ? safeRaw.filings.filter((f) => f && typeof f === 'object')
    : [null];

  let venueSlug = null;
  if (typeof safeRaw.page_url === 'string' && safeRaw.page_url.includes('/venue/')) {
    try {
      venueSlug = new URL(safeRaw.page_url).pathname.split('/venue/')[1]?.replace(/\/+$/, '') || null;
    } catch {
      venueSlug = null;
    }
  }
  const baseKey = venueSlug || hashKey(`${metroSlug}|${displayName}|${rawAddress || address}|${safeRaw.first_filed || ''}`);

  return rawFilings.map((filing, idx) => {
    const filingDate = (typeof filing?.date === 'string' && filing.date.trim())
      || (typeof safeRaw.first_filed === 'string' && safeRaw.first_filed.trim())
      || null;
    const filingCode = filing?.license_type != null && String(filing.license_type).trim()
      ? String(filing.license_type).trim()
      : null;
    const agencyName = typeof filing?.source === 'string' && filing.source.trim()
      ? filing.source.trim()
      : 'State Liquor / Permit Registry';
    const filingType = typeof filing?.type === 'string' && filing.type.trim()
      ? filing.type.trim().toLowerCase()
      : 'liquor_license_application';

    const quality = computeDataQuality({
      tradeName,
      legalName,
      ownerName: null,
      address,
      zip,
      filingDate,
      filingCode,
    });

    return {
      sourceRecordId: `pourwire:${metroSlug}:${baseKey}:${idx}`,
      sourceId: SOURCE_IDS.POURWIRE,
      sourceName: `PourWire · ${agencyName}`,
      agencyName,
      jurisdiction: state || 'US',
      metro: metroSlug,
      metroName,
      venueSlug,
      filingType,
      filingCode,
      filingStatus: typeof safeRaw.status === 'string' && safeRaw.status.trim()
        ? safeRaw.status.trim().toLowerCase()
        : 'unknown',
      filingDate,
      businessName: displayName,
      tradeName,
      legalName,
      ownerName: null,
      venueTypeHint: typeof safeRaw.venue_type === 'string' ? safeRaw.venue_type.trim().toLowerCase() : null,
      estimatedOpeningHint: typeof safeRaw.estimated_opening === 'string' && safeRaw.estimated_opening.trim()
        ? safeRaw.estimated_opening.trim()
        : null,
      sourceConfidenceHint: typeof safeRaw.confidence === 'number' && Number.isFinite(safeRaw.confidence)
        ? Math.max(0, Math.min(1, safeRaw.confidence))
        : null,
      address,
      rawAddress,
      city,
      state,
      zip,
      observedLat: null,
      observedLng: null,
      sourceUrl: typeof safeRaw.page_url === 'string' && safeRaw.page_url.startsWith('http')
        ? safeRaw.page_url
        : null,
      collectedAt,
      lastVerifiedAt,
      quality,
      originalRecord: safeRaw,
    };
  });
}

/**
 * Convert an entire PourWire metro feed payload into SourceRecords.
 */
export function buildPourWireFeedRecords(payload, timestamps = {}) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.openings)) {
    return [];
  }
  const meta = {
    metro: payload.metro,
    metro_name: payload.metro_name,
    state: payload.state,
    source: payload.source,
  };
  return payload.openings.flatMap((item) => buildPourWireSourceRecords(item, meta, timestamps));
}

function parseObservedCoord(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max || Math.abs(num) < 0.0001) return null;
  return Number(num.toFixed(6));
}

/**
 * Convert a City of Philadelphia L&I Business License row into a traceable SourceRecord.
 */
export function buildPhiladelphiaSourceRecord(raw, timestamps = {}) {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const nowIso = new Date().toISOString();
  const collectedAt = timestamps.collectedAt || nowIso;
  const lastVerifiedAt = timestamps.lastVerifiedAt || collectedAt;

  const tradeName = typeof safeRaw.business_name === 'string' && safeRaw.business_name.trim()
    ? smartTitleCase(safeRaw.business_name)
    : null;
  const legalName = typeof safeRaw.legalname === 'string' && safeRaw.legalname.trim()
    ? safeRaw.legalname.trim()
    : null;
  const displayName = tradeName || (legalName ? smartTitleCase(legalName) : 'Unnamed Venue');
  const ownerName = typeof safeRaw.ownercontact1name === 'string' && safeRaw.ownercontact1name.trim()
    ? smartTitleCase(safeRaw.ownercontact1name)
    : null;

  const { street, zip } = parsePhiladelphiaStreet(
    safeRaw.address,
    safeRaw.business_mailing_address,
    safeRaw.zip
  );

  const observedLat = parseObservedCoord(safeRaw.lat, -90, 90);
  const observedLng = parseObservedCoord(safeRaw.lng, -180, 180);

  const licenseNum = safeRaw.licensenum != null && String(safeRaw.licensenum).trim()
    ? String(safeRaw.licensenum).trim()
    : null;
  const licenseTypeRaw = typeof safeRaw.licensetype === 'string' && safeRaw.licensetype.trim()
    ? safeRaw.licensetype.trim()
    : null;

  const isoRaw = typeof safeRaw.initialissuedate === 'string' ? safeRaw.initialissuedate.trim() : '';
  const filingDate = isoRaw && /^\d{4}-\d{2}-\d{2}/.test(isoRaw) ? isoRaw.slice(0, 10) : null;

  const rawStatus = String(safeRaw.licensestatus || '').trim().toLowerCase();
  const filingStatus = rawStatus === 'active'
    ? 'approved'
    : rawStatus.includes('pending') || rawStatus.includes('process')
      ? 'new'
      : 'unknown';

  const quality = computeDataQuality({
    tradeName,
    legalName,
    ownerName,
    address: street,
    zip,
    filingDate,
    filingCode: licenseTypeRaw || licenseNum,
  });

  const recordKey = licenseNum || hashKey(`philadelphia|${displayName}|${street}|${filingDate || ''}`);

  return {
    sourceRecordId: `phl_li:${recordKey}`,
    sourceId: SOURCE_IDS.PHL_LI,
    sourceName: 'City of Philadelphia L&I (OpenDataPhilly)',
    agencyName: 'City of Philadelphia L&I',
    jurisdiction: 'PA',
    metro: 'philadelphia',
    metroName: 'Philadelphia',
    venueSlug: licenseNum ? `li_${licenseNum}` : null,
    filingType: filingStatus === 'approved' ? 'license_issued' : 'license_application',
    filingCode: licenseTypeRaw,
    licenseNumber: licenseNum,
    filingStatus,
    filingDate,
    businessName: displayName,
    tradeName,
    legalName,
    ownerName,
    venueTypeHint: licenseTypeRaw && licenseTypeRaw.toLowerCase().includes('assembly') ? 'bar' : 'restaurant',
    estimatedOpeningHint: null,
    sourceConfidenceHint: null,
    address: street,
    rawAddress: safeRaw.address || safeRaw.business_mailing_address || null,
    city: 'Philadelphia',
    state: 'PA',
    zip,
    observedLat: observedLat !== null && observedLng !== null ? observedLat : null,
    observedLng: observedLat !== null && observedLng !== null ? observedLng : null,
    sourceUrl: 'https://opendataphilly.org/datasets/licenses-and-inspections-business-licenses/',
    collectedAt,
    lastVerifiedAt,
    quality,
    originalRecord: safeRaw,
  };
}

export function buildPhiladelphiaFeedRecords(rows, timestamps = {}) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => buildPhiladelphiaSourceRecord(row, timestamps));
}
