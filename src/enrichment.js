/**
 * Actionable Commercial Lead Enrichment Engine.
 *
 * Transforms raw administrative hospitality filings into sales-ready commercial intelligence:
 *  - Signal Confidence Badge: Administrative Filing | Verified Buildout | Confirmed Pre-Opening
 *  - Lead Freshness: Filed X days ago / Ingested Y hours ago
 *  - Decision Maker Block: Entity/Owner, Role, Phone, Email, LinkedIn & Google Maps (with Verified / Estimated / Pending Enrichment badges)
 *  - Operational Data: Estimated venue type, liquor license status (Yes / Pending / No), CapEx investment tier
 *  - Commercial Window (Timing Tag): Ideal vendor verticals by opening stage
 *
 * Governance rule: Never fabricate personal emails, phone numbers, or confirmed openings.
 */

import { buildMapsUrl } from './adapter.js';

export const SIGNAL_CONFIDENCE_LEVELS = {
  ADMINISTRATIVE_FILING: 'Administrative Filing',
  VERIFIED_BUILDOUT: 'Verified Buildout',
  CONFIRMED_PRE_OPENING: 'Confirmed Pre-Opening',
};

export const ENRICHMENT_BADGES = {
  VERIFIED: 'Verified',
  ESTIMATED: 'Estimated',
  PENDING: 'Pending Enrichment',
};

/**
 * Build a targeted LinkedIn people search URL for the venue owner / LLC entity.
 */
