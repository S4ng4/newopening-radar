/**
 * Multi-source Public JSON API client:
 *  - PourWire Public JSON API (8 US metros)
 *  - City of Philadelphia L&I Business Licenses API via OpenDataPhilly (Philadelphia, PA)
 * Includes sessionStorage caching and graceful snapshot fallback.
 */

import {
  DEFAULT_METROS,
  PHILADELPHIA_API_BASE,
  POURWIRE_API_BASE,
  POURWIRE_REF,
  buildPhiladelphiaSql,
  normalizeFeedResponse,
  normalizePhiladelphiaFeed,
} from './adapter.js';
import {
  FALLBACK_CAPTURED_AT,
  FALLBACK_FEEDS,
  FALLBACK_PHILADELPHIA_ROWS,
} from './fallback-data.js';

const CACHE_KEY = 'newopening_radar_feed_cache_v2';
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
    // Ignore sessionStorage quota issues
  }
}

/**
 * Deduplicate normalized records by deterministic ID, keeping the richest entry.
 */
function deduplicateRecords(records) {
  const map = new Map();
  for (const rec of records) {
    if (!rec?.id) continue;
    const existing = map.get(rec.id);
    if (!existing || (rec.filings?.length || 0) > (existing.filings?.length || 0)) {
      map.set(rec.id, rec);
    }
  }
  return [...map.values()];
}

/**
 * Fetch a single PourWire metro endpoint with timeout.
 */
async function fetchPourWireMetro(slug, limit = 60, timeoutMs = 8000) {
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
    return normalizeFeedResponse(payload);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch recent Philadelphia, PA restaurant/bar/hospitality licenses from OpenDataPhilly L&I API.
 */
async function fetchPhiladelphiaMetro(limit = 60, timeoutMs = 8000) {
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
    return normalizePhiladelphiaFeed(payload?.rows || []);
  } finally {
    clearTimeout(timer);
  }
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
        fetchedAt: cached.fetchedAt,
        mode: cached.mode || 'live',
        metrosLoaded: cached.metrosLoaded || metros.length,
        errors: [],
      };
    }
  }

  const results = await Promise.allSettled(
    metros.map((m) =>
      m.provider === 'phl-li'
        ? fetchPhiladelphiaMetro(limitPerMetro)
        : fetchPourWireMetro(m.slug, limitPerMetro)
    )
  );

  const liveRecords = [];
  const errors = [];
  let succeededMetros = 0;

  results.forEach((res, idx) => {
    if (res.status === 'fulfilled' && Array.isArray(res.value) && res.value.length > 0) {
      succeededMetros += 1;
      liveRecords.push(...res.value);
    } else {
      errors.push({ metro: metros[idx].slug, reason: res.reason?.message || 'Empty or fetch error' });
    }
  });

  if (liveRecords.length > 0) {
    const deduped = deduplicateRecords(liveRecords);
    const fetchedAt = new Date().toISOString();
    const payload = {
      records: deduped,
      fetchedAt,
      mode: 'live',
      metrosLoaded: succeededMetros,
    };
    writeSessionCache(payload);
    return { ...payload, errors };
  }

  // Fallback to real bundled PourWire + Philadelphia L&I snapshots
  const fallbackRecords = deduplicateRecords([
    ...FALLBACK_FEEDS.flatMap((feed) => normalizeFeedResponse(feed)),
    ...normalizePhiladelphiaFeed(FALLBACK_PHILADELPHIA_ROWS || []),
  ]);
  return {
    records: fallbackRecords,
    fetchedAt: FALLBACK_CAPTURED_AT,
    mode: 'snapshot',
    metrosLoaded: FALLBACK_FEEDS.length + (FALLBACK_PHILADELPHIA_ROWS?.length ? 1 : 0),
    errors,
  };
}
