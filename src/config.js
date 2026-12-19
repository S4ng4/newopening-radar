/**
 * New Opening Radar — Client Runtime Configuration (Milestone 2 SaaS Bridge).
 *
 * SECURITY RULE:
 *   NEVER place `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, or webhook
 *   signing secrets in this file. Only public client identifiers belong here
 *   (Supabase project URL, public `anon` key protected by RLS, and public
 *   Stripe Payment Links).
 *
 * Optional deployment override (e.g. Vercel build/runtime script):
 *   window.__NEWOPENING_CONFIG__ = { supabaseUrl, supabaseAnonKey, stripePilotUrl, stripeExclusiveUrl }
 */

const runtimeOverrides =
  typeof window !== 'undefined' && window.__NEWOPENING_CONFIG__ && typeof window.__NEWOPENING_CONFIG__ === 'object'
    ? window.__NEWOPENING_CONFIG__
    : {};

export const APP_CONFIG = {
  // Replace placeholders after creating your Supabase project & running supabase/schema.sql
  supabaseUrl: runtimeOverrides.supabaseUrl || 'https://YOUR-PROJECT-REF.supabase.co',
  supabaseAnonKey: runtimeOverrides.supabaseAnonKey || 'YOUR_SUPABASE_ANON_KEY',

  // Public Stripe Payment Links (configure in Stripe Dashboard -> Payment Links)
  stripe: {
    pilotPaymentLink: runtimeOverrides.stripePilotUrl || 'https://buy.stripe.com/YOUR_PILOT_99_LINK',
    exclusivePaymentLink: runtimeOverrides.stripeExclusiveUrl || 'https://buy.stripe.com/YOUR_EXCLUSIVE_199_LINK',
    billingPortalUrl: runtimeOverrides.stripePortalUrl || '',
  },

  // Feature flags allowing incremental migration from Free/Pro Demo to live Supabase Auth
  features: {
    useSupabaseAuth: Boolean(runtimeOverrides.useSupabaseAuth ?? false),
    watermarkCsvExports: true,
    publicSampleLimit: 15,
  },
};

export const PLAN_TIERS = {
  pilot: {
    id: 'pilot',
    name: 'Metro Pilot',
    monthlyUsd: 99,
    isExclusive: false,
    summary: 'Full deduplicated filings, territory map, CRM pipeline & watermarked CSV export for 1 US metro.',
  },
  exclusive: {
    id: 'exclusive',
    name: 'Category Exclusive',
    monthlyUsd: 199,
    isExclusive: true,
    summary: 'Everything in Metro Pilot + database-enforced exclusivity: only 1 vendor per category in your metro.',
  },
};

export const VENDOR_CATEGORIES = [
  { id: 'pos', label: 'POS & Payments' },
  { id: 'wine_spirits', label: 'Wine & Spirits Distributor' },
  { id: 'beer', label: 'Craft Beer & Beverage Distributor' },
  { id: 'coffee', label: 'Coffee Roaster & Espresso' },
  { id: 'foodservice', label: 'Broadline / Specialty Foodservice' },
  { id: 'kitchen_equipment', label: 'Commercial Kitchen Equipment' },
  { id: 'design_furnishing', label: 'Interior Design & Furnishings' },
  { id: 'marketing', label: 'Hospitality Marketing & Local PR' },
  { id: 'insurance', label: 'Liquor Liability & Commercial Insurance' },
  { id: 'linen_cleaning', label: 'Linen, Uniform & Grease/Cleaning' },
  { id: 'other', label: 'Other Ho.Re.Ca. Supplier' },
];

/**
 * Returns true only when real Supabase URL & anon key have been configured.
 */
export function isSupabaseConfigured(config = APP_CONFIG) {
  const url = String(config?.supabaseUrl || '').trim();
  const key = String(config?.supabaseAnonKey || '').trim();
  return (
    url.startsWith('https://') &&
    !url.includes('YOUR-PROJECT-REF') &&
    key.length >= 20 &&
    !key.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

/**
 * Returns true only when both Stripe Payment Links have been populated.
 */
export function isStripeConfigured(config = APP_CONFIG) {
  const pilot = String(config?.stripe?.pilotPaymentLink || '').trim();
  const exclusive = String(config?.stripe?.exclusivePaymentLink || '').trim();
  return (
    pilot.startsWith('https://') &&
    !pilot.includes('YOUR_PILOT_99_LINK') &&
    exclusive.startsWith('https://') &&
    !exclusive.includes('YOUR_EXCLUSIVE_199_LINK')
  );
}
