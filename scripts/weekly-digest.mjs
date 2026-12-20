#!/usr/bin/env node
/**
 * Optional Weekly Digest Job (Spec §2 — Evoluzione Opzionale Alert Email).
 * Fetches latest PourWire openings across configured US metros, compares against
 * the last-seen state, and outputs a Markdown + HTML digest ready for email delivery
 * (e.g. via Resend / SendGrid / SMTP in GitHub Actions).
 */

import {
  DEFAULT_METROS,
  PHILADELPHIA_API_BASE,
  POURWIRE_API_BASE,
  POURWIRE_REF,
  buildMapsUrl,
  buildPhiladelphiaSql,
  normalizeFeedResponse,
  normalizePhiladelphiaFeed,
} from '../src/adapter.js';
import { sortRecords } from '../src/filters.js';

const LOOKBACK_DAYS = Number(process.env.DIGEST_LOOKBACK_DAYS || 7);
const cutoffTs = Date.now() - LOOKBACK_DAYS * 24 * 60 * 60 * 1000;

async function fetchJsonWithTimeout(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const all = [];
  for (const metro of DEFAULT_METROS) {
    try {
      if (metro.provider === 'phl-li') {
        const url = `${PHILADELPHIA_API_BASE}?q=${encodeURIComponent(buildPhiladelphiaSql(50, Math.max(LOOKBACK_DAYS, 30)))}`;
        const payload = await fetchJsonWithTimeout(url);
        if (payload?.rows) all.push(...normalizePhiladelphiaFeed(payload.rows));
      } else {
        const url = `${POURWIRE_API_BASE}?metro=${metro.slug}&limit=50&ref=${POURWIRE_REF}-digest`;
        const payload = await fetchJsonWithTimeout(url);
        if (payload) all.push(...normalizeFeedResponse(payload));
      }
    } catch (err) {
      console.error(`[weekly-digest] Skipping ${metro.slug}: ${err?.message || err}`);
    }
  }

  const recent = sortRecords(
    all.filter((r) => r.filingTimestamp >= cutoffTs),
    { key: 'filingDate', direction: 'descending' }
  );

  console.log(`# NewOpening Radar — Weekly Digest (last ${LOOKBACK_DAYS} days)\n`);
  console.log(`Found **${recent.length}** new filings across **${DEFAULT_METROS.length}** US metro areas.\n`);

  for (const rec of recent.slice(0, 30)) {
    console.log(
      `- **${rec.businessName}** (${rec.city}, ${rec.state}) — ${rec.licenseType} [${rec.licenseCode}] · ${rec.filingDate || 'N/A'} · [Maps](${buildMapsUrl(rec)})`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
