-- =============================================================================
-- New Opening Radar — Multi-Tenant SaaS PostgreSQL / Supabase Schema
-- =============================================================================
-- Enforces:
--   1. Strict Data Governance separation: `source_records` vs `commercial_leads`
--   2. Row-Level Security (RLS): paying customers see ONLY their subscribed metro
--   3. Database-enforced Category Exclusivity: at most ONE active Exclusive
--      vendor per (metro, vendor_category) via partial unique index
--   4. Masked public showcase view (`public_sample_leads`) for unauthenticated
--      storefront visitors without granting `anon` access to base tables
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Administrative Source Records (Immutable Provenance Layer)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.source_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_record_id text NOT NULL UNIQUE,
  source_id text NOT NULL,
  source_name text NOT NULL,
  agency_name text,
  jurisdiction text,
  metro text NOT NULL,
  metro_name text NOT NULL,
  filing_type text,
  filing_code text,
  license_number text,
  filing_status text NOT NULL DEFAULT 'unknown',
  filing_date date,
  business_name text,
  trade_name text,
  legal_name text,
  owner_name text,
  address text,
  city text,
  state text,
  zip text,
  observed_lat double precision,
  observed_lng double precision,
  source_url text,
  quality_score smallint NOT NULL DEFAULT 0 CHECK (quality_score BETWEEN 0 AND 100),
  quality_tier text NOT NULL DEFAULT 'Medium',
  quality_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  original_record jsonb NOT NULL,
  collected_at timestamptz NOT NULL DEFAULT now(),
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_source_records_metro_date
  ON public.source_records (metro, filing_date DESC);

-- -----------------------------------------------------------------------------
-- 2. Resolved Commercial Leads (Deduplicated + Evidence-Backed Intelligence)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.commercial_leads (
  id text PRIMARY KEY,
  entity_key text NOT NULL UNIQUE,
  metro text NOT NULL,
  metro_name text NOT NULL,
  business_name text NOT NULL,
  trade_name text,
  legal_name text,
  owner_name text,
  address text NOT NULL DEFAULT 'Address pending',
  city text NOT NULL,
  state text NOT NULL DEFAULT '',
  zip text,
  lat double precision,
  lng double precision,
  geo_precision text NOT NULL DEFAULT 'metro_centroid',
  geo_is_inferred boolean NOT NULL DEFAULT true,
  venue_type_label text NOT NULL DEFAULT 'Hospitality Venue',
  license_type text NOT NULL DEFAULT 'Alcohol License',
  license_code text,
  status text NOT NULL DEFAULT 'unknown',
  status_label text NOT NULL DEFAULT 'Unverified Filing',
  signal_stage text NOT NULL DEFAULT 'Unverified Filing Signal',
  estimated_opening text,
  filing_date date,
  lead_score smallint NOT NULL DEFAULT 0 CHECK (lead_score BETWEEN 0 AND 100),
  score_tier text NOT NULL DEFAULT 'Monitor',
  data_quality_score smallint NOT NULL DEFAULT 0 CHECK (data_quality_score BETWEEN 0 AND 100),
  data_quality_tier text NOT NULL DEFAULT 'Medium',
  source_count integer NOT NULL DEFAULT 1,
  source_names jsonb NOT NULL DEFAULT '[]'::jsonb,
  inferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  page_url text,
  collected_at timestamptz NOT NULL DEFAULT now(),
  last_verified_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commercial_leads_metro_filing
  ON public.commercial_leads (metro, filing_date DESC, lead_score DESC);

CREATE INDEX IF NOT EXISTS idx_commercial_leads_geo
  ON public.commercial_leads (metro, lat, lng);

-- -----------------------------------------------------------------------------
-- 3. Lead <-> Source Record Traceability Links
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lead_source_links (
  lead_id text NOT NULL REFERENCES public.commercial_leads(id) ON DELETE CASCADE,
  source_record_uuid uuid NOT NULL REFERENCES public.source_records(id) ON DELETE CASCADE,
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lead_id, source_record_uuid)
);

