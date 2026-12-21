import Link from 'next/link';
import { CheckoutButton } from '@/components/CheckoutButton';
import { Navbar } from '@/components/Navbar';
import { createClient, hasSupabaseEnv } from '@/lib/supabase/server';
import type { Profile, SubscriptionStatus } from '@/types/database';

export default async function PricingPage() {
  let userEmail: string | null = null;
  let profile: Pick<Profile, 'subscription_status' | 'customer_portal_url'> | null = null;

  if (hasSupabaseEnv()) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        userEmail = user.email ?? null;
        const { data } = await supabase
          .from('profiles')
          .select('subscription_status, customer_portal_url')
          .eq('id', user.id)
          .single();
        profile = data;
      }
    } catch {
      // Render public pricing page if env not configured yet
    }
  }

  const status = (profile?.subscription_status as SubscriptionStatus) || 'free';
  const isPro = status === 'active';

  return (
    <div className="min-h-dvh flex flex-col">
      <Navbar userEmail={userEmail} subscriptionStatus={userEmail ? status : undefined} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#C7F36B]">
            <span className="h-[2px] w-5 bg-[#C7F36B]" />
            Simple B2B Pricing · Lemon Squeezy MoR
          </div>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#F4F7FC] sm:text-5xl">
            Unlock every pre-opening signal.
          </h1>
          <p className="mt-3 text-base text-[#9BAAC0]">
            Start with the free preview, then upgrade to Pro for the complete deduplicated feed, unlimited saved radars, and full venue pipeline tracking.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {/* Free Tier */}
          <div className="flex flex-col rounded-2xl border border-[#263449] bg-[#111A2C] p-7">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#9BAAC0]">
              Free Preview
            </span>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-4xl font-bold text-[#F4F7FC]">$0</span>
              <span className="font-mono text-xs text-[#9BAAC0]">/ month</span>
            </div>
            <p className="mt-3 text-sm text-[#9BAAC0]">
              Inspect the latest public filings before committing your territory team.
            </p>

            <ul className="mt-6 flex flex-1 flex-col gap-2.5 text-sm text-[#C5D2E3]">
              <li>✓ Top 5 newest US filings preview in dashboard</li>
              <li>✓ Deterministic 0–100 priority score &amp; Google Maps links</li>
              <li>✓ Personal saved radars &amp; saved places workspace</li>
              <li className="text-[#9BAAC0]">✕ Full multi-metro feed unlocked</li>
            </ul>

            <div className="mt-7">
              <Link
                href={userEmail ? '/dashboard' : '/signup'}
                className="inline-flex w-full items-center justify-center rounded-full border border-[#384C69] bg-[#162238] px-5 py-2.5 text-sm font-semibold text-[#F4F7FC] transition hover:bg-[#263449]"
              >
                {userEmail ? 'Back to Dashboard' : 'Start Free Preview'}
              </Link>
            </div>
          </div>

          {/* Pro Tier */}
          <div className="flex flex-col rounded-2xl border border-[#C7F36B]/50 bg-gradient-to-b from-[#162238] to-[#111A2C] p-7 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#C7F36B]">
                Pro Radar
              </span>
              <span className="rounded-full border border-[#C7F36B]/40 bg-[#C7F36B]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#C7F36B]">
                RECOMMENDED
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-4xl font-bold text-[#F4F7FC]">$99</span>
              <span className="font-mono text-xs text-[#9BAAC0]">/ month</span>
            </div>
            <p className="mt-3 text-sm text-[#C5D2E3]">
              Full server-verified access to live hospitality pre-opening signals across supported US metros.
            </p>

            <ul className="mt-6 flex flex-1 flex-col gap-2.5 text-sm text-[#F4F7FC]">
              <li>✓ Full unthrottled live feed across all supported US metros</li>
              <li>✓ Unlimited saved territory radars &amp; alert flags</li>
              <li>
                ✓ Persistent venue pipeline (
                <span className="font-mono text-xs text-[#C7F36B]">
                  new → contacted → visited
                </span>
                ) + notes
              </li>
              <li>✓ Self-serve invoices &amp; cancellation via Lemon Squeezy Portal</li>
            </ul>

            <div className="mt-7">
              {isPro ? (
                <div className="flex flex-col gap-2">
                  <div className="rounded-xl border border-[#42D6A4]/40 bg-[#42D6A4]/15 px-4 py-2.5 text-center font-mono text-xs font-semibold text-[#42D6A4]">
                    ✓ Pro Subscription Active
                  </div>
                  <Link
                    href="/profile"
                    className="text-center font-mono text-xs text-[#C7F36B] hover:underline"
                  >
                    Manage billing in Profile →
                  </Link>
                </div>
              ) : (
                <CheckoutButton
                  isAuthenticated={Boolean(userEmail)}
                  label={userEmail ? 'Upgrade to Pro →' : 'Sign in & Upgrade →'}
                  className="w-full"
                />
              )}
            </div>
          </div>
        </div>

        <p className="mt-8 font-mono text-xs text-[#9BAAC0]">
          Data governance: Public license and permit filings represent early administrative signals—never confirmed openings. Payments, taxes, and VAT are handled securely by Lemon Squeezy (Merchant of Record).
        </p>
      </main>
    </div>
  );
}
