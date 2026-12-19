# AGENTS.md — New Opening Radar Development Brief

You are developing **New Opening Radar**, a B2B hospitality pre-opening intelligence and commercial lead-generation SaaS platform (*Signal Intelligence* — "See what's opening. Before everyone else.").

Read [`README.md`](./README.md), [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md), [`docs/BRAND.md`](./docs/BRAND.md), and [`docs/MIGRATION-SAAS.md`](./docs/MIGRATION-SAAS.md) before making architectural changes.

---

## Current Implemented State

- **Frontend SPA (`index.html`, `styles.css`, `src/app.js`)**: Zero-build Vanilla ES Modules, **Signal Intelligence** 60/30/10 dark-first BI theme (`#0B1220` Midnight Ink · `#263449` Slate Blue · `#C7F36B` Signal Lime) with high-contrast Light companion theme, **Space Grotesk** + **IBM Plex Mono**, and SVG brand kit under [`assets/brand/`](./assets/brand/).
- **Data Governance Pipeline (Milestone 1)**:
  - `src/records.js` — Immutable `SourceRecord` layer (`sourceId`, `sourceName`, `originalRecord`, `collectedAt`, `lastVerifiedAt`, `quality`, `observedLat`/`observedLng`).
  - `src/entities.js` — Cross-filing entity resolution & deduplication into canonical `CommercialLead`s.
  - `src/intelligence.js` — Deterministic 0–100 lead scoring & opening intelligence; every inferred field carries `isInferred: true` + `evidence[]`.
- **Map Intelligence & Territory Planning (Milestone 3)**:
  - `src/geo.js` — Zero-DOM spatial engine (`resolveLeadGeo`, `clusterLeadsByGrid`, `computeNeighborhoodHeat`, `filterLeadsByBounds`, `evaluateTerritoryAlerts`).
  - `src/map.js` — Leaflet 1.9.4 controller with watermark-free Esri Light/Dark Gray Canvas tiles, exact parcel vs. inferred centroid visual grammar, heat overlay, and bounding-box territory filters synced to table & CSV.
- **Multi-Tenant Storage & SaaS Foundation (Milestone 2 Prep)**:
  - `src/storage.js` — Browser multi-tenant workspace CRM + Saved Territory Alerts (`localStorage` + JSON export/import).
  - `supabase/schema.sql` — Production PostgreSQL/Supabase schema with metro-scoped RLS, DB-enforced category exclusivity (`idx_customers_unique_active_exclusive_per_metro_category`), and `public_sample_leads` masked storefront view.
  - `src/config.js` — Public client config placeholders for Supabase URL/anon key and Stripe Pilot (`$99/mo`) / Exclusive (`$199/mo`) Payment Links.

---

## Non-Negotiable Rules

1. **Data accuracy before AI.** Never invent venue data, coordinates, or unverified integrations.
2. **Traceability & honesty.** Every lead must remain linked to its raw `SourceRecord`(s). Never represent a license/permit filing as a "confirmed opening". Always tag inferred attributes (`isInferred: true`, `evidence[]`), including inferred ZIP/city/metro centroids.
3. **Zero secrets in git.** Never commit `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, or plaintext passwords. Client code may contain only public Supabase `url` + `anon` key and public Stripe Payment Links.
4. **Database enforces access & exclusivity.** Metro isolation and single-vendor category exclusivity MUST be enforced by PostgreSQL RLS and unique indexes in [`supabase/schema.sql`](./supabase/schema.sql), never solely in client JS.
5. **Preserve Signal Intelligence identity.** Keep the 60/30/10 Midnight Ink / Slate Blue / Signal Lime ratio (lime strictly for primary CTAs & high-signal accents; zero purple gradients) and full mobile (`390×844`, zero horizontal overflow) + desktop usability.
6. **Do not break existing functionality or tests.**

---

## Next Implementation Queue (Milestone 2 — SaaS Backend & Billing)

Execute these tasks in order once the operator supplies Supabase URL/anon key in [`src/config.js`](./src/config.js) and configures GitHub/Supabase secrets:

1. **Replace Client-Side SHA-256 Gate (`src/auth.js`) with Supabase Auth**:
   - Add Supabase Auth sign-in/sign-out (magic link + email/password) gated on `isSupabaseConfigured()` in [`src/config.js`](./src/config.js), keeping graceful fallback to local demo mode when unconfigured.
   - Load `public_sample_leads` (masked 15 rows) for `anon` visitors, and load RLS-scoped `commercial_leads` + `customer_crm_leads` + `customer_saved_territories` for authenticated paying tenants.
   - Surface Stripe `Pilot ($99/mo)` and `Category Exclusive ($199/mo)` upgrade CTAs using `is_exclusive_slot_available(metro, vendor_category)` before checkout.
2. **Automated Multi-Metro Ingestion Worker (`scripts/ingest-supabase.mjs` + `.github/workflows/ingest.yml`)**:
   - Run PourWire + City of Philadelphia L&I ingestion via existing pure modules (`src/adapter.js`, `src/records.js`, `src/entities.js`, `src/intelligence.js`, `src/geo.js`).
   - Upsert into `public.source_records`, `public.commercial_leads`, and `public.lead_source_links` using `SUPABASE_SERVICE_ROLE_KEY` (GitHub Actions secret).
3. **Stripe Webhook Handler (`supabase/functions/stripe-webhook/index.ts`)**:
   - Verify Stripe webhook signature (`STRIPE_WEBHOOK_SECRET`).
   - Provision/update/revoke `public.customers` rows on `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`.
   - Handle PostgreSQL unique violation `23505` on `idx_customers_unique_active_exclusive_per_metro_category` cleanly (auto-refund + alert operator if two buyers race for the same exclusive slot).
4. **Watermarked CSV Export (`src/csv.js`)**:
   - Append per-customer `Export Watermark` (`customer.watermark_token`) and log every export to `public.export_audit_logs` when authenticated via Supabase.

---

## Verification Commands

```bash
# Syntax check all JS/MJS modules
for f in src/*.js scripts/*.mjs tests/*.mjs; do node --check "$f" || exit 1; done

# Run full Node unit test suite
node --test tests/radar.test.mjs

# Local preview server
python3 -m http.server 8080 --bind 127.0.0.1
```

## Definition of Done

- All `node --check` checks and `node --test tests/radar.test.mjs` pass.
- Both desktop (`1280×800`) and mobile (`390×844`) layouts render with 0 console/page errors and zero horizontal overflow.
- Technical docs (`docs/ARCHITECTURE.md`, `docs/MIGRATION-SAAS.md`, `README.md`) stay in sync with code changes.
