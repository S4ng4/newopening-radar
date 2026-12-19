/**
 * PourWire JSON API + City of Philadelphia L&I -> NewOpening Radar schema adapter.
 * Pure ES module (zero DOM dependencies, unit-testable in Node).
 */

export const POURWIRE_API_BASE = 'https://pourwire.com/api/public/openings';
export const POURWIRE_REF = 'newopening-radar';
export const PHILADELPHIA_API_BASE = 'https://phl.carto.com/api/v2/sql';

export const DEFAULT_METROS = [
  { slug: 'new-york', name: 'New York City', state: 'NY', provider: 'pourwire' },
  { slug: 'philadelphia', name: 'Philadelphia', state: 'PA', provider: 'phl-li' },
  { slug: 'los-angeles', name: 'Los Angeles', state: 'CA', provider: 'pourwire' },
  { slug: 'houston', name: 'Houston', state: 'TX', provider: 'pourwire' },
  { slug: 'dallas-fort-worth', name: 'Dallas–Fort Worth', state: 'TX', provider: 'pourwire' },
  { slug: 'austin', name: 'Austin', state: 'TX', provider: 'pourwire' },
  { slug: 'miami', name: 'Miami–Fort Lauderdale', state: 'FL', provider: 'pourwire' },
  { slug: 'phoenix', name: 'Phoenix', state: 'AZ', provider: 'pourwire' },
  { slug: 'chicago-suburbs', name: 'Chicago Suburbs', state: 'IL', provider: 'pourwire' },
];

export const EXTRA_METROS = [
  { slug: 'san-antonio', name: 'San Antonio', state: 'TX' },
  { slug: 'orlando', name: 'Orlando', state: 'FL' },
  { slug: 'tampa', name: 'Tampa Bay', state: 'FL' },
  { slug: 'charlotte', name: 'Charlotte', state: 'NC' },
  { slug: 'raleigh', name: 'Raleigh–Durham', state: 'NC' },
  { slug: 'long-island', name: 'Long Island', state: 'NY' },
  { slug: 'westchester', name: 'Westchester', state: 'NY' },
  { slug: 'buffalo', name: 'Buffalo', state: 'NY' },
  { slug: 'rochester', name: 'Rochester', state: 'NY' },
  { slug: 'fairfield-ct', name: 'Fairfield County', state: 'CT' },
];

export const ALL_METROS = [...DEFAULT_METROS, ...EXTRA_METROS];

const STATUS_LABELS = {
  new: 'New Filing',
  in_buildout: 'In Buildout',
  approved: 'Approved',
  unknown: 'Pending Review',
};

const VENUE_TYPE_LABELS = {
  restaurant: 'Restaurant',
  bar: 'Bar / Cocktail',
  'coffee shop': 'Coffee Shop',
  cafe: 'Coffee Shop',
};

/**
 * Stable FNV-1a 32-bit hash for deterministic fallback IDs.
 */