export function buildLinkedInSearchUrl(lead) {
  const person = lead?.ownerName || '';
  const venue = lead?.businessName || lead?.legalName || '';
  const city = lead?.city || '';
  const keywords = person
    ? `${person} ${city}`.trim()
    : `${venue} ${city} owner OR founder OR partner`.trim();
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(keywords)}`;
}

/**
 * Classify signal confidence strictly from traceable evidence.
 * A plain administrative license application is NEVER promoted to Confirmed Pre-Opening.
 */
export function computeSignalConfidence(lead) {
  const records = Array.isArray(lead?.sourceRecords) ? lead.sourceRecords : [];
  const hasExplicitPreOpeningConfirmation =
    lead?.preOpeningConfirmed === true ||
    records.some(
      (r) =>
        r?.originalRecord?.pre_opening_confirmed === true ||
        r?.filingType === 'confirmed_pre_opening'
    );

  if (hasExplicitPreOpeningConfirmation) {
    return {
      code: 'confirmed_pre_opening',
      label: SIGNAL_CONFIDENCE_LEVELS.CONFIRMED_PRE_OPENING,
      tone: 'confirmed',
      description: 'Confirmed pre-opening backed by direct verification or verified launch announcement.',
      evidence: ['Explicit pre-opening confirmation flag present in linked source record'],
    };
  }

  const hasBuildoutEvidence =
    lead?.status === 'in_buildout' ||
    records.some((r) => r?.filingType === 'building_permit' || r?.filingStatus === 'in_buildout');

  if (hasBuildoutEvidence) {
    return {
      code: 'verified_buildout',
      label: SIGNAL_CONFIDENCE_LEVELS.VERIFIED_BUILDOUT,
      tone: 'buildout',
      description: 'Active buildout or construction permit record corroborates physical space preparation.',
      evidence: records
        .filter((r) => r?.filingType === 'building_permit' || r?.filingStatus === 'in_buildout')
        .map((r) => `${r.sourceName} (${r.filingCode || r.filingType})`),
    };
  }

  return {
    code: 'administrative_filing',
    label: SIGNAL_CONFIDENCE_LEVELS.ADMINISTRATIVE_FILING,
    tone: 'early',
    description: 'Early public license/permit filing signal; confirm opening timeline directly with operator.',
    evidence: [
      `Public administrative record (${lead?.statusLabel || lead?.status || 'filing'}) — doors-open status unverified`,
    ],
  };
}

/**
 * Calculate lead freshness metrics ("Filed X days ago" / "Ingested Y hours ago").
 */
export function computeLeadFreshness(lead, referenceTimeMs = Date.now()) {
  let filedDaysAgo = null;
  let filedLabel = 'Filing date N/A';

  const filingTs =
    Number.isFinite(lead?.filingTimestamp) && lead.filingTimestamp > 0
      ? lead.filingTimestamp
      : lead?.filingDate
        ? Date.parse(`${lead.filingDate}T00:00:00Z`)
        : NaN;

  if (Number.isFinite(filingTs) && filingTs > 0) {
    filedDaysAgo = Math.max(0, Math.floor((referenceTimeMs - filingTs) / (24 * 60 * 60 * 1000)));
    if (filedDaysAgo === 0) filedLabel = 'Filed today';
    else if (filedDaysAgo === 1) filedLabel = 'Filed 1 day ago';
    else filedLabel = `Filed ${filedDaysAgo} days ago`;
  }

  let ingestedHoursAgo = null;
  let ingestedLabel = 'Ingestion time N/A';
  const collectedTs = lead?.collectedAt ? Date.parse(lead.collectedAt) : NaN;

  if (Number.isFinite(collectedTs)) {
    const diffHours = Math.max(0, Math.floor((referenceTimeMs - collectedTs) / (60 * 60 * 1000)));
    ingestedHoursAgo = diffHours;
    if (diffHours < 1) ingestedLabel = 'Ingested <1 hour ago';
    else if (diffHours === 1) ingestedLabel = 'Ingested 1 hour ago';
    else if (diffHours < 48) ingestedLabel = `Ingested ${diffHours} hours ago`;
    else ingestedLabel = `Ingested ${Math.floor(diffHours / 24)} days ago`;
  }

  const freshnessTier =
    filedDaysAgo === null
      ? 'Undated'
      : filedDaysAgo <= 14
        ? 'Fresh (<14d)'
        : filedDaysAgo <= 30
          ? 'Active (14–30d)'
          : 'Aging (>30d)';

  return {
    filedDaysAgo,
    filedLabel,
    ingestedHoursAgo,
    ingestedLabel,
    freshnessTier,
  };
}

/**
 * Extract observed contact metadata (if any) from original records and merge optional rep CRM enrichment.
 */
export function buildDecisionMakerBlock(lead, crmOverride = null) {
  const rawRecords = (lead?.sourceRecords || []).map((sr) => sr?.originalRecord || {});
  const observedPhone =
    rawRecords.map((r) => r?.phone || r?.contact_phone || r?.owner_phone).find(Boolean) || null;
  const observedEmail =
    rawRecords.map((r) => r?.email || r?.contact_email || r?.owner_email).find(Boolean) || null;

  const customName = crmOverride?.contactName?.trim() || '';
  const customRole = crmOverride?.contactRole?.trim() || '';
  const customPhone = crmOverride?.contactPhone?.trim() || '';
  const customEmail = crmOverride?.contactEmail?.trim() || '';

  let name = null;
  let nameStatus = ENRICHMENT_BADGES.PENDING;
  if (customName) {
    name = customName;
    nameStatus = ENRICHMENT_BADGES.VERIFIED;
  } else if (lead?.ownerName) {
    name = lead.ownerName;
    nameStatus = ENRICHMENT_BADGES.VERIFIED;
  } else if (lead?.legalName) {
    name = lead.legalName;
    nameStatus = ENRICHMENT_BADGES.ESTIMATED;
  }

  let role = 'Owner / General Manager';
  let roleStatus = ENRICHMENT_BADGES.PENDING;
  if (customRole) {
    role = customRole;
    roleStatus = ENRICHMENT_BADGES.VERIFIED;
  } else if (lead?.ownerName) {
    role = 'Listed Owner / Principal (Public Filing)';
    roleStatus = ENRICHMENT_BADGES.VERIFIED;
  } else if (lead?.legalName) {
    role = 'Registered Entity / LLC Applicant';
    roleStatus = ENRICHMENT_BADGES.ESTIMATED;
  }

  const phone = customPhone || observedPhone || null;
  const phoneStatus = phone ? ENRICHMENT_BADGES.VERIFIED : ENRICHMENT_BADGES.PENDING;

  const email = customEmail || observedEmail || null;
  const emailStatus = email ? ENRICHMENT_BADGES.VERIFIED : ENRICHMENT_BADGES.PENDING;

  const mapsUrl = buildMapsUrl(lead);
  const mapsStatus =
    lead?.geo && !lead.geo.isInferred ? ENRICHMENT_BADGES.VERIFIED : ENRICHMENT_BADGES.ESTIMATED;

  const linkedinUrl = buildLinkedInSearchUrl(lead);
  const linkedinStatus = ENRICHMENT_BADGES.ESTIMATED;

  const hasDirectChannel = Boolean(email || phone);
  const overallStatus =
    nameStatus === ENRICHMENT_BADGES.VERIFIED && hasDirectChannel
      ? ENRICHMENT_BADGES.VERIFIED
      : nameStatus === ENRICHMENT_BADGES.VERIFIED || nameStatus === ENRICHMENT_BADGES.ESTIMATED
        ? ENRICHMENT_BADGES.ESTIMATED
        : ENRICHMENT_BADGES.PENDING;

  return {
    name,
    nameStatus,
    role,
    roleStatus,
    phone,
    phoneStatus,
    email,
    emailStatus,
    linkedinUrl,
    linkedinStatus,
    mapsUrl,
    mapsStatus,
    overallStatus,
    entityName: lead?.legalName || lead?.businessName || 'Unknown Entity',
  };
}

/**
 * Derive operational hospitality metadata (venue type, liquor license status, estimated CapEx tier).
 */
export function buildOperationalData(lead, licenseInfo = {}) {
  const category = licenseInfo.category || lead?.licenseType || 'Alcohol License';
  const venueSegment = licenseInfo.venueSegment || lead?.venueTypeLabel || 'Hospitality Venue';
  const isAlcoholFiling = ['Full Liquor', 'Beer & Wine', 'Alcohol License'].includes(category);
  const isBarAssembly = category === 'Bar / Assembly';

  let liquorLicenseStatus = 'No';
  let liquorLicenseDetail = 'Food / municipal license only (no alcohol license observed)';

  if (isAlcoholFiling) {
    if (lead?.status === 'approved') {
      liquorLicenseStatus = 'Yes';
      liquorLicenseDetail = `${category} license active/issued`;
    } else {
      liquorLicenseStatus = 'Pending';
      liquorLicenseDetail = `${category} application in progress`;
    }
  } else if (isBarAssembly) {
    liquorLicenseStatus = 'Pending';
    liquorLicenseDetail = 'Special Assembly / Bar occupancy (verify state PLCB liquor transfer)';
  }

  let investmentTier = 'Tier 3 · Standard ($50k–$150k est.)';
  if (
    category === 'Full Liquor' ||
    category === 'Restaurant (30+ Seats)' ||
    lead?.status === 'in_buildout'
  ) {
    investmentTier = 'Tier 1 · High CapEx ($400k+ est.)';
  } else if (['Beer & Wine', 'Bar / Assembly', 'Sidewalk Cafe'].includes(category)) {
    investmentTier = 'Tier 2 · Mid CapEx ($150k–$400k est.)';
  }

  return {
    estimatedVenueType: venueSegment,
    venueTypeStatus: ENRICHMENT_BADGES.ESTIMATED,
    liquorLicenseStatus,
    liquorLicenseDetail,
    investmentTier,
    investmentTierStatus: ENRICHMENT_BADGES.ESTIMATED,
  };
}

/**
 * Recommend the commercial outreach window & ideal B2B vendor verticals based on stage + license scope.
 */
export function buildCommercialWindow(lead, licenseInfo = {}) {
  const category = licenseInfo.category || lead?.licenseType || '';
  const status = lead?.status || 'unknown';

  if (status === 'in_buildout' || category === 'Building Permit') {
    return {
      label: 'Ideal for: POS, Equipment, Architects',
      vendors: ['POS Systems', 'Kitchen Equipment', 'Architects / GC', 'Hood & HVAC'],
      stageCategory: 'Early Buildout CapEx',
      rationale: 'Physical construction/buildout window before equipment procurement locks in.',
    };
  }

  if (status === 'new') {
    if (['Full Liquor', 'Restaurant (30+ Seats)', 'Bar / Assembly'].includes(category)) {
      return {
        label: 'Ideal for: POS, Kitchen Equipment, Beverage Distributors',
        vendors: ['POS Systems', 'Kitchen Equipment', 'Spirits & Wine Distributors', 'Insurance'],
        stageCategory: 'Pre-Opening Vendor Selection',
        rationale: 'Pending high-value license filing — operator actively selecting core tech & beverage partners.',
      };
    }
    return {
      label: 'Ideal for: POS, Coffee/Beverage, Local Marketing',
      vendors: ['POS Systems', 'Coffee & Beer/Wine', 'Design & Signage', 'Local Marketing'],
      stageCategory: 'Pre-Opening Setup',
      rationale: 'Early application phase suited for agile hospitality suppliers and onboarding pitches.',
    };
  }

  return {
    label: 'Ideal for: Beverage, Linen, Pest Control',
    vendors: ['Beverage Distributors', 'Linen & Uniforms', 'Pest Control', 'Waste & Grease Trap'],
    stageCategory: 'Launch & Recurring Services',
    rationale: 'License issued — operator finalizing recurring operational contracts prior to opening.',
  };
}

/**
 * Compose the full Actionable Lead Enrichment payload attached to each resolved CommercialLead.
 */
export function buildLeadEnrichment(lead, licenseInfo = {}, referenceTimeMs = Date.now(), crmOverride = null) {
  return {
    signalConfidence: computeSignalConfidence(lead),
    freshness: computeLeadFreshness(lead, referenceTimeMs),
    decisionMaker: buildDecisionMakerBlock(lead, crmOverride),
    operationalData: buildOperationalData(lead, licenseInfo),
    commercialWindow: buildCommercialWindow(lead, licenseInfo),
  };
}
