/**
 * Opening Intelligence & Deterministic Lead Scoring Engine.
 *
 * Core Principles enforced here:
 *  1. Never represent an administrative license filing as a confirmed opening.
 *  2. Every inferred field is explicitly wrapped with `isInferred: true` and `evidence: string[]`.
 *  3. Lead scoring (0–100) and commercial insights are 100% deterministic and evidence-backed.
 */

import { decodeLicenseType } from './adapter.js';
import { buildLeadEnrichment } from './enrichment.js';
import { resolveLeadGeo } from './geo.js';
import { SOURCE_IDS } from './records.js';

export const SCORE_TIER_META = {
  'High-Priority': { min: 80, max: 100, summary: 'Ready for immediate sales outreach' },
  Potential: { min: 60, max: 79, summary: 'Monitor and enrich decision-maker data' },
  Qualify: { min: 40, max: 59, summary: 'Incomplete signal — verify details before outreach' },
  'Low Priority': { min: 0, max: 39, summary: 'Aging or sparse administrative filing' },
};

/**
 * Map a 0–100 commercial lead score to the standardized B2B sales tier.
 */
export function classifyScoreTier(score) {
  const n = Number(score) || 0;
  if (n >= 80) return 'High-Priority';
  if (n >= 60) return 'Potential';
  if (n >= 40) return 'Qualify';
  return 'Low Priority';
}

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
 * Compute deterministic 0–100 commercial lead score with transparent Sales-Director breakdown:
 *  - 80–100: High-Priority (ready for immediate outreach)
 *  - 60–79:  Potential (monitor / enrich)
 *  - 40–59:  Qualify (incomplete signal)
 *  - < 40:   Low Priority
 */
export function computeLeadScore(lead, licenseCategory, referenceTimeMs = Date.now()) {
  const breakdown = [];
  let score = 0;

  // 1. License & Commercial Value (up to 25 pts)
  if (['Full Liquor', 'Restaurant (30+ Seats)', 'Bar / Assembly'].includes(licenseCategory)) {
    score += 25;
    breakdown.push({ factor: 'License Scope', points: 25, reason: `High-spend license (${licenseCategory})` });
  } else if (['Beer & Wine', 'Sidewalk Cafe'].includes(licenseCategory)) {
    score += 18;
    breakdown.push({ factor: 'License Scope', points: 18, reason: `Mid-high beverage/patio license (${licenseCategory})` });
  } else if (licenseCategory === 'Food & Beverage') {
    score += 14;
    breakdown.push({ factor: 'License Scope', points: 14, reason: `Food & beverage license (${licenseCategory})` });
  } else if (licenseCategory === 'Building Permit') {
    score += 12;
    breakdown.push({ factor: 'License Scope', points: 12, reason: 'Buildout / construction permit signal' });
  } else {
    score += 10;
    breakdown.push({ factor: 'License Scope', points: 10, reason: `General hospitality filing (${licenseCategory})` });
  }

  // 2. Filing Freshness (up to 25 pts)
  if (lead.filingTimestamp > 0) {
    const ageDays = Math.max(0, Math.floor((referenceTimeMs - lead.filingTimestamp) / (24 * 60 * 60 * 1000)));
    if (ageDays <= 7) {
      score += 25;
      breakdown.push({ factor: 'Filing Freshness', points: 25, reason: `Recent filing <7d (${lead.filingDate})` });
    } else if (ageDays <= 14) {
      score += 20;
      breakdown.push({ factor: 'Filing Freshness', points: 20, reason: `Recent filing <14d (${lead.filingDate})` });
    } else if (ageDays <= 30) {
      score += 14;
      breakdown.push({ factor: 'Filing Freshness', points: 14, reason: `Filed within 30d (${lead.filingDate})` });
    } else if (ageDays <= 60) {
      score += 8;
      breakdown.push({ factor: 'Filing Freshness', points: 8, reason: `Filed within 60d (${lead.filingDate})` });
    } else {
      score += 4;
      breakdown.push({ factor: 'Filing Freshness', points: 4, reason: `Older filing >60d (${lead.filingDate})` });
    }
  } else {
    breakdown.push({ factor: 'Filing Freshness', points: 0, reason: 'Filing date missing' });
  }

  // 3. Decision Maker & Contactability (up to 20 pts)
  let contactPts = 0;
  const contactReasons = [];
  if (lead.ownerName) {
    contactPts += 11;
    contactReasons.push('decision maker listed');
  } else if (lead.legalName) {
    contactPts += 3;
    contactReasons.push('registered LLC/entity');
  }
  if (lead.address && lead.address !== 'Address pending' && /\d/.test(lead.address)) {
    contactPts += 4;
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
  contactPts = Math.min(20, contactPts);
  score += contactPts;
  breakdown.push({
    factor: 'Decision Maker & Data',
    points: contactPts,
    reason: contactReasons.length > 0 ? `Includes ${contactReasons.join(', ')}` : 'Pending contact enrichment',
  });

  // 4. Commercial Timing Window (up to 15 pts)
  if (lead.status === 'new') {
    score += 15;
    breakdown.push({ factor: 'Commercial Window', points: 15, reason: 'Pending application — early vendor selection' });
  } else if (lead.status === 'in_buildout') {
    score += 14;
    breakdown.push({ factor: 'Commercial Window', points: 14, reason: 'Buildout stage — POS & equipment window' });
  } else if (lead.status === 'approved') {
    score += 11;
    breakdown.push({ factor: 'Commercial Window', points: 11, reason: 'License issued — near-term launch contracts' });
  } else {
    score += 4;
    breakdown.push({ factor: 'Commercial Window', points: 4, reason: 'Unverified administrative stage' });
  }

  // 5. Multi-Record Corroboration (up to 15 pts)
  const hasFilingCode = (lead.sourceRecords || []).some((r) => Boolean(r.filingCode || r.licenseNumber));
  if ((lead.sourceCount || 1) >= 2) {
    score += 15;
    breakdown.push({ factor: 'Signal Corroboration', points: 15, reason: `${lead.sourceCount} linked administrative filings` });
  } else if (hasFilingCode) {
    score += 8;
    breakdown.push({ factor: 'Signal Corroboration', points: 8, reason: '1 verified agency filing with license code' });
  } else {
    score += 4;
    breakdown.push({ factor: 'Signal Corroboration', points: 4, reason: '1 minimal administrative record' });
  }

  score = Math.max(0, Math.min(100, score));
  const tier = classifyScoreTier(score);

  return {
    score,
    tier,
    isInferred: true,
    breakdown,
    evidence: breakdown.map((b) => `+${b.points} ${b.factor}: ${b.reason}`),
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

  const enrichedBase = {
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
  };

  const enrichment = buildLeadEnrichment(enrichedBase, licenseInfo, referenceTimeMs);

  return {
    ...enrichedBase,
    enrichment,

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
