# NewOpening Radar SaaS (Next.js App Router + Supabase + Lemon Squeezy)

Production multi-user SaaS workspace living cleanly alongside the static prototype in `saas/`.

## Quick Setup

1. **Supabase**:
   - Create a project at [supabase.com](https://supabase.com).
   - Open **SQL Editor** and run `supabase/schema.sql`.
   - Under **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` (and your production Vercel URL).
2. **Lemon Squeezy**:
   - Create a subscription Product + Variant in Lemon Squeezy.
   - Create an API Key, copy your Store ID and Variant ID.
   - Add a Webhook pointing to `https://YOUR_DOMAIN/api/webhooks/lemonsqueezy` subscribed to:
     `subscription_created`, `subscription_updated`, `subscription_cancelled`, `subscription_expired`.
3. **Environment**:
   ```bash
   cp .env.local.example .env.local
   # Fill in Supabase & Lemon Squeezy values
   ```
4. **Run locally**:
   ```bash
   npm install
   npm run dev
   ```
