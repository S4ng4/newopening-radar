# NewOpening Radar — Technical Architecture & Data Governance

## 1. Current Baseline (Pre-Milestone 1)

Prior to Milestone 1, NewOpening Radar operated as a zero-build Vanilla ES Module SPA deployed on GitHub Pages with:
- **Ingestion** (`src/api.js`): Parallel `fetch` against PourWire Public JSON API (8 US metros) and City of Philadelphia L&I Business Licenses via OpenDataPhilly Carto SQL API (`https://phl.carto.com/api/v2/sql`), with `sessionStorage` caching and a real bundled snapshot fallback (`src/fallback-data.js`).
- **Normalization** (`src/adapter.js`): Flat mapping into a single lead object without strict separation between administrative source filings and commercial leads, and without explicit data-quality flags or inference tagging.
- **Deduplication**: ID-only deduplication inside `src/api.js` (no cross-record entity resolution or multi-filing aggregation).
- **CRM Persistence** (`src/storage.js`): Single-tenant `localStorage` storing binary statuses (`contacted` / `interested`) and notes.
- **Access Gate** (`src/auth.js`): SHA-256 client-side password gate for `Pro Demo` (defaulting to `Free (15)` preview mode).
- **UI** (`index.html`, `styles.css`, `src/app.js`): Light-only CRM interface with KPI cards, sticky filters, 25-row paginated table, CSV export (`src/csv.js`), and native `<dialog>` detail drawer.

## 2. Data Governance Architecture (Milestone 1)

Milestone 1 enforces strict separation between **Administrative Source Records** and **Commercial Leads**:

```
Public APIs (PourWire + City of Philadelphia L&I)
        │
        ▼
[1. Ingestion & Provenance]  src/records.js
   └── SourceRecord[]
       • sourceId, sourceName, sourceRecordId
       • collectedAt, lastVerifiedAt
       • originalRecord (unmodified raw JSON)
       • quality: { score (0–100), tier, flags[] }
        │
        ▼
[2. Entity Resolution & Deduplication]  src/entities.js
   └── Groups multi-filing / duplicate SourceRecords by deterministic
       canonical venue key (normalized business/legal name + street + city + state)
   └── CommercialLead[] (retains 1..N linked sourceRecords[])
        │
        ▼
[3. Opening Intelligence & Lead Scoring]  src/intelligence.js
   └── Strictly separates administrative facts from inferences:
       lead.inferences = {
         licenseCategory: { value, isInferred: true, evidence[] },
         venueSegment:    { value, isInferred: true, evidence[] },
         signalStage:     { value, isInferred: true, evidence[] },
         openingWindow:   { value, isInferred: true, evidence[] },
         leadScore:       { score, tier, isInferred: true, breakdown[], evidence[] },
         commercialInsights: [{ text, isInferred: true, evidence[] }]
       }
   └── Never labels an administrative filing as a "confirmed opening".
        │
        ▼
[4. Multi-Tenant Persistent CRM]  src/storage.js
   └── Tenant-namespaced workspaces (`tenants[tenantId].leads[leadId]`)
   └── Full B2B pipeline stages:
       unworked → qualified → contacted → meeting → won / disqualified
   └── Assignee, next follow-up date, notes, immutable activity log,
       and JSON workspace export/import.
```

## 3. Map Intelligence & Territory Planning Architecture (Milestone 3)

Milestone 3 adds a geospatial intelligence layer without compromising Data Governance or offline reliability:

