# NewOpening Radar

Hospitality pre-opening intelligence & B2B commercial lead generation platform. NewOpening Radar ingests public liquor and business license filings across major US metro areas, resolves administrative filings into deduplicated commercial leads, scores opportunities transparently with source evidence, and provides a persistent multi-tenant CRM pipeline.

> **Data Governance Principle:** Administrative license and permit filings are **never** presented as confirmed openings. Every inferred attribute (score, license class, segment, opening window) is explicitly tagged `Inferred` and linked to its original traceable source record.

## Architecture (Milestone 1)

See [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) for the full technical design, data governance model, and multi-milestone SaaS roadmap.

- [`index.html`](./index.html) & [`styles.css`](./styles.css) — Bloomberg-simplified BI interface with native **Light & Dark themes** (`color-scheme` + `light-dark()`), 4 high-density KPI cards, sticky multi-facet filters, sortable 25-row paginated table, and native `<dialog>` overlays.
- [`src/records.js`](./src/records.js) — Administrative `SourceRecord` layer retaining `sourceId`, `sourceName`, `sourceRecordId`, `originalRecord`, `collectedAt`, `lastVerifiedAt`, and deterministic `quality` indicators (`score`, `tier`, `flags`).
- [`src/entities.js`](./src/entities.js) — Cross-filing **Entity Resolution & Deduplication** engine aggregating 1..N linked `SourceRecord`s into a single canonical `CommercialLead`.
- [`src/intelligence.js`](./src/intelligence.js) — Deterministic **Opening Intelligence & 0–100 Lead Scoring** engine with explicit `isInferred: true` markers, factor breakdowns, and evidence-backed commercial insights.
- [`src/storage.js`](./src/storage.js) — **Multi-tenant persistent CRM** supporting isolated team workspaces (`Default Team` + custom workspaces), 6 pipeline stages (`Unworked`, `Qualified`, `Contacted`, `Meeting / Demo`, `Won`, `Disqualified`), assignees, follow-up dates, notes, activity log, JSON backup/restore, and transparent v1 migration.
- [`src/auth.js`](./src/auth.js) — SHA-256 Pro Demo password gate (defaults to `Free (15)` preview mode until unlocked).
- [`src/csv.js`](./src/csv.js) — RFC 4180 CSV exporter (`new-openings-YYYY-MM-DD.csv`) including inferred scores, data quality, provenance timestamps, and active CRM pipeline metadata.
- [`src/api.js`](./src/api.js) & [`src/adapter.js`](./src/adapter.js) — Parallel multi-metro ingestion from PourWire (8 US metros) and City of Philadelphia L&I (OpenDataPhilly), with `sessionStorage` caching and bundled snapshot fallback.

## Local Development & Tests

```bash
# Run full unit test suite (Node 22+)
node --test tests/radar.test.mjs

# Serve locally
python3 -m http.server 8080
```

## Verified Public Data Sources

- **PourWire (`pourwire.com/api/public/openings`)** — US liquor & permit filings across NY, CA, TX, FL, AZ, and IL ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- **City of Philadelphia L&I (`phl.carto.com/api/v2/sql`)** — Public *Licenses and Inspections Business Licenses* dataset via OpenDataPhilly for **Philadelphia, PA**.
