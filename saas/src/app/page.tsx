import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { createClient, hasSupabaseEnv } from '@/lib/supabase/server';
import type { SubscriptionStatus } from '@/types/database';

export default async function HomePage() {
  let userEmail: string | null = null;
  let subscriptionStatus: SubscriptionStatus | undefined;

  if (hasSupabaseEnv()) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        userEmail = user.email ?? null;
        const { data: profile } = await supabase
          .from('profiles')
          .select('subscription_status')
          .eq('id', user.id)
          .single();
        subscriptionStatus = (profile?.subscription_status as SubscriptionStatus) || 'free';
      }
    } catch {
      // Render public home gracefully if Supabase is unreachable
    }
  }

  return (
    <div className="min-h-dvh flex flex-col">
      <Navbar userEmail={userEmail} subscriptionStatus={subscriptionStatus} />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#C7F36B]">
            <span className="h-[2px] w-5 bg-[#C7F36B]" />
            Signal Intelligence · Multi-User SaaS
          </div>

          <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#F4F7FC] sm:text-6xl">
            See what’s opening.{' '}
            <span className="text-[#C7F36B]">Before everyone else.</span>
          </h1>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#C5D2E3] sm:text-lg">
            Monitor public US liquor and municipal hospitality filings across 9 major metros. Save custom territory radars, track venues through your personal sales pipeline, and reach operators 30–120 days before opening night.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={userEmail ? '/dashboard' : '/signup'}
              className="rounded-full bg-[#C7F36B] px-6 py-3 text-sm font-bold text-[#0B1220] transition hover:bg-[#D8F98F]"
            >
              {userEmail ? 'Open Dashboard →' : 'Create free account →'}
            </Link>
            <Link
              href="/pricing"
              className="rounded-full border border-[#384C69] bg-[#162238]/75 px-6 py-3 text-sm font-semibold text-[#F4F7FC] transition hover:bg-[#263449]"
            >
              View Pricing
            </Link>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#263449] bg-[#111A2C]/90 p-5">
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[#C7F36B]">
                01 · Public Registries
              </div>
              <p className="mt-2 text-sm text-[#C5D2E3]">
                Live filings from PourWire US metros &amp; City of Philadelphia L&amp;I with deterministic 0–100 priority scoring.
              </p>
            </div>
            <div className="rounded-2xl border border-[#263449] bg-[#111A2C]/90 p-5">
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[#C7F36B]">
                02 · Saved Radars
              </div>
              <p className="mt-2 text-sm text-[#C5D2E3]">
                Save recurring city, category, and radius filters backed by PostgreSQL Row Level Security.
              </p>
            </div>
            <div className="rounded-2xl border border-[#263449] bg-[#111A2C]/90 p-5">
              <div className="font-mono text-xs font-semibold uppercase tracking-wider text-[#C7F36B]">
                03 · Venue Pipeline
              </div>
              <p className="mt-2 text-sm text-[#C5D2E3]">
                Bookmark filings into your private workspace, update outreach status, and keep persistent notes.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
