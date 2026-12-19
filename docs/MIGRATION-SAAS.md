# New Opening Radar — SaaS Migration Plan (Milestone 2)

This document defines the exact path to evolve **New Opening Radar** from a static client-side demo into a revenue-generating, multi-tenant B2B SaaS platform with **database-enforced category exclusivity**, **metro-scoped Row-Level Security (RLS)**, automated ingestion, and Stripe billing.

---

## 1. Verified Infrastructure & Unit Economics

| Component | Recommended Tier | Verified Pricing (Baseline) | Notes |
|---|---|---|---|
| **Source Code (GitHub)** | Private Repository (Free plan) | `$0/mo` | Flip repo to **Private** before production launch; GitHub Pages turns off on Free private repos. |
| **Frontend Hosting (Vercel)** | Hobby / Pro | `$0/mo` (Hobby) or `$20/mo` (Pro for commercial teams) | Zero-build static deployment of `index.html`, `styles.css`, `src/`, `assets/`. |
| **Database + Auth + Edge Functions (Supabase)** | Free → Pro | `$0/mo` (Free: 500 MB DB, 50k MAU) → `$25/mo` (Pro: no auto-pause, daily backups) | Upgrade to Pro once first paying pilot customer signs up to eliminate 7-day inactivity pausing. |
| **Scheduled Ingestion (GitHub Actions)** | Private repo free quota | `$0/mo` (2,000 min/mo included) | Daily/hourly ingestion of PourWire + Philadelphia L&I uses <60 min/mo. |
| **Billing (Stripe Payment Links + Webhooks)** | Standard Pay-as-you-go | `2.9% + $0.30` per US card transaction | Zero monthly fixed cost; upgrade to Stripe Billing Portal when >5 customers. |
| **Custom Domain** | Cloudflare Registrar / Namecheap | `~$12–$15/yr` | Needed before cold outreach so emails & app live on your branded domain. |

**Commercial Pricing & Gross Margin:**
- **Metro Pilot (`$99/mo`)**: Full unmasked leads, territory map, multi-tenant CRM, and watermarked CSV exports for **1 US metro**.
- **Category Exclusive (`$199/mo`)**: Everything in Metro Pilot **plus** a hard PostgreSQL uniqueness guarantee (`idx_customers_unique_active_exclusive_per_metro_category`) ensuring **only one active vendor per `(metro, vendor_category)`** (e.g., 1 POS dealer in Philadelphia, PA).
- **Break-even**: Even after upgrading to Supabase Pro (`$25/mo`) + Vercel Pro (`$20/mo`), **1 Pilot customer (`$99/mo`) covers >2× fixed infrastructure costs**.

---

## 2. Target Architecture

```
Public Sources (PourWire 8 metros + City of Philadelphia L&I + future cities)
        │
        ▼  GitHub Actions Cron (scripts/ingest-supabase.mjs, SERVICE_ROLE_KEY)
[Supabase PostgreSQL]
   ├── public.source_records             (immutable raw records + quality flags)
   ├── public.commercial_leads           (deduplicated leads + scores + geo)
   ├── public.lead_source_links          (1..N traceability)
   ├── public.customers                  (Stripe status + metro + DB exclusivity index)
   ├── public.customer_crm_leads         (persistent CRM stages, notes, activity log)
   ├── public.customer_saved_territories (persistent Milestone 3 bounding-box alerts)
   ├── public.export_audit_logs          (CSV download watermark audit trail)
   └── public.public_sample_leads        (masked 15-row storefront preview for `anon`)
        │
        ├── Stripe Webhook (Supabase Edge Function) ──▶ updates `customers`
        └── Vercel Static SPA (src/config.js + Supabase Auth + RLS)
```

---

## 3. Step-by-Step Migration Sequence