function hashString(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Clean title-case helper for ALL-CAPS municipal strings (e.g. "WEST HOLLYWOOD").
 */
export function smartTitleCase(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  const isAllUpper = trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);
  const isAllLower = trimmed === trimmed.toLowerCase() && /[a-z]/.test(trimmed);
  if (!isAllUpper && !isAllLower) return trimmed;

  const keepUpper = new Set(['LLC', 'INC', 'LP', 'LLP', 'DBA', 'NE', 'NW', 'SE', 'SW', 'NY', 'PA', 'TX', 'CA', 'FL', 'AZ', 'IL', 'NC', 'CT', 'US', 'BBQ']);
  return trimmed
    .toLowerCase()
    .split(' ')
    .map((word) => {
      const bare = word.replace(/[^a-z0-9]/gi, '').toUpperCase();
      if (keepUpper.has(bare)) return word.toUpperCase();
      return word.replace(/(^|[-'/])([a-z])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
    })
    .join(' ');
}

/**
 * Classify a single PourWire filing into a human-friendly license category + raw code.
 */
function classifySingleFiling(filing) {
  if (!filing || typeof filing !== 'object') {
    return { priority: 0, category: 'Alcohol License', code: 'N/A', detail: 'Pending application' };
  }

  const rawCode = filing.license_type != null ? String(filing.license_type).trim() : '';
  const upper = rawCode.toUpperCase();
  const filingType = String(filing.type || '').toLowerCase();
  const source = String(filing.source || '').trim();

  if (filingType === 'building_permit' && !rawCode) {
    return {
      priority: 1,
      category: 'Building Permit',
      code: source || 'Permit',
      detail: 'Building permit / active buildout',
    };
  }

  if (
    upper === 'MB' ||
    upper === '4COP' ||
    upper === '47' ||
    upper === '48' ||
    upper === '1A' ||
    upper === 'SERIES 6' ||
    upper === 'SERIES 12' ||
    upper.includes('MB RESTAURANT') ||
    upper.includes('MB BAR') ||
    upper.includes('FULL LIQUOR') ||
    upper.includes('MIXED BEVERAGE') ||
    upper.includes('SPIRITS') ||
    ['340', '343', '240', '246', '370', '267', '425', '252', '352'].includes(upper)
  ) {
    return {
      priority: 4,
      category: 'Full Liquor',
      code: rawCode || 'Full',
      detail: source ? `${source} · ${rawCode}` : rawCode,
    };
  }

  if (
    upper === 'BG' ||
    upper === '2COP' ||
    upper === '41' ||
    upper === '42' ||
    upper === 'SERIES 7' ||
    upper.includes('BEER') ||
    upper.includes('WINE') ||
    ['111', '140', '241', '341', '141'].includes(upper)
  ) {
    return {
      priority: 3,
      category: 'Beer & Wine',
      code: rawCode || 'B&W',
      detail: source ? `${source} · ${rawCode}` : rawCode,
    };
  }

  if (upper === 'FB') {
    return {
      priority: 2,
      category: 'Food & Beverage',
      code: 'FB',
      detail: source ? `${source} · Food & Beverage Certificate` : 'Food & Beverage',
    };
  }

  if (rawCode) {
    return {
      priority: 2,
      category: 'Alcohol License',
      code: rawCode,
      detail: source ? `${source} · ${rawCode}` : rawCode,
    };
  }

  return {
    priority: 1,
    category: 'Alcohol License',
    code: source || 'Pending',
    detail: filingType === 'license_issued' ? 'License issued' : 'Pending license application',
  };
}

/**
 * Decode all filings on a venue and select the highest-signal license category.
 */
export function decodeLicenseType(filings) {
  if (!Array.isArray(filings) || filings.length === 0) {
    return { category: 'Alcohol License', code: 'N/A', detail: 'Not specified' };
  }

  const classified = filings.map(classifySingleFiling);
  classified.sort((a, b) => b.priority - a.priority);
  const primary = classified[0];

  const uniqueCodes = [...new Set(filings.map((f) => f?.license_type).filter(Boolean).map(String))];
  return {
    category: primary.category,
    code: uniqueCodes.length > 0 ? uniqueCodes.join(' + ') : primary.code,
    detail: primary.detail,
  };
}

/**
 * Extract clean street line without repeating trailing ", City, ZIP" already shown in the City column.
 */
function extractStreetLine(rawStreet, city, zip) {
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

/**
 * Extract a stable deterministic ID for localStorage persistence across reloads.
 */
function buildDeterministicId(raw, metroSlug, businessName, street, filingDate) {
  if (typeof raw?.id === 'string' && raw.id.trim()) {
    return raw.id.trim();
  }
  if (typeof raw?.page_url === 'string' && raw.page_url.includes('/venue/')) {
    try {
      const pathname = new URL(raw.page_url).pathname;
      const slug = pathname.split('/venue/')[1]?.replace(/\/+$/, '');
      if (slug) return `${metroSlug || 'us'}__${slug}`;
    } catch {
      // Fall through to hash ID
    }
  }
  const seed = [metroSlug, businessName, street, filingDate].map((v) => String(v || '').toLowerCase().trim()).join('|');
  return `${metroSlug || 'us'}__${hashString(seed)}`;
}

/**
 * Normalize a raw PourWire record into NewOpening Radar's canonical schema.
 * Safe against null, undefined, or partial records.
 *
 * @param {object} raw - Raw opening record from PourWire API
 * @param {object} [meta] - Metro-level metadata ({ metro, metro_name, state, source })
 */
export function normalizeRecord(raw, meta = {}) {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const safeMeta = meta && typeof meta === 'object' ? meta : {};

  const metroSlug = String(safeMeta.metro || safeRaw.metro || 'unknown').trim().toLowerCase();
  const catalogEntry = ALL_METROS.find((m) => m.slug === metroSlug);

  const metroName = String(
    safeMeta.metro_name || safeRaw.metro_name || catalogEntry?.name || smartTitleCase(metroSlug.replace(/-/g, ' '))
  ).trim();

  const state = String(safeMeta.state || safeRaw.state || catalogEntry?.state || '').trim().toUpperCase();

  const rawBusiness = typeof safeRaw.business_name === 'string' ? safeRaw.business_name.trim() : '';
  const rawLegal = typeof safeRaw.legal_name === 'string' ? safeRaw.legal_name.trim() : '';
  const businessName = rawBusiness
    ? smartTitleCase(rawBusiness)
    : rawLegal
      ? smartTitleCase(rawLegal)
      : 'Unnamed Venue';

  const city = smartTitleCase(
    typeof safeRaw.city === 'string' && safeRaw.city.trim() ? safeRaw.city : metroName
  );
  const zip = typeof safeRaw.zip === 'string' ? safeRaw.zip.trim() : '';
  const rawStreet = typeof safeRaw.street === 'string' ? safeRaw.street.trim() : '';
  const address = extractStreetLine(rawStreet, city, zip) || 'Address pending';

  const filings = Array.isArray(safeRaw.filings) ? safeRaw.filings.filter((f) => f && typeof f === 'object') : [];
  const licenseInfo = decodeLicenseType(filings);

  const filingDateRaw =
    typeof safeRaw.first_filed === 'string' && safeRaw.first_filed.trim()
      ? safeRaw.first_filed.trim()
      : filings.find((f) => typeof f.date === 'string' && f.date.trim())?.date?.trim() || null;

  const parsedTs = filingDateRaw ? Date.parse(`${filingDateRaw}T00:00:00Z`) : NaN;
  const filingTimestamp = Number.isFinite(parsedTs) ? parsedTs : 0;

  const statusKey = typeof safeRaw.status === 'string' && safeRaw.status.trim()
    ? safeRaw.status.trim().toLowerCase()
    : 'unknown';
  const status = STATUS_LABELS[statusKey] ? statusKey : 'unknown';

  const venueKey = typeof safeRaw.venue_type === 'string' ? safeRaw.venue_type.trim().toLowerCase() : '';
  const venueType = venueKey || 'restaurant';

  const confidence =
    typeof safeRaw.confidence === 'number' && Number.isFinite(safeRaw.confidence)
      ? Math.max(0, Math.min(1, safeRaw.confidence))
      : null;

  const id = buildDeterministicId(safeRaw, metroSlug, businessName, rawStreet || address, filingDateRaw);

  return {
    id,
    businessName,
    legalName: rawLegal || null,
    ownerName: null,
    address,
    rawStreet: rawStreet || null,
    city,
    state,
    zip: zip || null,
    metro: metroSlug,
    metroName,
    venueType,
    venueTypeLabel: VENUE_TYPE_LABELS[venueType] || 'Hospitality Venue',
    licenseType: licenseInfo.category,
    licenseCode: licenseInfo.code,
    licenseDetail: licenseInfo.detail,
    filingDate: filingDateRaw,
    filingTimestamp,
    estimatedOpening: typeof safeRaw.estimated_opening === 'string' && safeRaw.estimated_opening.trim()
      ? safeRaw.estimated_opening.trim()
      : null,
    status,
    statusLabel: STATUS_LABELS[status] || STATUS_LABELS.unknown,
    confidence,
    pageUrl: typeof safeRaw.page_url === 'string' && safeRaw.page_url.startsWith('http')
      ? safeRaw.page_url
      : null,
    filings,
    source: safeMeta.source || 'PourWire (pourwire.com)',
    raw: safeRaw,
  };
}

/**
 * Normalize an entire PourWire metro JSON payload.
 */
export function normalizeFeedResponse(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.openings)) {
    return [];
  }
  const meta = {
    metro: payload.metro,
    metro_name: payload.metro_name,
    state: payload.state,
    source: payload.source,
  };
  return payload.openings.map((item) => normalizeRecord(item, meta));
}

/**
 * Build SQL query for City of Philadelphia L&I Business Licenses (OpenDataPhilly Carto API).
 */
export function buildPhiladelphiaSql(limit = 60, lookbackDays = 90) {
  const cutoff = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 60)));
  return [
    'SELECT licensenum, licensetype, licensestatus, initialissuedate, mostrecentissuedate, expirationdate,',
    'business_name, legalname, legalentitytype, address, zip, business_mailing_address, ownercontact1name,',
    'ST_Y(the_geom) AS lat, ST_X(the_geom) AS lng',
    'FROM business_licenses',
    "WHERE licensetype IN ('Food Preparing and Serving (30+ SEATS)', 'Food Preparing and Serving', 'Sidewalk Cafe', 'Special Assembly Occupancy')",
    `AND initialissuedate >= '${cutoff}'`,
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%childcare%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%daycare%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%school%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%academy%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%montessori%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%learning center%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%church%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%mini market%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%super market%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%supermarket%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%food market%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%grocery%'",
    "AND COALESCE(business_name, legalname, '') NOT ILIKE '%hospital%'",
    'ORDER BY initialissuedate DESC',
    `LIMIT ${safeLimit}`,
  ].join(' ');
}