-- -----------------------------------------------------------------------------
-- 4. B2B Paying Customers & Database-Enforced Category Exclusivity
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name text NOT NULL,
  contact_email text NOT NULL,
  plan text NOT NULL DEFAULT 'pilot' CHECK (plan IN ('pilot', 'exclusive')),
  subscription_status text NOT NULL DEFAULT 'inactive'
    CHECK (subscription_status IN ('active', 'trialing', 'past_due', 'canceled', 'inactive')),
  metro text NOT NULL,
  vendor_category text NOT NULL CHECK (
    vendor_category IN (
      'pos',
      'wine_spirits',
      'beer',
      'coffee',
      'foodservice',
      'kitchen_equipment',
      'design_furnishing',
      'marketing',
      'insurance',
      'linen_cleaning',
      'other'
    )
  ),
  is_exclusive boolean NOT NULL DEFAULT false,
  stripe_customer_id text UNIQUE,
  stripe_subscription_id text UNIQUE,
  watermark_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(12), 'hex'),
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Exclusive flag must stay consistent with plan tier
  CONSTRAINT chk_exclusive_matches_plan CHECK (
    (plan = 'exclusive' AND is_exclusive = true) OR (plan = 'pilot' AND is_exclusive = false)
  )
);

-- DATABASE-ENFORCED CATEGORY EXCLUSIVITY:
-- Guarantees at most ONE active/trialing Exclusive dealer per (metro, vendor_category),
-- e.g. only ONE Exclusive POS dealer in Philadelphia, PA.
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_unique_active_exclusive_per_metro_category
  ON public.customers (metro, vendor_category)
  WHERE is_exclusive = true
    AND subscription_status IN ('active', 'trialing');

CREATE INDEX IF NOT EXISTS idx_customers_user_active
  ON public.customers (user_id, subscription_status, metro);

-- -----------------------------------------------------------------------------
-- 5. Multi-Tenant Customer CRM Pipeline & Saved Territory Alerts
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customer_crm_leads (
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  lead_id text NOT NULL REFERENCES public.commercial_leads(id) ON DELETE CASCADE,
  stage text NOT NULL DEFAULT 'unworked'
    CHECK (stage IN ('unworked', 'qualified', 'contacted', 'meeting', 'won', 'disqualified')),
  assignee text NOT NULL DEFAULT '',
  follow_up_date date,
  note text NOT NULL DEFAULT '',
  activity_log jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, lead_id)
);

CREATE TABLE IF NOT EXISTS public.customer_saved_territories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  name text NOT NULL,
  bounds jsonb NOT NULL,
  min_score smallint NOT NULL DEFAULT 0 CHECK (min_score BETWEEN 0 AND 100),
  license_type text NOT NULL DEFAULT 'all',
  alert_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_saved_territories_customer
  ON public.customer_saved_territories (customer_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Watermarked CSV Export Audit Trail
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.export_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  watermark_token text NOT NULL,
  row_count integer NOT NULL DEFAULT 0,
  filters_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  exported_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 7. Helper Functions for RLS Checks
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_active_customer()
RETURNS TABLE (customer_id uuid, metro text, plan text, is_exclusive boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.metro, c.plan, c.is_exclusive
  FROM public.customers c
  WHERE c.user_id = auth.uid()
    AND c.subscription_status IN ('active', 'trialing')
    AND (c.current_period_end IS NULL OR c.current_period_end > now())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_active_customer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_active_customer() TO authenticated;

-- Helper: check if an Exclusive category slot is still open (safe for pre-checkout UI)
CREATE OR REPLACE FUNCTION public.is_exclusive_slot_available(p_metro text, p_vendor_category text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.customers c
    WHERE c.metro = lower(trim(p_metro))
      AND c.vendor_category = lower(trim(p_vendor_category))
      AND c.is_exclusive = true
      AND c.subscription_status IN ('active', 'trialing')
      AND (c.current_period_end IS NULL OR c.current_period_end > now())
  );
$$;

REVOKE ALL ON FUNCTION public.is_exclusive_slot_available(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_exclusive_slot_available(text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. Row-Level Security (RLS) Policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.source_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_source_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_crm_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_saved_territories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.export_audit_logs ENABLE ROW LEVEL SECURITY;

-- Base tables are NEVER readable by `anon`
REVOKE ALL ON public.source_records FROM anon;
REVOKE ALL ON public.commercial_leads FROM anon;
REVOKE ALL ON public.lead_source_links FROM anon;
REVOKE ALL ON public.customers FROM anon;
REVOKE ALL ON public.customer_crm_leads FROM anon;
REVOKE ALL ON public.customer_saved_territories FROM anon;
REVOKE ALL ON public.export_audit_logs FROM anon;

-- Customers: read own profile only; billing/plan writes restricted to service_role (Stripe webhook)
DROP POLICY IF EXISTS customers_select_own ON public.customers;
CREATE POLICY customers_select_own ON public.customers
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Commercial Leads: paying customers see ONLY leads in their subscribed metro
DROP POLICY IF EXISTS commercial_leads_select_paid_metro ON public.commercial_leads;
CREATE POLICY commercial_leads_select_paid_metro ON public.commercial_leads
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.current_active_customer() ac
      WHERE ac.metro = commercial_leads.metro
    )
  );

-- Lead Source Links & Source Records: scoped to paying customer's subscribed metro
DROP POLICY IF EXISTS lead_source_links_select_paid_metro ON public.lead_source_links;
CREATE POLICY lead_source_links_select_paid_metro ON public.lead_source_links
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.commercial_leads cl
      JOIN public.current_active_customer() ac ON ac.metro = cl.metro
      WHERE cl.id = lead_source_links.lead_id
    )
  );