### Phase A — Account Setup (Operator Actions, Never Paste Secrets in Chat)
1. **Make Repository Private**: GitHub → `Settings → Danger Zone → Change visibility → Make private`.
2. **Deploy Frontend to Vercel**: Connect the private `S4ng4/newopening-radar` repo to Vercel (Framework Preset: `Other`, Build Command: empty, Output Directory: `.`).
3. **Provision Supabase Project**:
   - Create a new project in Supabase.
   - Open **SQL Editor** and execute [`supabase/schema.sql`](../supabase/schema.sql) in full.
   - Verify RLS is enabled on all 7 tables and `public_sample_leads` is selectable by `anon`.
   - Copy **Project URL** and **`anon` public key** into [`src/config.js`](../src/config.js) (never the `service_role` key!).
4. **Create Stripe Payment Links**:
   - Product 1: `New Opening Radar — Metro Pilot` (`$99/month` recurring).
   - Product 2: `New Opening Radar — Category Exclusive` (`$199/month` recurring).
   - Add custom checkout fields (or URL query metadata) for `metro` and `vendor_category`.
   - Paste both public Payment Link URLs into [`src/config.js`](../src/config.js).
5. **Custom Domain**: Register domain (`~$15/yr`), connect to Vercel DNS, and configure SPF/DKIM/DMARC before launching cold email outreach.

### Phase B — Code Implementation (Next Agent Tasks in `AGENTS.md`)
1. **Supabase Auth Integration**:
   - Replace the client-side SHA-256 Pro Demo password gate (`src/auth.js`) with Supabase Auth (magic link or email/password) when `isSupabaseConfigured()` is true.
   - Unauthenticated visitors read `public_sample_leads` (masked 15-row showcase) and see Stripe Pilot (`$99/mo`) / Exclusive (`$199/mo`) upgrade CTAs, with live exclusivity availability checked via `is_exclusive_slot_available(metro, vendor_category)`.
   - Authenticated paying tenants read `commercial_leads` + `source_records` automatically filtered to their subscribed `metro` by PostgreSQL RLS, and persist CRM & Saved Territories to `customer_crm_leads` / `customer_saved_territories`.
2. **Scheduled Ingestion Worker (`scripts/ingest-supabase.mjs`)**:
   - Reuses existing pure pipeline modules (`src/records.js`, `src/entities.js`, `src/intelligence.js`, `src/geo.js`) inside GitHub Actions with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` stored as GitHub Actions Secrets.
   - Upserts `source_records`, `commercial_leads`, and `lead_source_links` idempotently on a daily cron schedule.
3. **Stripe Webhook Edge Function (`supabase/functions/stripe-webhook/index.ts`)**:
   - Verifies `Stripe-Signature` using `STRIPE_WEBHOOK_SECRET`.
   - On `checkout.session.completed` / `customer.subscription.updated`: upserts `public.customers` (`plan`, `is_exclusive`, `metro`, `vendor_category`, `subscription_status`, `current_period_end`).
   - If PostgreSQL raises `23505` (`idx_customers_unique_active_exclusive_per_metro_category`), automatically refunds/flags the conflicting exclusive checkout so two competitors never share an exclusive slot.
   - On `customer.subscription.deleted` / `invoice.payment_failed`: sets `subscription_status` to `canceled` / `past_due`, immediately revoking RLS access on the next request.
4. **Watermarked CSV Exports (`src/csv.js`)**:
   - Embeds `Export Reference` (`customer.watermark_token`) and customer-specific invisible/traceable metadata row + logs every download into `public.export_audit_logs` to deter unauthorized list reselling.

---

## 4. Security Verification Checklist Before Launch

- [ ] `anon` role receives `permission denied` on `commercial_leads`, `source_records`, `customers`, `customer_crm_leads`, `customer_saved_territories`, and `export_audit_logs`.
- [ ] `anon` role receives at most 15 redacted rows from `public_sample_leads` with masked venue names, `XXXX` street numbers, no owner names, and 2-decimal rounded coordinates.
- [ ] A paying `philadelphia` tenant cannot read `new-york` leads even when manually crafting a PostgREST query `?metro=eq.new-york`.
- [ ] Inserting a second active `is_exclusive = true` row for `('philadelphia', 'pos')` fails with PostgreSQL unique constraint error `23505`.
- [ ] Zero secrets (`SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) exist anywhere in the git repository.