/**
 * Parse a Philadelphia L&I street address & ZIP from `address` or `business_mailing_address`.
 */
function parsePhiladelphiaAddress(rawAddress, rawMailing, rawZip) {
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
 * Classify City of Philadelphia L&I hospitality license types.
 */
function decodePhiladelphiaLicense(licenseTypeRaw) {
  const raw = String(licenseTypeRaw || '').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('30+')) {
    return {
      category: 'Restaurant (30+ Seats)',
      code: 'L&I 30+ Seats',
      detail: 'City of Philadelphia L&I · Food Preparing & Serving (30+ Seats)',
      venueType: 'restaurant',
    };
  }
  if (lower.includes('special assembly')) {
    return {
      category: 'Bar / Assembly',
      code: 'L&I Assembly',
      detail: 'City of Philadelphia L&I · Special Assembly Occupancy',
      venueType: 'bar',
    };
  }
  if (lower.includes('sidewalk cafe')) {
    return {
      category: 'Sidewalk Cafe',
      code: 'L&I Sidewalk',
      detail: 'City of Philadelphia L&I · Sidewalk Cafe License',
      venueType: 'restaurant',
    };
  }
  return {
    category: 'Food & Beverage',
    code: 'L&I Food',
    detail: raw ? `City of Philadelphia L&I · ${raw}` : 'City of Philadelphia L&I',
    venueType: 'restaurant',
  };
}

