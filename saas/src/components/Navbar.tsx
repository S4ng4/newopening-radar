import Link from 'next/link';
import { logoutAction } from '@/app/(auth)/actions';
import { BrandMark } from '@/components/BrandMark';
import type { SubscriptionStatus } from '@/types/database';

interface NavbarProps {
  userEmail?: string | null;
  subscriptionStatus?: SubscriptionStatus;
}

const STATUS_BADGE: Record<SubscriptionStatus, { label: string; cls: string }> = {
  active: {
    label: 'PRO ACTIVE',
    cls: 'border-[#42D6A4]/40 bg-[#42D6A4]/15 text-[#42D6A4]',
  },
  free: {
    label: 'FREE PREVIEW',
    cls: 'border-[#384C69] bg-[#162238] text-[#C5D2E3]',
  },
  past_due: {
    label: 'PAST DUE',
    cls: 'border-[#FFBF69]/40 bg-[#FFBF69]/15 text-[#FFBF69]',
  },
  cancelled: {
    label: 'CANCELLED',
    cls: 'border-[#FF647C]/40 bg-[#FF647C]/15 text-[#FF647C]',
  },
  expired: {
    label: 'EXPIRED',
    cls: 'border-[#FF647C]/40 bg-[#FF647C]/15 text-[#FF647C]',
  },
};

export function Navbar({ userEmail, subscriptionStatus }: NavbarProps) {
  const badge = subscriptionStatus ? STATUS_BADGE[subscriptionStatus] : null;

  return (
    <header className="sticky top-0 z-40 border-b border-[#263449] bg-[#0B1220]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href={userEmail ? '/dashboard' : '/'} className="flex items-center gap-3">
          <BrandMark />
          <div className="leading-tight">
            <span className="block text-sm font-bold tracking-[0.08em] uppercase text-[#F4F7FC]">
              NEW OPENING <em className="not-italic text-[#C7F36B]">RADAR</em>
            </span>
            <span className="block font-mono text-[11px] uppercase tracking-[0.12em] text-[#9BAAC0]">
              Signal Intelligence
            </span>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-2 sm:gap-3" aria-label="Primary navigation">
          {userEmail ? (
            <>
              <Link
                href="/dashboard"
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#C5D2E3] transition hover:bg-[#162238] hover:text-[#F4F7FC]"
              >
                Dashboard
              </Link>
              <Link
                href="/pricing"
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#C5D2E3] transition hover:bg-[#162238] hover:text-[#F4F7FC]"
              >
                Pricing
              </Link>
              <Link
                href="/profile"
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#C5D2E3] transition hover:bg-[#162238] hover:text-[#F4F7FC]"
              >
                Profile
              </Link>
              {badge && (
                <span
                  className={`hidden rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold sm:inline-flex ${badge.cls}`}
                >
                  {badge.label}
                </span>
              )}
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg border border-[#384C69] bg-[#111A2C] px-3 py-2 text-xs font-semibold text-[#C5D2E3] transition hover:border-[#9BAAC0] hover:text-[#F4F7FC]"
                >
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <>
              <Link
                href="/pricing"
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#C5D2E3] transition hover:bg-[#162238] hover:text-[#F4F7FC]"
              >
                Pricing
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-[#384C69] bg-[#111A2C] px-3.5 py-2 text-sm font-semibold text-[#F4F7FC] transition hover:bg-[#162238]"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-[#C7F36B] px-4 py-2 text-sm font-bold text-[#0B1220] transition hover:bg-[#D8F98F]"
              >
                Start free
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