DROP POLICY IF EXISTS source_records_select_paid_metro ON public.source_records;
CREATE POLICY source_records_select_paid_metro ON public.source_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.current_active_customer() ac
      WHERE ac.metro = source_records.metro
    )
  );

-- CRM Pipeline: paying customer can manage ONLY their own CRM rows for leads in their metro
DROP POLICY IF EXISTS crm_leads_all_own ON public.customer_crm_leads;
CREATE POLICY crm_leads_all_own ON public.customer_crm_leads
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.current_active_customer() ac
      WHERE ac.customer_id = customer_crm_leads.customer_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.current_active_customer() ac
      JOIN public.commercial_leads cl ON cl.id = customer_crm_leads.lead_id
      WHERE ac.customer_id = customer_crm_leads.customer_id
        AND ac.metro = cl.metro
    )
  );

-- Saved Territory Alerts: paying customer manages ONLY their own territories
DROP POLICY IF EXISTS saved_territories_all_own ON public.customer_saved_territories;
CREATE POLICY saved_territories_all_own ON public.customer_saved_territories
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.current_active_customer() ac
      WHERE ac.customer_id = customer_saved_territories.customer_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.current_active_customer() ac
      WHERE ac.customer_id = customer_saved_territories.customer_id
    )
  );

-- Export Audit Logs: paying customer can insert & read ONLY their own export logs
DROP POLICY IF EXISTS export_audit_select_own ON public.export_audit_logs;
CREATE POLICY export_audit_select_own ON public.export_audit_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.current_active_customer() ac
      WHERE ac.customer_id = export_audit_logs.customer_id
    )
  );

DROP POLICY IF EXISTS export_audit_insert_own ON public.export_audit_logs;
CREATE POLICY export_audit_insert_own ON public.export_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.current_active_customer() ac
      WHERE ac.customer_id = export_audit_logs.customer_id
    )
  );

-- -----------------------------------------------------------------------------
-- 9. Masked Public Showcase View (Storefront Preview — 15 Redacted Rows)
-- -----------------------------------------------------------------------------
-- Exposes non-sensitive teaser signals to `anon` and unpaid `authenticated`
-- visitors while redacting exact venue names, house numbers, owner contacts,
-- legal entities, and exact parcel coordinates (~1 km rounded centroid only).
CREATE OR REPLACE VIEW public.public_sample_leads AS
SELECT
  left(md5(cl.id), 12) AS sample_id,
  CASE
    WHEN length(cl.business_name) <= 4 THEN '***'
    ELSE left(cl.business_name, 4) || repeat('*', least(10, length(cl.business_name) - 4))
  END AS masked_business_name,
  regexp_replace(cl.address, '^[0-9]+[A-Za-z0-9-]*', 'XXXX') AS masked_address,
  cl.city,
  cl.state,
  CASE WHEN cl.zip IS NOT NULL THEN left(cl.zip, 3) || 'XX' ELSE NULL END AS masked_zip,
  cl.metro,
  cl.metro_name,
  cl.venue_type_label,
  cl.license_type,
  cl.status,
  cl.status_label,
  cl.signal_stage,
  cl.filing_date,
  cl.lead_score,
  cl.score_tier,
  cl.data_quality_tier,
  -- Round coordinates to 2 decimal places (~1.1 km) so exact parcels cannot be scraped
  CASE WHEN cl.lat IS NOT NULL THEN round(cl.lat::numeric, 2)::double precision ELSE NULL END AS approx_lat,
  CASE WHEN cl.lng IS NOT NULL THEN round(cl.lng::numeric, 2)::double precision ELSE NULL END AS approx_lng,
  true AS is_masked_sample
FROM public.commercial_leads cl
ORDER BY cl.filing_date DESC NULLS LAST, cl.lead_score DESC
LIMIT 15;

REVOKE ALL ON public.public_sample_leads FROM PUBLIC;
GRANT SELECT ON public.public_sample_leads TO anon, authenticated;
