/**
 * Opening Intelligence & Deterministic Lead Scoring Engine.
 *
 * Core Principles enforced here:
 *  1. Never represent an administrative license filing as a confirmed opening.
 *  2. Every inferred field is explicitly wrapped with `isInferred: true` and `evidence: string[]`.
 *  3. Lead scoring (0–100) and commercial insights are 100% deterministic and evidence-backed.
 */

import { decodeLicenseType } from './adapter.js';
import { resolveLeadGeo } from './geo.js';
import { SOURCE_IDS } from './records.js';

const ADMIN_STATUS_LABELS = {
  new: 'Pending Filing',
  in_buildout: 'Permit / Buildout',
  approved: 'License Issued',
  unknown: 'Unverified Filing',
};

const VENUE_SEGMENT_LABELS = {
  restaurant: 'Restaurant',
  bar: 'Bar / Cocktail',
  'coffee shop': 'Coffee Shop',
  cafe: 'Coffee Shop',
};

function inferPhiladelphiaCategory(sourceRecords) {
  const codes = sourceRecords.map((r) => String(r.filingCode || '').toLowerCase());
  const num = sourceRecords.find((r) => r.licenseNumber)?.licenseNumber || null;

  if (codes.some((c) => c.includes('30+'))) {
    return {
      category: 'Restaurant (30+ Seats)',
      code: num ? `L&I 30+ #${num}` : 'L&I 30+ Seats',
      detail: 'City of Philadelphia L&I · Food Preparing & Serving (30+ Seats)',
      venueSegment: 'Restaurant',
      evidence: ['Philadelphia L&I license type "Food Preparing and Serving (30+ SEATS)"'],
    };
  }
  if (codes.some((c) => c.includes('special assembly'))) {
    return {
      category: 'Bar / Assembly',
      code: num ? `L&I Assembly #${num}` : 'L&I Assembly',
      detail: 'City of Philadelphia L&I · Special Assembly Occupancy',
      venueSegment: 'Bar / Cocktail',
      evidence: ['Philadelphia L&I license type "Special Assembly Occupancy"'],
    };
  }
  if (codes.some((c) => c.includes('sidewalk'))) {
    return {
      category: 'Sidewalk Cafe',
      code: num ? `L&I Sidewalk #${num}` : 'L&I Sidewalk',
      detail: 'City of Philadelphia L&I · Sidewalk Cafe License',
      venueSegment: 'Restaurant',
      evidence: ['Philadelphia L&I license type "Sidewalk Cafe"'],
    };
  }
  return {
    category: 'Food & Beverage',
    code: num ? `L&I Food #${num}` : 'L&I Food',
    detail: `City of Philadelphia L&I · ${sourceRecords[0]?.filingCode || 'Food Preparing & Serving'}`,
    venueSegment: 'Restaurant',
    evidence: [`Philadelphia L&I filing "${sourceRecords[0]?.filingCode || 'Food Preparing and Serving'}"`],
  };
}

function inferLicenseAndSegment(lead) {
  const isPhlOnly = lead.sourceIds?.length === 1 && lead.sourceIds[0] === SOURCE_IDS.PHL_LI;
  if (isPhlOnly) {
    return inferPhiladelphiaCategory(lead.sourceRecords || []);
  }

  const decoded = decodeLicenseType(lead.filings || []);
  const hint = lead.sourceRecords?.find((r) => r.venueTypeHint)?.venueTypeHint || 'restaurant';
  const segment = VENUE_SEGMENT_LABELS[hint] || 'Hospitality Venue';
  const evidence = [];

  for (const rec of lead.sourceRecords || []) {
    if (rec.filingCode) {
      evidence.push(`Decoded from ${rec.agencyName} code "${rec.filingCode}"`);
    } else if (rec.filingType) {
      evidence.push(`Derived from ${rec.agencyName} record type "${rec.filingType}"`);
    }
  }
  if (evidence.length === 0) {
    evidence.push('Default fallback (no agency license class specified in filing)');
  }

  return {
    category: decoded.category,
    code: decoded.code,
    detail: decoded.detail,
    venueSegment: segment,
    evidence: [...new Set(evidence)],
  };
}

