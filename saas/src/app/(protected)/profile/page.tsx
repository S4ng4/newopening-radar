import Link from 'next/link';
import { redirect } from 'next/navigation';
import { logoutAction } from '@/app/(auth)/actions';
import { CheckoutButton } from '@/components/CheckoutButton';
import { createClient, hasSupabaseEnv } from '@/lib/supabase/server';
import type { Profile, SubscriptionStatus } from '@/types/database';
import { ProfileForm } from './ProfileForm';

export const dynamic = 'force-dynamic';

const STATUS_META: Record<SubscriptionStatus, { label: string; description: string; cls: string }> = {
  active: {
    label: 'Active (Pro)',
    description: 'Full access to all US hospitality pre-opening feeds and workspace tools.',
    cls: 'border-[#42D6A4]/40 bg-[#42D6A4]/15 text-[#42D6A4]',
  },
  free: {
    label: 'Free Preview',
    description: 'Limited to the 5 newest openings on /dashboard. Upgrade anytime.',
    cls: 'border-[#384C69] bg-[#162238] text-[#C5D2E3]',
  },
  past_due: {
    label: 'Past Due',
    description: 'Your last subscription payment failed. Update your payment method in the portal.',
    cls: 'border-[#FFBF69]/40 bg-[#FFBF69]/15 text-[#FFBF69]',
  },
  cancelled: {
    label: 'Cancelled',
    description: 'Your Pro subscription has been cancelled. Re-subscribe to restore full access.',
    cls: 'border-[#FF647C]/40 bg-[#FF647C]/15 text-[#FF647C]',
  },
  expired: {
    label: 'Expired',
    description: 'Your Pro subscription expired. Upgrade to unlock the full feed again.',
    cls: 'border-[#FF647C]/40 bg-[#FF647C]/15 text-[#FF647C]',
  },
};

export default async function ProfilePage() {
  if (!hasSupabaseEnv()) {
    redirect('/login');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?next=/profile');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();

  const status = (profile?.subscription_status as SubscriptionStatus) || 'free';
  const meta = STATUS_META[status];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#C7F36B]">
          Account &amp; Billing
        </span>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#F4F7FC]">
          Profile Settings
        </h1>
      </div>

      {/* Account Info + Full Name Edit */}
      <section className="rounded-2xl border border-[#263449] bg-[#111A2C] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#263449] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#F4F7FC]">Account Details</h2>
            <p className="font-mono text-xs text-[#9BAAC0]">{user.email}</p>
          </div>
          {profile?.created_at && (
            <span className="font-mono text-xs text-[#9BAAC0]">
              Joined {new Date(profile.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </span>
          )}
        </div>

        <ProfileForm initialFullName={profile?.full_name || ''} />
      </section>

      {/* Subscription & Lemon Squeezy Customer Portal */}
      <section className="rounded-2xl border border-[#263449] bg-[#111A2C] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#F4F7FC]">Subscription</h2>
            <p className="mt-1 text-sm text-[#9BAAC0]">{meta.description}</p>
          </div>
          <span
            className={`rounded-full border px-3 py-1 font-mono text-xs font-semibold uppercase ${meta.cls}`}
          >
            {meta.label}
          </span>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {profile?.customer_portal_url ? (
            <a
              href={profile.customer_portal_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-[#C7F36B]/50 bg-[#C7F36B]/15 px-5 py-2.5 text-sm font-bold text-[#C7F36B] transition hover:bg-[#C7F36B] hover:text-[#0B1220]"
            >
              Open Lemon Squeezy Customer Portal ↗
            </a>
          ) : (
            <CheckoutButton isAuthenticated label="Upgrade to Pro →" />
          )}

          <Link
            href="/pricing"
            className="rounded-full border border-[#384C69] bg-[#162238] px-4 py-2.5 text-sm font-semibold text-[#C5D2E3] transition hover:text-[#F4F7FC]"
          >
            Compare plans
          </Link>
        </div>
      </section>

      {/* Session Sign Out */}
      <section className="flex items-center justify-between rounded-2xl border border-[#263449] bg-[#111A2C] p-6">
        <div>
          <h2 className="text-base font-bold text-[#F4F7FC]">Session</h2>
          <p className="text-xs text-[#9BAAC0]">Sign out of your account on this device.</p>
        </div>
        <form action={logoutAction}>
          <button
            type="submit"
            className="cursor-pointer rounded-full border border-[#FF647C]/40 bg-[#FF647C]/10 px-4 py-2 text-xs font-bold text-[#FF647C] transition hover:bg-[#FF647C]/20"
          >
            Sign out
          </button>
        </form>
      </section>
    </div>
  );
}
