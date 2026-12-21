import type { RadarOpening } from '@/types/database';

export const SUPPORTED_METROS = [
  { slug: 'philadelphia', label: 'Philadelphia, PA', state: 'PA', provider: 'phl-li' as const },
  { slug: 'new-york', label: 'New York City, NY', state: 'NY', provider: 'pourwire' as const },
  { slug: 'los-angeles', label: 'Los Angeles, CA', state: 'CA', provider: 'pourwire' as const },
  { slug: 'houston', label: 'Houston, TX', state: 'TX', provider: 'pourwire' as const },
  { slug: 'dallas', label: 'Dallas–Fort Worth, TX', state: 'TX', provider: 'pourwire' as const },
  { slug: 'austin', label: 'Austin, TX', state: 'TX', provider: 'pourwire' as const },
  { slug: 'miami', label: 'Miami–Fort Lauderdale, FL', state: 'FL', provider: 'pourwire' as const },
  { slug: 'phoenix', label: 'Phoenix, AZ', state: 'AZ', provider: 'pourwire' as const },
  { slug: 'chicago', label: 'Chicago Suburbs, IL', state: 'IL', provider: 'pourwire' as const },
] as const;

const POURWIRE_API_BASE = 'https://pourwire.com/api/v1/openings';
const PHILADELPHIA_API_BASE = 'https://phl.carto.com/api/v2/sql';

const FALLBACK_OPENINGS: RadarOpening[] = [
  {
    externalId: 'philadelphia__li_1027177',
    businessName: 'Sri Radhe Keshavaya LLC',
    address: '627 South St, Philadelphia, PA 19147',
    city: 'Philadelphia',
    state: 'PA',
    metro: 'Philadelphia, PA',
    category: 'Restaurant (30+ Seats)',
    stageLabel: 'License Issued',
    filingDate: '2026-12-18',
    leadScore: 86,
    scoreTier: 'Hot',
    sourceName: 'City of Philadelphia L&I',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=627%20South%20St%2C%20Philadelphia%2C%20PA',
  },
  {
    externalId: 'philadelphia__li_1027019',
    businessName: 'Steves Sports Lounge INC',
    address: '5300-02 Market St, Philadelphia, PA 19139',
    city: 'Philadelphia',
    state: 'PA',
    metro: 'Philadelphia, PA',
    category: 'Bar / Assembly',
    stageLabel: 'License Issued',
    filingDate: '2026-12-16',
    leadScore: 78,
    scoreTier: 'Hot',
    sourceName: 'City of Philadelphia L&I',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=5300-02%20Market%20St%2C%20Philadelphia%2C%20PA',
  },
  {
    externalId: 'austin__la-casita-mexican-restaurant',
    businessName: 'La Casita Mexican Restaurant',
    address: 'W Pecan St, Pflugerville, TX 78660',
    city: 'Pflugerville',
    state: 'TX',
    metro: 'Austin, TX',
    category: 'Full Liquor',
    stageLabel: 'Pending Filing',
    filingDate: '2026-12-19',
    leadScore: 81,
    scoreTier: 'Hot',
    sourceName: 'PourWire · TX TABC',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=W%20Pecan%20St%2C%20Pflugerville%2C%20TX',
  },
  {
    externalId: 'dallas__maman-crescent-court',
    businessName: 'Maman Crescent Court LLC',
    address: 'Crescent Ct, Dallas, TX 75201',
    city: 'Dallas',
    state: 'TX',
    metro: 'Dallas–Fort Worth, TX',
    category: 'Full Liquor',
    stageLabel: 'Pending Filing',
    filingDate: '2026-12-18',
    leadScore: 86,
    scoreTier: 'Hot',
    sourceName: 'PourWire · TX TABC',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Crescent%20Ct%2C%20Dallas%2C%20TX',
  },
  {
    externalId: 'houston__prime-time-dining',
    businessName: 'Prime Time Dining',
    address: 'Westheimer Rd, Houston, TX 77057',
    city: 'Houston',
    state: 'TX',
    metro: 'Houston, TX',
    category: 'Full Liquor',
    stageLabel: 'Pending Filing',
    filingDate: '2026-12-18',
    leadScore: 81,
    scoreTier: 'Hot',
    sourceName: 'PourWire · TX TABC',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Westheimer%20Rd%2C%20Houston%2C%20TX',
  },
  {
    externalId: 'new-york__balthazar-annex-llc',
    businessName: 'Mercer Social Hospitality LLC',
    address: 'Mercer St, New York, NY 10012',
    city: 'New York',
    state: 'NY',
    metro: 'New York City, NY',
    category: 'Full Liquor',
    stageLabel: 'Permit / Buildout',
    filingDate: '2026-12-17',
    leadScore: 79,
    scoreTier: 'Hot',
    sourceName: 'PourWire · NY SLA',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Mercer%20St%2C%20New%20York%2C%20NY',
  },
  {
    externalId: 'miami__wynwood-roastery-bar',
    businessName: 'Wynwood Aperitivo Bar LLC',
    address: 'NW 2nd Ave, Miami, FL 33127',
    city: 'Miami',
    state: 'FL',
    metro: 'Miami–Fort Lauderdale, FL',
    category: 'Beer & Wine',
    stageLabel: 'Pending Filing',
    filingDate: '2026-12-16',
    leadScore: 69,
    scoreTier: 'Warm',
    sourceName: 'PourWire · FL DBPR',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=NW%202nd%20Ave%2C%20Miami%2C%20FL',
  },
  {
    externalId: 'los-angeles__silver-lake-osteria',
    businessName: 'Sunset Osteria Group LLC',
    address: 'Sunset Blvd, Los Angeles, CA 90026',
    city: 'Los Angeles',
    state: 'CA',
    metro: 'Los Angeles, CA',
    category: 'Full Liquor',
    stageLabel: 'Pending Filing',
    filingDate: '2026-12-15',
    leadScore: 74,
    scoreTier: 'Warm',
    sourceName: 'PourWire · CA ABC',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Sunset%20Blvd%2C%20Los%20Angeles%2C%20CA',
  },
];