/**
 * Infer signal stage & opening window WITHOUT claiming a confirmed opening.
 */
function inferOpeningIntelligence(lead) {
  const hintWindow = lead.sourceRecords?.find((r) => r.estimatedOpeningHint)?.estimatedOpeningHint || null;
  const hasBuildout = (lead.sourceRecords || []).some((r) => r.filingType === 'building_permit' || r.filingStatus === 'in_buildout');
  const hasIssued = lead.status === 'approved';
  const hasPending = lead.status === 'new';

  let signalStage = 'Unverified Filing Signal';
  let stageEvidence = [];

  if (hasIssued) {
    signalStage = 'Issued License Signal';
    stageEvidence.push('Administrative status indicates an active/issued license (does not confirm doors are open)');
  } else if (hasBuildout) {
    signalStage = 'Buildout / Permit Signal';
    stageEvidence.push('Building permit or buildout record detected prior to opening');
  } else if (hasPending) {
    signalStage = 'Early Filing Signal';
    stageEvidence.push('Pending liquor/hospitality license application filed; pre-opening window likely');
  } else {
    stageEvidence.push('Administrative filing recorded without explicit issuance status');
  }

  const openingWindowValue = hintWindow
    ? `Est. ${hintWindow}`
    : hasIssued
      ? 'Likely imminent / recently active (unverified)'
      : hasBuildout
        ? 'Likely 2–5 months pre-opening (unverified)'
        : hasPending
          ? 'Likely 1–4 months pre-opening (unverified)'
          : 'Timeline unknown';

  const windowEvidence = hintWindow
    ? [`Source heuristic estimate from PourWire ("${hintWindow}") — unverified on site`]
    : [`Inferred from administrative status "${ADMIN_STATUS_LABELS[lead.status] || lead.status}"`];

  return {
    signalStage: {
      value: signalStage,
      isInferred: true,
      evidence: stageEvidence,
    },
    openingWindow: {
      value: openingWindowValue,
      isInferred: true,
      evidence: windowEvidence,
    },
  };
}

/**
 * Compute deterministic 0–100 commercial lead score with transparent evidence breakdown.
 */
