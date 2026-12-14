# NewOpening Radar

Real-time B2B pre-opening radar tracking new restaurant and bar liquor & hospitality license filings across major US metro areas—built for Ho.Re.Ca. suppliers (beer/beverage distributors, specialty coffee roasters, POS dealers, kitchen equipment suppliers, commercial insurers, and local hospitality agencies).

## Architecture

Zero-build Single-Page Application built with Vanilla HTML, Modern CSS, and native ES Modules:

- [`index.html`](./index.html) — Semantic B2B CRM shell with KPI cards, sticky filter bar, paginated table, and native `<dialog>` detail drawer.
- [`styles.css`](./styles.css) — Linear/Airtable-inspired design system (`#F8FAFC` light canvas, status/license/city pills, `@container` responsive table cards, `@starting-style` top-layer drawer animations).
- [`src/adapter.js`](./src/adapter.js) — Null-safe `normalizeRecord()` and `normalizePhiladelphiaRecord()` adapters for [PourWire](https://pourwire.com) and City of Philadelphia L&I (OpenDataPhilly), US state license decoding, Google Maps/Search URL builders, and pre-filled cold outreach templates.
- [`src/filters.js`](./src/filters.js) — Client-side multi-token search, combinable filters, `Intl.Collator` sorting, and pagination (25 rows/page).
- [`src/csv.js`](./src/csv.js) — Pure RFC 4180 `exportToCSV(filteredRows)` exporting `new-openings-YYYY-MM-DD.csv` matching active filters.
- [`src/storage.js`](./src/storage.js) — `localStorage` persistence for CRM status (`Contacted` / `Interested`), sales notes, and Free/Pro preview toggle.
- [`src/api.js`](./src/api.js) — Parallel multi-metro client with `sessionStorage` caching and graceful real-data snapshot fallback.
- [`.github/workflows/weekly-digest.yml`](./.github/workflows/weekly-digest.yml) + [`scripts/weekly-digest.mjs`](./scripts/weekly-digest.mjs) — Optional scheduled weekly digest job for email alerts.

## Local Development & Tests

```bash
# Run unit tests (Node 22+)
node --test tests/radar.test.mjs

# Serve locally
python3 -m http.server 8080
```

## Public Data Sources

- **PourWire (pourwire.com)** — US liquor license applications across NY, CA, TX, FL, AZ, and IL ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- **City of Philadelphia L&I (OpenDataPhilly)** — Hospitality & restaurant licenses for **Philadelphia, PA** (`https://phl.carto.com/api/v2/sql`, public *Licenses and Inspections Business Licenses* dataset).
