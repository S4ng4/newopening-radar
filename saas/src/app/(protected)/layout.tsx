import { redirect } from 'next/navigation';
import { Navbar } from '@/components/Navbar';
import { createClient, hasSupabaseEnv } from '@/lib/supabase/server';
import type { SubscriptionStatus } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!hasSupabaseEnv()) {
    redirect('/login');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('subscription_status')
    .eq('id', user.id)
    .single();

  const status = (profile?.subscription_status as SubscriptionStatus) || 'free';

  return (
    <div className="min-h-dvh flex flex-col">
      <Navbar userEmail={user.email ?? null} subscriptionStatus={status} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}
