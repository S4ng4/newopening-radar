import Link from 'next/link';
import { CheckoutButton } from '@/components/CheckoutButton';
import type { SubscriptionStatus } from '@/types/database';

interface PaywallBannerProps {
  status: SubscriptionStatus;
  shownCount: number;
  totalCount: number;
}

export function PaywallBanner({
  status,
  shownCount,
  totalCount,
}: PaywallBannerProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#C7F36B]/45 bg-gradient-to-r from-[#162238] via-[#111A2C] to-[#162238] p-5 shadow-lg">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-[#C7F36B]">
          <span className="h-2 w-2 rounded-full bg-[#C7F36B]" />
          Preview Mode ({status}) · Showing {shownCount} of {totalCount} filings
        </div>
        <p className="text-sm text-[#C5D2E3]">
          Upgrade to <strong className="text-[#F4F7FC]">Pro Radar</strong> to unlock the complete US multi-metro filings feed and monitor every pre-opening opportunity.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <CheckoutButton isAuthenticated label="Upgrade to Pro →" />
        <Link
          href="/pricing"
          className="rounded-full border border-[#384C69] bg-[#0B1220] px-4 py-2.5 text-sm font-semibold text-[#C5D2E3] transition hover:text-[#F4F7FC]"
        >
          View Pricing
        </Link>
      </div>
    </div>
  );
}