export function computeLeadScore(lead, licenseCategory, referenceTimeMs = Date.now()) {
  const breakdown = [];
  let score = 0;

  // 1. Filing recency (up to 28 pts)
  if (lead.filingTimestamp > 0) {
    const ageDays = Math.max(0, Math.floor((referenceTimeMs - lead.filingTimestamp) / (24 * 60 * 60 * 1000)));
    if (ageDays <= 7) {
      score += 28;
      breakdown.push({ factor: 'Filing Recency', points: 28, reason: `Filed within last 7 days (${lead.filingDate})` });
    } else if (ageDays <= 14) {
      score += 22;
      breakdown.push({ factor: 'Filing Recency', points: 22, reason: `Filed within last 14 days (${lead.filingDate})` });
    } else if (ageDays <= 30) {
      score += 15;
      breakdown.push({ factor: 'Filing Recency', points: 15, reason: `Filed within last 30 days (${lead.filingDate})` });
    } else if (ageDays <= 60) {
      score += 9;
      breakdown.push({ factor: 'Filing Recency', points: 9, reason: `Filed within last 60 days (${lead.filingDate})` });
    } else {
      score += 4;
      breakdown.push({ factor: 'Filing Recency', points: 4, reason: `Older filing (${lead.filingDate})` });
    }
  } else {
    breakdown.push({ factor: 'Filing Recency', points: 0, reason: 'Filing date missing' });
  }

  // 2. Commercial value of license class (up to 26 pts)
  if (['Full Liquor', 'Restaurant (30+ Seats)', 'Bar / Assembly'].includes(licenseCategory)) {
    score += 26;
    breakdown.push({ factor: 'License Scope', points: 26, reason: `High-spend category (${licenseCategory})` });
  } else if (['Beer & Wine', 'Sidewalk Cafe'].includes(licenseCategory)) {
    score += 19;
    breakdown.push({ factor: 'License Scope', points: 19, reason: `Mid-high beverage/hospitality category (${licenseCategory})` });
  } else if (licenseCategory === 'Food & Beverage') {
    score += 15;
    breakdown.push({ factor: 'License Scope', points: 15, reason: `Food & beverage hospitality category (${licenseCategory})` });
  } else if (licenseCategory === 'Building Permit') {
    score += 13;
    breakdown.push({ factor: 'License Scope', points: 13, reason: 'Early buildout/construction signal' });
  } else {
    score += 10;
    breakdown.push({ factor: 'License Scope', points: 10, reason: `General alcohol/hospitality filing (${licenseCategory})` });
  }

  // 3. Pre-opening timing leverage (up to 16 pts)
  if (lead.status === 'new') {
    score += 16;
    breakdown.push({ factor: 'Pre-Opening Window', points: 16, reason: 'Pending application — early vendor selection window' });
  } else if (lead.status === 'in_buildout') {
    score += 14;
    breakdown.push({ factor: 'Pre-Opening Window', points: 14, reason: 'Buildout stage — equipment, POS & setup window' });
  } else if (lead.status === 'approved') {
    score += 10;
    breakdown.push({ factor: 'Pre-Opening Window', points: 10, reason: 'License issued — near-term opening / launch supply window' });
  } else {
    score += 4;
    breakdown.push({ factor: 'Pre-Opening Window', points: 4, reason: 'Unverified administrative stage' });
  }

  // 4. Multi-filing corroboration (up to 12 pts)
  if ((lead.sourceCount || 1) >= 2) {
    score += 12;
    breakdown.push({ factor: 'Multi-Record Corroboration', points: 12, reason: `${lead.sourceCount} linked administrative filings` });
  } else {
    score += 4;
    breakdown.push({ factor: 'Single-Record Signal', points: 4, reason: '1 administrative record linked' });
  }

  // 5. Contactability & Data Quality (up to 18 pts)
  let contactPts = 0;
  const contactReasons = [];
  if (lead.ownerName) {
    contactPts += 8;
    contactReasons.push('named owner/contact');
  }
  if (lead.address && lead.address !== 'Address pending' && /\d/.test(lead.address)) {
    contactPts += 5;
    contactReasons.push('exact street number');
  } else if (lead.address && lead.address !== 'Address pending') {
    contactPts += 2;
    contactReasons.push('block-level street');
  }
  if (lead.tradeName) {
    contactPts += 3;
    contactReasons.push('DBA trade name');
  }
  if (lead.zip) {
    contactPts += 2;
    contactReasons.push('ZIP code');
  }
  score += contactPts;
  breakdown.push({
    factor: 'Data Completeness',
    points: contactPts,
    reason: contactReasons.length > 0 ? `Includes ${contactReasons.join(', ')}` : 'Limited contact metadata',
  });

  score = Math.max(0, Math.min(100, score));
  const tier = score >= 75 ? 'Hot' : score >= 55 ? 'Warm' : 'Monitor';

  return {
    score,
    tier,
    isInferred: true,
    breakdown,
    evidence: breakdown.map((b) => `${b.factor} (+${b.points}): ${b.reason}`),
  };
}

/**
 * Derive strictly evidence-backed commercial insights (never fabricated AI claims).
 */