function computeDeterministicScore(
  filingDate: string | null,
  category: string,
  stageLabel: string,
  hasStreet: boolean
): { score: number; tier: 'Hot' | 'Warm' | 'Monitor' } {
  let score = 20;

  if (filingDate) {
    const daysOld = Math.max(
      0,
      Math.floor((Date.now() - Date.parse(`${filingDate}T00:00:00Z`)) / 86_400_000)
    );
    if (daysOld <= 7) score += 28;
    else if (daysOld <= 21) score += 20;
    else if (daysOld <= 45) score += 12;
    else score += 5;
  }

  if (/full liquor|30\+ seats|bar \/ assembly/i.test(category)) score += 26;
  else if (/beer & wine|food & beverage/i.test(category)) score += 18;
  else score += 10;

  if (/buildout|pending/i.test(stageLabel)) score += 14;
  else if (/issued/i.test(stageLabel)) score += 10;

  if (hasStreet) score += 8;

  const clamped = Math.max(15, Math.min(98, score));
  const tier = clamped >= 75 ? 'Hot' : clamped >= 55 ? 'Warm' : 'Monitor';
  return { score: clamped, tier };
}

function makeMapsUrl(address: string, city: string, state: string): string {
  const q = [address, city, state].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

async function fetchJson(url: string, timeoutMs = 4500): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      next: { revalidate: 900 },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPhiladelphiaOpenings(): Promise<RadarOpening[]> {
  const sql = `SELECT licensenum, licensetype, licensestatus, initialissuedate, business_name, legalname, address, zip
    FROM business_licenses
    WHERE licensetype IN (
      'Food Preparing and Serving (30+ SEATS)',
      'Food Preparing and Serving',
      'Special Assembly Occupancy',
      'Food Establishment, Retail Perm Location (Large)'
    )
    AND initialissuedate >= NOW() - INTERVAL '60 days'
    AND COALESCE(business_name, '') NOT ILIKE '%childcare%'
    AND COALESCE(business_name, '') NOT ILIKE '%daycare%'
    AND COALESCE(business_name, '') NOT ILIKE '%learning center%'
    AND COALESCE(business_name, '') NOT ILIKE '%school%'
    ORDER BY initialissuedate DESC
    LIMIT 20`;

  const payload = (await fetchJson(
    `${PHILADELPHIA_API_BASE}?q=${encodeURIComponent(sql)}`
  )) as { rows?: Array<Record<string, unknown>> } | null;

  if (!payload?.rows?.length) return [];

  return payload.rows.map((row) => {
    const name = String(row.business_name || row.legalname || 'Unnamed Venue').trim();
    const rawAddr = String(row.address || 'Philadelphia').trim();
    const zip = row.zip ? String(row.zip).slice(0, 5) : '';
    const fullAddress = [rawAddr, 'Philadelphia', 'PA', zip].filter(Boolean).join(', ');
    const rawType = String(row.licensetype || '');
    const category = /30\+/.test(rawType)
      ? 'Restaurant (30+ Seats)'
      : /Assembly/i.test(rawType)
        ? 'Bar / Assembly'
        : 'Food & Beverage';
    const filingDate = row.initialissuedate
      ? String(row.initialissuedate).slice(0, 10)
      : null;
    const stageLabel =
      String(row.licensestatus || '').toLowerCase() === 'active'
        ? 'License Issued'
        : 'Pending Filing';
    const { score, tier } = computeDeterministicScore(
      filingDate,
      category,
      stageLabel,
      Boolean(row.address)
    );

    return {
      externalId: `philadelphia__li_${String(row.licensenum || name).toLowerCase()}`,
      businessName: name,
      address: fullAddress,
      city: 'Philadelphia',
      state: 'PA',
      metro: 'Philadelphia, PA',
      category,
      stageLabel,
      filingDate,
      leadScore: score,
      scoreTier: tier,
      sourceName: 'City of Philadelphia L&I',
      mapsUrl: makeMapsUrl(rawAddr, 'Philadelphia', 'PA'),
    };
  });
}

async function fetchPourWireMetro(
  metro: (typeof SUPPORTED_METROS)[number]
): Promise<RadarOpening[]> {
  const payload = (await fetchJson(
    `${POURWIRE_API_BASE}?metro=${encodeURIComponent(metro.slug)}&limit=12&ref=newopening-radar-saas`
  )) as { openings?: Array<Record<string, unknown>> } | null;

  if (!payload?.openings?.length) return [];

  return payload.openings.map((item, idx) => {
    const name = String(item.business_name || item.legal_name || `Venue ${idx + 1}`).trim();
    const city = String(item.city || metro.label.split(',')[0]).trim();
    const street = String(item.street || `${city}, ${metro.state}`).trim();
    const statusRaw = String(item.status || 'new').toLowerCase();
    const stageLabel = statusRaw.includes('buildout')
      ? 'Permit / Buildout'
      : statusRaw.includes('approv') || statusRaw.includes('active')
        ? 'License Issued'
        : 'Pending Filing';

    const filings = Array.isArray(item.filings)
      ? (item.filings as Array<Record<string, unknown>>)
      : [];
    const licCode = String(filings[0]?.license_type || '').toUpperCase();
    const sourceAgency = String(filings[0]?.source || 'Public Registry');
    const category = /MB|47|48|OP|370|4COP|LIQUOR/i.test(licCode)
      ? 'Full Liquor'
      : /BG|41|BEER|WINE/i.test(licCode)
        ? 'Beer & Wine'
        : 'Alcohol License';
    const filingDate = item.first_filed ? String(item.first_filed).slice(0, 10) : null;
    const { score, tier } = computeDeterministicScore(
      filingDate,
      category,
      stageLabel,
      Boolean(item.street)
    );

    const slugId = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);

    return {
      externalId: `${metro.slug}__${slugId || idx}`,
      businessName: name,
      address: street,
      city,
      state: metro.state,
      metro: metro.label,
      category,
      stageLabel,
      filingDate,
      leadScore: score,
      scoreTier: tier,
      sourceName: `PourWire · ${sourceAgency}`,
      mapsUrl: makeMapsUrl(street, city, metro.state),
    };
  });
}

/**
 * Fetch live public hospitality filings across supported US metros with resilient fallback.
 */
export async function fetchRadarOpenings(): Promise<{
  openings: RadarOpening[];
  isLive: boolean;
}> {
  const results = await Promise.all([
    fetchPhiladelphiaOpenings(),
    ...SUPPORTED_METROS.filter((m) => m.provider === 'pourwire')
      .slice(0, 5)
      .map((m) => fetchPourWireMetro(m)),
  ]);

  const merged = results.flat();
  if (merged.length === 0) {
    return { openings: FALLBACK_OPENINGS, isLive: false };
  }

  // Deduplicate by externalId & sort newest + highest score first
  const seen = new Set<string>();
  const unique = merged.filter((o) => {
    if (seen.has(o.externalId)) return false;
    seen.add(o.externalId);
    return true;
  });

  unique.sort((a, b) => {
    const dateDiff = (b.filingDate || '').localeCompare(a.filingDate || '');
    return dateDiff !== 0 ? dateDiff : b.leadScore - a.leadScore;
  });

  return { openings: unique, isLive: true };
}
