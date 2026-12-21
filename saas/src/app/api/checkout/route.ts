import { NextResponse } from 'next/server';
import { createLemonSqueezyCheckout } from '@/lib/lemonsqueezy';
import { createClient, hasSupabaseEnv } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: 'Supabase environment variables are not configured.' },
      { status: 503 }
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !user.email) {
      return NextResponse.json(
        { error: 'Authentication required to start checkout.' },
        { status: 401 }
      );
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .single();

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') ||
      new URL(request.url).origin;

    const checkoutUrl = await createLemonSqueezyCheckout({
      userId: user.id,
      userEmail: user.email,
      userName: profile?.full_name ?? null,
      redirectUrl: `${origin}/dashboard?checkout=success`,
    });

    return NextResponse.json({ url: checkoutUrl });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to create checkout session.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
