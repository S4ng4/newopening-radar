/**
 * Multi-source Public JSON API Ingestion Pipeline:
 *   1. Fetch raw payloads (PourWire 8 metros + City of Philadelphia L&I)
 *   2. Build traceable SourceRecords with collection/verification timestamps & quality flags
 *   3. Resolve & deduplicate into CommercialLeads (`src/entities.js`)
 *   4. Compute deterministic, evidence-backed Opening Intelligence & Lead Scores (`src/intelligence.js`)
 */

import {
  DEFAULT_METROS,
  PHILADELPHIA_API_BASE,
  POURWIRE_API_BASE,
  POURWIRE_REF,
  buildPhiladelphiaSql,
} from './adapter.js';
import { resolveEntities } from './entities.js';
import {
  FALLBACK_CAPTURED_AT,
  FALLBACK_FEEDS,
  FALLBACK_PHILADELPHIA_ROWS,
} from './fallback-data.js';
import { enrichAllLeads } from './intelligence.js';
import {
  buildPhiladelphiaFeedRecords,
  buildPourWireFeedRecords,
} from './records.js';

const CACHE_KEY = 'newopening_radar_feed_cache_v4';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

function readSessionCache() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.records) || !parsed.fetchedAt) return null;
    if (Date.now() - Date.parse(parsed.fetchedAt) > CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSessionCache(payload) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore sessionStorage quota limits (cache is optional optimization)
  }
}

async function fetchPourWireMetro(slug, limit = 60, timeoutMs = 8000, timestamps = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${POURWIRE_API_BASE}?metro=${encodeURIComponent(slug)}&limit=${limit}&ref=${encodeURIComponent(POURWIRE_REF)}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} on metro ${slug}`);
    }
    const payload = await response.json();
    return buildPourWireFeedRecords(payload, timestamps);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPhiladelphiaMetro(limit = 60, timeoutMs = 8000, timestamps = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const sql = buildPhiladelphiaSql(limit, 90);
    const url = `${PHILADELPHIA_API_BASE}?q=${encodeURIComponent(sql)}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} on Philadelphia L&I API`);
    }
    const payload = await response.json();
    return buildPhiladelphiaFeedRecords(payload?.rows || [], timestamps);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run the full Data Governance pipeline:
 *   SourceRecord[] -> Entity Resolution -> Opening Intelligence & Lead Scoring.
 */
export function runIntelligencePipeline(sourceRecords, referenceTimeMs = Date.now()) {
  const { leads, stats } = resolveEntities(sourceRecords);
  const enriched = enrichAllLeads(leads, referenceTimeMs);
  return { leads: enriched, stats };
}

/**
 * Load openings across all configured US metros (PourWire + City of Philadelphia L&I).
 * Falls back cleanly to the captured real snapshot if offline or blocked.
 */
export async function fetchAllOpenings({ forceRefresh = false, metros = DEFAULT_METROS, limitPerMetro = 60 } = {}) {
  if (!forceRefresh) {
    const cached = readSessionCache();
    if (cached) {
      return {
        records: cached.records,
        leads: cached.records,
        stats: cached.stats || {
          totalSourceRecords: cached.records.length,
          resolvedLeads: cached.records.length,
          mergedDuplicates: 0,
        },
        fetchedAt: cached.fetchedAt,
        mode: cached.mode || 'live',
        metrosLoaded: cached.metrosLoaded || metros.length,
        errors: [],
      };
    }
  }

  const nowIso = new Date().toISOString();
  const timestamps = { collectedAt: nowIso, lastVerifiedAt: nowIso };

  const results = await Promise.allSettled(
    metros.map((m) =>
      m.provider === 'phl-li'
        ? fetchPhiladelphiaMetro(limitPerMetro, 8000, timestamps)
        : fetchPourWireMetro(m.slug, limitPerMetro, 8000, timestamps)
    )
  );

  const liveSourceRecords = [];
  const errors = [];
  let succeededMetros = 0;

  results.forEach((res, idx) => {
    if (res.status === 'fulfilled' && Array.isArray(res.value) && res.value.length > 0) {
      succeededMetros += 1;
      liveSourceRecords.push(...res.value);
    } else {
      errors.push({ metro: metros[idx].slug, reason: res.reason?.message || 'Empty or fetch error' });
    }
  });

  if (liveSourceRecords.length > 0) {
    const { leads, stats } = runIntelligencePipeline(liveSourceRecords);
    const payload = {
      records: leads,
      stats,
      fetchedAt: nowIso,
      mode: 'live',
      metrosLoaded: succeededMetros,
    };
    writeSessionCache(payload);
    return { ...payload, leads, errors };
  }

  // Fallback to real bundled PourWire + Philadelphia L&I snapshots
  const fallbackTimestamps = {
    collectedAt: FALLBACK_CAPTURED_AT,
    lastVerifiedAt: FALLBACK_CAPTURED_AT,
  };
  const fallbackSourceRecords = [
    ...FALLBACK_FEEDS.flatMap((feed) => buildPourWireFeedRecords(feed, fallbackTimestamps)),
    ...buildPhiladelphiaFeedRecords(FALLBACK_PHILADELPHIA_ROWS || [], fallbackTimestamps),
  ];
  const { leads, stats } = runIntelligencePipeline(fallbackSourceRecords);

  return {
    records: leads,
    leads,
    stats,
    fetchedAt: FALLBACK_CAPTURED_AT,
    mode: 'snapshot',
    metrosLoaded: FALLBACK_FEEDS.length + (FALLBACK_PHILADELPHIA_ROWS?.length ? 1 : 0),
    errors,
  };
}