- **Geospatial Engine (`src/geo.js`, zero-DOM pure module)**:
  - `resolveLeadGeo(lead)` resolves coordinates in strict precision tiers:
    1. `exact` (`isInferred: false`) — Observed parcel geometry from City of Philadelphia L&I (`ST_Y(the_geom) AS lat, ST_X(the_geom) AS lng`, 100% populated on recent hospitality filings). Exact coordinates are never altered.
    2. `zip_centroid` / `city_centroid` / `metro_centroid` (`isInferred: true`) — For public feeds without street-level coordinates (e.g., PourWire public tier), coordinates are inferred from verified ZIP/city/metro centroids with deterministic visual spread and explicit `evidence[]` strings.
  - `clusterLeadsByGrid(leads, zoom)` — Zoom-aware spatial grid clustering returning score-weighted cluster summaries (`count`, `hotCount`, `avgScore`, `exactCount`).
  - `computeNeighborhoodHeat(leads, maxHotspots)` — Ranks neighborhood/ZIP density hotspots with normalized `intensity` (`0.2..1.0`).
  - `isPointInBounds` / `filterLeadsByBounds` — Geographic bounding-box filter integrated into `filterRecords(..., { bounds })` and CSV export.
  - `evaluateTerritoryAlerts(leads, savedTerritories)` — Live match count & Hot signal evaluation per saved territory.
- **Interactive Map Controller (`src/map.js`)**:
  - Wraps Leaflet 1.9.4 with watermark-free Esri World Light Gray Canvas (Light) & World Dark Gray Canvas (Dark) basemap + reference layers synchronized automatically with the active `color-scheme`.
  - Visually distinguishes **Exact Parcel (Observed)** pins (solid emerald ring) from **ZIP/City Centroid (Inferred)** pins (dashed purple ring), renders cluster bubbles, neighborhood heat halos, active territory bounding-box overlays, and popups linking directly to `#lead-drawer`.
  - Degrades cleanly if offline/CDN-blocked so Table, Filters, and CSV export remain 100% operational.
- **Multi-Tenant Saved Territory Alerts (`src/storage.js`)**:
  - Stored per workspace under `tenants[tenantId].savedTerritories[]` and included in workspace JSON backup/restore.

## 4. Regression Checklist

Every milestone change must preserve:
1. Live parallel loading from PourWire (8 metros) and City of Philadelphia L&I (`philadelphia`, now with parcel `lat`/`lng`), plus offline snapshot fallback.
2. Free Preview (`15` leads + capped CSV) as the default landing state for unauthenticated browsers.
3. Pro Demo SHA-256 password gate (`src/auth.js`) and `Lock Pro` behavior.
4. RFC 4180 CSV export respecting all active filters including territory bounding boxes (`new-openings-YYYY-MM-DD.csv`).
5. Transparent migration of existing v1 `localStorage` CRM statuses (`contacted`, `interested`, legacy `contattato`, `interessante`) into the default workspace without data loss.
6. Responsive desktop (`1280×800`) and mobile (`390×844`, zero horizontal overflow) usability in both Light and Dark themes across `Table`, `Split`, and `Map` views.

## 5. Platform Roadmap

| Milestone | Scope | Status |
|---|---|---|
| **M1 — Core Data Governance, Intelligence & BI CRM** | Separate `SourceRecord` vs `CommercialLead`, provenance & quality flags, entity resolution/deduplication, evidence-based opening intelligence & 0–100 lead scoring, multi-tenant workspace CRM pipeline with activity log, Bloomberg-inspired Light/Dark BI themes. | **Complete** |
| **M2 — Server-Side Multi-Tenant SaaS Backend** | PostgreSQL + Row-Level Security (RLS) multi-tenant storage, server-side scheduled ingestion workers, OAuth/SSO authentication, Stripe subscription billing replacing client-side Pro Demo gate. | Planned |
| **M3 — Map Intelligence & Territory Planning** | Interactive Light/Dark Leaflet map (`Table \| Split \| Map` views), exact parcel geometry (Philadelphia L&I) vs. explicitly labeled inferred centroids (PourWire), zoom-aware score clusters, neighborhood heat density overlay, bounding-box territory filtering synced to table & CSV, and multi-tenant saved territory alerts. | **Complete** |
| **M4 — Verified AI Enrichment & Automated Outreach** | Evidence-backed web/social verification pipeline (website, Instagram, phone, menu signals) with source citations and automated email digest/CRM webhook sync. | Planned |
