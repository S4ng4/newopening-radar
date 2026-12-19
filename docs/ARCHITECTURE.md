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

## 3. Regression Checklist

Every Milestone 1 change must preserve:
1. Live parallel loading from PourWire (8 metros) and City of Philadelphia L&I (`philadelphia`), plus offline snapshot fallback.
2. Free Preview (`15` leads + capped CSV) as the default landing state for unauthenticated browsers.
3. Pro Demo SHA-256 password gate (`src/auth.js`) and `Lock Pro` behavior.
4. RFC 4180 CSV export respecting all active filters (`new-openings-YYYY-MM-DD.csv`).
5. Transparent migration of existing v1 `localStorage` CRM statuses (`contacted`, `interested`, legacy `contattato`, `interessante`) into the default workspace without data loss.
6. Responsive desktop (`1280×800`) and mobile (`390×844`, zero horizontal overflow) usability in both Light and Dark themes.

## 4. Platform Roadmap

| Milestone | Scope | Status |
|---|---|---|
| **M1 — Core Data Governance, Intelligence & BI CRM** | Separate `SourceRecord` vs `CommercialLead`, provenance & quality flags, entity resolution/deduplication, evidence-based opening intelligence & 0–100 lead scoring, multi-tenant workspace CRM pipeline with activity log, Bloomberg-inspired Light/Dark BI themes. | **Complete** |
| **M2 — Server-Side Multi-Tenant SaaS Backend** | PostgreSQL + Row-Level Security (RLS) multi-tenant storage, server-side scheduled ingestion workers, OAuth/SSO authentication, Stripe subscription billing replacing client-side Pro Demo gate. | Planned |
| **M3 — Map Intelligence & Territory Planning** | Geocoded vector map view (cluster density, neighborhood heat, territory bounding-box filters, saved territory alerts). | Planned |
| **M4 — Verified AI Enrichment & Automated Outreach** | Evidence-backed web/social verification pipeline (website, Instagram, phone, menu signals) with source citations and automated email digest/CRM webhook sync. | Planned |
