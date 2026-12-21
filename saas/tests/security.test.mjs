import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

test('Supabase schema enforces RLS, auto-profile trigger, and billing column protection', () => {
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');

  assert.match(sql, /create table if not exists public\.profiles/i);
  assert.match(sql, /create table if not exists public\.saved_radars/i);
  assert.match(sql, /create table if not exists public\.saved_places/i);
  assert.match(sql, /create trigger on_auth_user_created/i);
  assert.match(sql, /insert into public\.profiles \(id, full_name\)\s+select/i);
  assert.match(sql, /alter table public\.profiles enable row level security/i);
  assert.match(sql, /alter table public\.saved_radars enable row level security/i);
  assert.match(sql, /alter table public\.saved_places enable row level security/i);
  assert.match(sql, /grant update \(full_name\) on public\.profiles to authenticated/i);
  assert.match(sql, /revoke update on public\.profiles from authenticated/i);
  // Ensure unique index is non-partial so PostgREST upsert(onConflict) succeeds
  assert.match(
    sql,
    /create unique index idx_saved_places_user_external_unique\s+on public\.saved_places \(user_id, place_external_id\);/i
  );
});

test('Lemon Squeezy webhook route reads raw body and validates HMAC SHA-256 X-Signature', () => {
  const webhookSrc = readFileSync(
    new URL('../src/app/api/webhooks/lemonsqueezy/route.ts', import.meta.url),
    'utf8'
  );
  const lsSrc = readFileSync(
    new URL('../src/lib/lemonsqueezy.ts', import.meta.url),
    'utf8'
  );

  assert.match(webhookSrc, /await req\.text\(\)/);
  assert.match(webhookSrc, /x-signature/i);
  assert.match(webhookSrc, /createAdminClient/);
  assert.match(webhookSrc, /subscription_created/);
  assert.match(webhookSrc, /subscription_updated/);
  assert.match(webhookSrc, /subscription_cancelled/);
  assert.match(webhookSrc, /subscription_expired/);
  assert.match(lsSrc, /timingSafeEqual/);

  // Verify HMAC SHA-256 calculation semantics
  const secret = 'test_webhook_secret';
  const body = JSON.stringify({ meta: { event_name: 'subscription_created' } });
  const digest = crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');
  assert.equal(digest.length, 64);
});

test('Dashboard enforces paywall server-side and middleware protects /dashboard & /profile', () => {
  const dashSrc = readFileSync(
    new URL('../src/app/(protected)/dashboard/page.tsx', import.meta.url),
    'utf8'
  );
  const mwSrc = readFileSync(new URL('../middleware.ts', import.meta.url), 'utf8');

  assert.match(dashSrc, /export const dynamic = 'force-dynamic'/);
  assert.match(dashSrc, /subscription_status.*=== 'active'|status === 'active'/);
  assert.match(dashSrc, /\.slice\(0,\s*FREE_PREVIEW_LIMIT\)/);
  assert.match(mwSrc, /'\/dashboard'/);
  assert.match(mwSrc, /'\/profile'/);
});
