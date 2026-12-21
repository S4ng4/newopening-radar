import { redirect } from 'next/navigation';
import { DashboardWorkspace } from '@/components/DashboardWorkspace';
import { PaywallBanner } from '@/components/PaywallBanner';
import { fetchRadarOpenings } from '@/lib/radar/feeds';
import { createClient, hasSupabaseEnv } from '@/lib/supabase/server';
import type {
  Profile,
  SavedPlace,
  SavedRadar,
  SubscriptionStatus,
} from '@/types/database';

export const dynamic = 'force-dynamic';

const FREE_PREVIEW_LIMIT = 5;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  if (!hasSupabaseEnv()) {
    redirect('/login');
  }

  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?next=/dashboard');
  }

  // Parallel server-side queries protected by Supabase RLS + live US feed fetch
  const [profileRes, radarsRes, placesRes, feedRes] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single<Profile>(),
    supabase
      .from('saved_radars')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('saved_places')
      .select('*')
      .order('created_at', { ascending: false }),
    fetchRadarOpenings(),
  ]);

  const status: SubscriptionStatus =
    (profileRes.data?.subscription_status as SubscriptionStatus) || 'free';
  const isPro = status === 'active';

  // Server-side paywall enforcement: free/non-active users only receive a limited preview
  const visibleOpenings = isPro
    ? feedRes.openings
    : feedRes.openings.slice(0, FREE_PREVIEW_LIMIT);

  const savedRadars = (radarsRes.data || []) as SavedRadar[];
  const savedPlaces = (placesRes.data || []) as SavedPlace[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#C7F36B]">
            Workspace · {profileRes.data?.full_name || user.email}
          </span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#F4F7FC] sm:text-3xl">
            Pre-Opening Intelligence Dashboard
          </h1>
        </div>
      </div>

      {params.checkout === 'success' && (
        <div
          className="rounded-xl border border-[#42D6A4]/45 bg-[#42D6A4]/15 px-4 py-3 font-mono text-xs text-[#42D6A4]"
          role="status"
        >
          ✓ Checkout completed! Your subscription activates automatically as soon as the Lemon Squeezy webhook arrives (refresh in a few seconds if you still see Preview Mode).
        </div>
      )}

      {!isPro && (
        <PaywallBanner
          status={status}
          shownCount={visibleOpenings.length}
          totalCount={feedRes.openings.length}
        />
      )}

      <DashboardWorkspace
        openings={visibleOpenings}
        savedRadars={savedRadars}
        savedPlaces={savedPlaces}
        isPro={isPro}
        totalAvailable={feedRes.openings.length}
        isLive={feedRes.isLive}
      />
    </div>
  );
}
