import { NextResponse } from 'next/server';
import {
  mapLemonSqueezyStatus,
  verifyLemonSqueezySignature,
} from '@/lib/lemonsqueezy';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const HANDLED_EVENTS = new Set([
  'subscription_created',
  'subscription_updated',
  'subscription_cancelled',
  'subscription_expired',
]);

interface LemonSqueezyWebhookPayload {
  meta?: {
    event_name?: string;
    custom_data?: {
      user_id?: string;
    };
  };
  data?: {
    id?: string | number;
    attributes?: {
      status?: string;
      customer_id?: string | number;
      urls?: {
        customer_portal?: string;
      };
    };
  };
}

export async function POST(req: Request) {
  const webhookSecret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'Webhook secret not configured.' },
      { status: 500 }
    );
  }

  // Must read exact raw request text before parsing for HMAC SHA-256 verification
  const rawBody = await req.text();
  const signature = req.headers.get('x-signature');

  if (!verifyLemonSqueezySignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
  }

  let payload: LemonSqueezyWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as LemonSqueezyWebhookPayload;
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body.' }, { status: 400 });
  }

  const eventName = payload.meta?.event_name || '';
  if (!HANDLED_EVENTS.has(eventName)) {
    return NextResponse.json({ received: true, ignored: eventName });
  }

  const attrs = payload.data?.attributes;
  const subscriptionId = payload.data?.id ? String(payload.data.id) : null;
  const customerId =
    attrs?.customer_id !== undefined && attrs?.customer_id !== null
      ? String(attrs.customer_id)
      : null;
  const portalUrl = attrs?.urls?.customer_portal || null;
  const nextStatus = mapLemonSqueezyStatus(eventName, attrs?.status);

  const customUserId = payload.meta?.custom_data?.user_id?.trim() || null;

  const admin = createAdminClient();

  const updateFields: Record<string, string | null> = {
    subscription_status: nextStatus,
  };
  if (customerId) updateFields.lemonsqueezy_customer_id = customerId;
  if (subscriptionId) updateFields.lemonsqueezy_subscription_id = subscriptionId;
  if (portalUrl) updateFields.customer_portal_url = portalUrl;

  let query = admin.from('profiles').update(updateFields);
  if (customUserId) {
    query = query.eq('id', customUserId);
  } else if (subscriptionId) {
    query = query.eq('lemonsqueezy_subscription_id', subscriptionId);
  } else {
    return NextResponse.json(
      { error: 'Missing user_id and subscription id in webhook payload.' },
      { status: 400 }
    );
  }

  const { error } = await query;
  if (error) {
    return NextResponse.json(
      { error: `Failed to update profile: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({
    received: true,
    event: eventName,
    subscription_status: nextStatus,
  });
}
