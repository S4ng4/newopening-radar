#!/usr/bin/env node
/**
 * Weekly Landing Page Demo Generator (7-day refresh cadence).
 *
 * Fetches the latest public filings across all 9 supported US metros
 * (PourWire 8 metros + City of Philadelphia L&I), runs the full Data Governance
 * pipeline (SourceRecord -> Entity Resolution -> Deterministic Lead Scoring -> Geo),
 * and writes exactly 3 latest openings per city into `assets/landing/weekly-demo.json`.
 *
 * Falls back cleanly to the real bundled snapshot if any metro feed is unreachable.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_METROS,
  PHILADELPHIA_API_BASE,
  POURWIRE_API_BASE,
  POURWIRE_REF,
  buildMapsUrl,
  buildPhiladelphiaSql,
} from '../src/adapter.js';
import { runIntelligencePipeline } from '../src/api.js';
import {
  FALLBACK_CAPTURED_AT,
  FALLBACK_FEEDS,
  FALLBACK_PHILADELPHIA_ROWS,
} from '../src/fallback-data.js';
import { sortRecords } from '../src/filters.js';
import {
  buildPhiladelphiaFeedRecords,
  buildPourWireFeedRecords,
} from '../src/records.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = resolve(__dirname, '../assets/landing/weekly-demo.json');
const PER_CITY_LIMIT = 3;
const REFRESH_DAYS = 7;

async function fetchMetroRecords(metro, timestamps) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    if (metro.provider === 'phl-li') {
      const url = `${PHILADELPHIA_API_BASE}?q=${encodeURIComponent(buildPhiladelphiaSql(30, 90))}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      return buildPhiladelphiaFeedRecords(payload?.rows || [], timestamps);
    }
    const url = `${POURWIRE_API_BASE}?metro=${encodeURIComponent(metro.slug)}&limit=30&ref=${encodeURIComponent(POURWIRE_REF)}-landing`;
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    return buildPourWireFeedRecords(payload, timestamps);
  } finally {
    clearTimeout(timer);
  }
}

function toDemoCard(lead) {
  return {
    id: lead.id,
    businessName: lead.businessName,
    address: lead.address,
    city: lead.city,
    state: lead.state,
    zip: lead.zip,
    metro: lead.metro,
    metroName: lead.metroName,
    venueTypeLabel: lead.venueTypeLabel,
    licenseType: lead.licenseType,
    licenseCode: lead.licenseCode,
    status: lead.status,
    statusLabel: lead.statusLabel,
    signalStage: lead.signalStage,
    filingDate: lead.filingDate,
    estimatedOpening: lead.estimatedOpening,
    leadScore: lead.leadScore,
    scoreTier: lead.scoreTier,
    sourceCount: lead.sourceCount,
    sourceName: lead.source,
    geoPrecision: lead.geo?.precisionLabel || 'Metro Area Centroid (Inferred)',
    geoIsInferred: lead.geo ? Boolean(lead.geo.isInferred) : true,
    mapsUrl: buildMapsUrl(lead),
  };
}

async function main() {
  const now = new Date();
  const updatedAt = now.toISOString();
  const nextUpdateAt = new Date(now.getTime() + REFRESH_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const timestamps = { collectedAt: updatedAt, lastVerifiedAt: updatedAt };

  const fallbackByMetro = new Map();
  const fallbackTs = { collectedAt: FALLBACK_CAPTURED_AT, lastVerifiedAt: FALLBACK_CAPTURED_AT };
  for (const feed of FALLBACK_FEEDS) {
    fallbackByMetro.set(feed.metro, buildPourWireFeedRecords(feed, fallbackTs));
  }
  fallbackByMetro.set('philadelphia', buildPhiladelphiaFeedRecords(FALLBACK_PHILADELPHIA_ROWS || [], fallbackTs));

  const cities = [];
  let liveMetros = 0;

  for (const metro of DEFAULT_METROS) {
    let sourceRecords = [];
    let isLive = false;
    try {
      const fetched = await fetchMetroRecords(metro, timestamps);
      if (fetched.length > 0) {
        sourceRecords = fetched;
        isLive = true;
        liveMetros += 1;
      }
    } catch {
      // Fall back to real bundled snapshot for this metro
    }

    if (sourceRecords.length === 0) {
      sourceRecords = fallbackByMetro.get(metro.slug) || [];
    }

    const { leads } = runIntelligencePipeline(sourceRecords, now.getTime());
    const ordered = sortRecords(leads, { key: 'filingDate', direction: 'descending' });
    const top3 = ordered.slice(0, PER_CITY_LIMIT).map(toDemoCard);

    cities.push({
      slug: metro.slug,
      name: metro.name,
      state: metro.state,
      provider: metro.provider === 'phl-li' ? 'City of Philadelphia L&I' : 'PourWire Public API',
      isLive,
      openings: top3,
    });
  }

  const output = {
    schema: 'newopening-radar-weekly-demo-v1',
    refreshCadenceDays: REFRESH_DAYS,
    perCityLimit: PER_CITY_LIMIT,
    updatedAt,
    nextUpdateAt,
    liveMetrosCount: liveMetros,
    totalCities: cities.length,
    cities,
  };

  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(
    `Generated ${OUTPUT_PATH} (${cities.length} cities × ${PER_CITY_LIMIT} openings, ${liveMetros}/${cities.length} live feeds)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