/**
 * Normalize a single City of Philadelphia L&I Business License row into NewOpening Radar's canonical schema.
 * Safe against null/missing fields.
 */
export function normalizePhiladelphiaRecord(raw) {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};

  const rawBusiness = typeof safeRaw.business_name === 'string' ? safeRaw.business_name.trim() : '';
  const rawLegal = typeof safeRaw.legalname === 'string' ? safeRaw.legalname.trim() : '';
  const businessName = rawBusiness
    ? smartTitleCase(rawBusiness)
    : rawLegal
      ? smartTitleCase(rawLegal)
      : 'Unnamed Venue';

  const ownerName =
    typeof safeRaw.ownercontact1name === 'string' && safeRaw.ownercontact1name.trim()
      ? smartTitleCase(safeRaw.ownercontact1name)
      : null;

  const { street, zip } = parsePhiladelphiaAddress(
    safeRaw.address,
    safeRaw.business_mailing_address,
    safeRaw.zip
  );

  const lic = decodePhiladelphiaLicense(safeRaw.licensetype);
  const licenseNum = safeRaw.licensenum != null ? String(safeRaw.licensenum).trim() : '';

  const isoRaw = typeof safeRaw.initialissuedate === 'string' ? safeRaw.initialissuedate.trim() : '';
  const filingDate = isoRaw && /^\d{4}-\d{2}-\d{2}/.test(isoRaw) ? isoRaw.slice(0, 10) : null;
  const parsedTs = filingDate ? Date.parse(`${filingDate}T00:00:00Z`) : NaN;
  const filingTimestamp = Number.isFinite(parsedTs) ? parsedTs : 0;

  const rawStatus = String(safeRaw.licensestatus || '').trim().toLowerCase();
  const status = rawStatus === 'active'
    ? 'approved'
    : rawStatus.includes('pending') || rawStatus.includes('process')
      ? 'new'
      : 'unknown';

  const id = licenseNum
    ? `philadelphia__li_${licenseNum}`
    : buildDeterministicId(safeRaw, 'philadelphia', businessName, street, filingDate);

  const filings = [
    {
      source: 'City of Philadelphia L&I',
      type: status === 'approved' ? 'license_issued' : 'license_application',
      date: filingDate,
      license_type: safeRaw.licensetype || null,
      license_num: licenseNum || null,
    },
  ];

  return {
    id,
    businessName,
    legalName: rawLegal || null,
    ownerName,
    address: street,
    rawStreet: safeRaw.address || safeRaw.business_mailing_address || null,
    city: 'Philadelphia',
    state: 'PA',
    zip,
    metro: 'philadelphia',
    metroName: 'Philadelphia',
    venueType: lic.venueType,
    venueTypeLabel: VENUE_TYPE_LABELS[lic.venueType] || 'Hospitality Venue',
    licenseType: lic.category,
    licenseCode: licenseNum ? `${lic.code} #${licenseNum}` : lic.code,
    licenseDetail: lic.detail,
    filingDate,
    filingTimestamp,
    estimatedOpening: filingDate ? 'L&I Active / Opening Soon' : null,
    status,
    statusLabel: STATUS_LABELS[status] || STATUS_LABELS.unknown,
    confidence: status === 'approved' ? 0.85 : 0.6,
    pageUrl: 'https://opendataphilly.org/datasets/licenses-and-inspections-business-licenses/',
    filings,
    source: 'City of Philadelphia L&I (OpenDataPhilly)',
    raw: safeRaw,
  };
}