function buildEvidenceInsights(lead, licenseInfo, openingIntel, leadScore) {
  const insights = [];

  if (lead.ownerName) {
    insights.push({
      text: `Direct decision-maker contact listed in public filing: ${lead.ownerName}.`,
      isInferred: false,
      evidence: [`Source field ownercontact1name on ${lead.source}`],
    });
  }

  if (licenseInfo.category === 'Full Liquor' || licenseInfo.category === 'Bar / Assembly') {
    insights.push({
      text: `High beverage & POS fit: ${licenseInfo.category} filings typically require bar inventory, glassware, POS, and liquor liability coverage.`,
      isInferred: true,
      evidence: licenseInfo.evidence,
    });
  } else if (licenseInfo.category === 'Restaurant (30+ Seats)') {
    insights.push({
      text: `Full-service dining signal (30+ seats): strong fit for wholesale coffee, linen, commercial kitchen equipment, and broadline foodservice.`,
      isInferred: true,
      evidence: licenseInfo.evidence,
    });
  } else if (licenseInfo.category === 'Beer & Wine' || licenseInfo.category === 'Sidewalk Cafe') {
    insights.push({
      text: `Beverage & patio hospitality fit: suitable for craft beer/wine distributors, specialty coffee, and outdoor seating vendors.`,
      isInferred: true,
      evidence: licenseInfo.evidence,
    });
  }

  if (lead.sourceCount >= 2) {
    insights.push({
      text: `Corroborated by ${lead.sourceCount} linked administrative filings — higher signal reliability than a single filing.`,
      isInferred: true,
      evidence: lead.sourceRecords.map((r) => `${r.sourceName} (${r.filingCode || r.filingType}, ${r.filingDate || 'undated'})`),
    });
  }

  if (lead.dataQuality?.flags?.includes('block_level_address')) {
    insights.push({
      text: `Public feed provides block-level street only; verify exact storefront number before on-site drop-ins.`,
      isInferred: true,
      evidence: ['Data quality indicator: block_level_address'],
    });
  }

  if (insights.length === 0) {
    insights.push({
      text: `${openingIntel.signalStage.value} with score ${leadScore.score}/100. Verify opening status directly before quoting.`,
      isInferred: true,
      evidence: openingIntel.signalStage.evidence,
    });
  }

  return insights;
}

/**
 * Enrich a resolved CommercialLead with explicit, evidence-backed Opening Intelligence
 * and Lead Scoring while preserving all existing table/CSV fields.
 */
export function enrichLeadIntelligence(lead, referenceTimeMs = Date.now()) {
  const licenseInfo = inferLicenseAndSegment(lead);
  const openingIntel = inferOpeningIntelligence(lead);
  const leadScore = computeLeadScore(lead, licenseInfo.category, referenceTimeMs);
  const commercialInsights = buildEvidenceInsights(lead, licenseInfo, openingIntel, leadScore);
  const geo = resolveLeadGeo(lead);

  const sourceConfidence = lead.sourceRecords?.find((r) => r.sourceConfidenceHint != null)?.sourceConfidenceHint
    ?? (lead.status === 'approved' ? 0.85 : lead.status === 'new' ? 0.6 : 0.45);

  return {
    ...lead,
    // Convenience top-level accessors for sorting/filtering/CSV (explicitly mirrored in `inferences`)
    venueTypeLabel: licenseInfo.venueSegment,
    licenseType: licenseInfo.category,
    licenseCode: licenseInfo.code,
    licenseDetail: licenseInfo.detail,
    statusLabel: ADMIN_STATUS_LABELS[lead.status] || ADMIN_STATUS_LABELS.unknown,
    estimatedOpening: openingIntel.openingWindow.value,
    confidence: sourceConfidence,
    leadScore: leadScore.score,
    scoreTier: leadScore.tier,
    signalStage: openingIntel.signalStage.value,
    geo,

    // Strict Governance Block: EVERY inferred attribute clearly flagged with evidence
    inferences: {
      licenseCategory: {
        value: licenseInfo.category,
        isInferred: true,
        evidence: licenseInfo.evidence,
      },
      venueSegment: {
        value: licenseInfo.venueSegment,
        isInferred: true,
        evidence: licenseInfo.evidence,
      },
      signalStage: openingIntel.signalStage,
      openingWindow: openingIntel.openingWindow,
      ...(geo
        ? {
            location: {
              value: geo.precisionLabel,
              lat: geo.lat,
              lng: geo.lng,
              precision: geo.precision,
              isInferred: Boolean(geo.isInferred),
              evidence: geo.evidence,
            },
          }
        : {}),
      leadScore,
      commercialInsights,
    },
  };
}

/**
 * Enrich an entire array of resolved CommercialLeads.
 */
export function enrichAllLeads(leads, referenceTimeMs = Date.now()) {
  if (!Array.isArray(leads)) return [];
  return leads.map((lead) => enrichLeadIntelligence(lead, referenceTimeMs));
}