/**
 * Normalize an array of Philadelphia Carto API rows.
 */
export function normalizePhiladelphiaFeed(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => normalizePhiladelphiaRecord(row));
}

/**
 * Build Google Maps search link for a venue's exact location.
 */
export function buildMapsUrl(record) {
  if (!record || typeof record !== 'object') {
    return 'https://www.google.com/maps';
  }
  const locationParts = [];
  if (record.address && record.address !== 'Address pending') {
    locationParts.push(record.address);
  }
  if (record.city) locationParts.push(record.city);
  if (record.state) locationParts.push(record.state);
  if (record.zip) locationParts.push(record.zip);

  const query = locationParts.length > 0
    ? locationParts.join(', ')
    : [record.businessName, record.metroName].filter(Boolean).join(', ');

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Build Google quick-search link to find owner, website, or social profiles.
 */
export function buildOwnerSearchUrl(record) {
  if (!record || typeof record !== 'object') {
    return 'https://www.google.com/';
  }
  const terms = [`"${record.businessName || ''}"`];
  if (record.ownerName) terms.push(`"${record.ownerName}"`);
  if (record.city) terms.push(`"${record.city}"`);
  if (record.state) terms.push(record.state);
  terms.push('(owner OR website OR Instagram OR opening)');
  return `https://www.google.com/search?q=${encodeURIComponent(terms.join(' '))}`;
}

/**
 * Generate pre-filled cold email and cold call scripts for a lead (Standard & Concise tones).
 */
export function buildOutreachTemplates(record) {
  const name = record?.businessName || 'your new venue';
  const greeting = record?.ownerName ? `Hi ${record.ownerName}` : `Hi ${name} team`;
  const contactTarget = record?.ownerName || `the owner or GM for ${name}`;
  const cityState = [record?.city, record?.state].filter(Boolean).join(', ') || 'your area';
  const address = record?.address && record.address !== 'Address pending' ? record.address : cityState;
  const license = record?.licenseType || 'hospitality license';
  const openingWindow = record?.estimatedOpening || 'the coming months';

  return {
    standard: {
      emailSubject: `Pre-opening partner for ${name} in ${cityState}`,
      emailBody: [
        `${greeting},`,
        '',
        `Congratulations on the upcoming opening of ${name} in ${cityState}! We noticed your recent ${license} filing near ${address} (${openingWindow}).`,
        '',
        `We specialize in supporting independent restaurants and bars ahead of launch with pre-opening pricing, fast onboarding, and reliable delivery schedules before doors open.`,
        '',
        `Would you be open to a quick 10-minute intro this week—or should I send over our new-opening starter catalog?`,
        '',
        `Best regards,`,
        `[Your Name] · [Company]`,
        `[Phone / Booking Link]`,
      ].join('\n'),
      callScript: [
        `OPENER (15s):`,
        `"Hi, is this ${contactTarget}? This is [Name] with [Company]."`,
        '',
        `CONTEXT (15s):`,
        `"Saw your recent ${license} filing on ${address} ahead of opening in ${cityState}. Usually owners lock in their core vendors 30–60 days before launch."`,
        '',
        `CALL TO ACTION:`,
        `"Have you finalized your vendor lineup yet, or can I send over our new-venue launch terms today so you have a benchmark quote?"`,
      ].join('\n'),
    },
    concise: {
      emailSubject: `Quick intro before ${name} opens (${cityState})`,
      emailBody: [
        `${greeting},`,
        '',
        `Saw your ${license} filing for ${name} on ${address} — congrats on the new spot!`,
        '',
        `We help new venues in ${cityState} lock in pre-opening supplier pricing before launch day. Worth sending over a 1-page rate sheet?`,
        '',
        `Best,`,
        `[Your Name] · [Company]`,
      ].join('\n'),
      callScript: [
        `DIRECT PITCH (20s):`,
        `"Hi ${record?.ownerName || 'there'}, [Name] from [Company]. Saw ${name} is getting ready to open on ${address}. We supply independent venues across ${cityState} — are you still comparing quotes for opening day, or all set?"`,
      ].join('\n'),
    },
  };
}
