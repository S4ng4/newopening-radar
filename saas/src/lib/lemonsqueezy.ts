import crypto from 'node:crypto';
import type { SubscriptionStatus } from '@/types/database';

const LEMONSQUEEZY_API_URL = 'https://api.lemonsqueezy.com/v1';

/**
 * Timing-safe HMAC SHA-256 verification of Lemon Squeezy webhook signatures.
 */
export function verifyLemonSqueezySignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string
): boolean {
  if (!rawBody || !signatureHeader || !webhookSecret) return false;
  const trimmedSig = signatureHeader.trim();
  if (!/^[0-9a-fA-F]{64}$/.test(trimmedSig)) return false;

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(trimmedSig, 'hex');
  if (expectedBuf.length !== providedBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Map Lemon Squeezy webhook event + subscription status to our canonical DB enum.
 */
export function mapLemonSqueezyStatus(
  eventName: string,
  rawStatus?: string | null
): SubscriptionStatus {
  if (eventName === 'subscription_expired') return 'expired';
  if (eventName === 'subscription_cancelled') return 'cancelled';

  const normalized = (rawStatus || '').toLowerCase();
  if (normalized === 'active' || normalized === 'on_trial') return 'active';
  if (normalized === 'past_due' || normalized === 'unpaid') return 'past_due';
  if (normalized === 'cancelled') return 'cancelled';
  if (normalized === 'expired') return 'expired';

  return eventName === 'subscription_created' ? 'active' : 'free';
}

export interface CreateCheckoutInput {
  userId: string;
  userEmail: string;
  userName?: string | null;
  redirectUrl: string;
}

export async function createLemonSqueezyCheckout({
  userId,
  userEmail,
  userName,
  redirectUrl,
}: CreateCheckoutInput): Promise<string> {
  const apiKey = process.env.LEMONSQUEEZY_API_KEY;
  const storeId = process.env.LEMONSQUEEZY_STORE_ID;
  const variantId = process.env.LEMONSQUEEZY_VARIANT_ID;

  if (!apiKey || !storeId || !variantId) {
    throw new Error(
      'Missing LEMONSQUEEZY_API_KEY, LEMONSQUEEZY_STORE_ID, or LEMONSQUEEZY_VARIANT_ID.'
    );
  }

  const res = await fetch(`${LEMONSQUEEZY_API_URL}/checkouts`, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      data: {
        type: 'checkouts',
        attributes: {
          checkout_data: {
            email: userEmail,
            name: userName || undefined,
            custom: {
              user_id: userId,
            },
          },
          product_options: {
            redirect_url: redirectUrl,
            receipt_button_text: 'Open Dashboard',
            receipt_link_url: redirectUrl,
          },
        },
        relationships: {
          store: {
            data: { type: 'stores', id: String(storeId) },
          },
          variant: {
            data: { type: 'variants', id: String(variantId) },
          },
        },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Lemon Squeezy checkout failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    data?: { attributes?: { url?: string } };
  };
  const checkoutUrl = json?.data?.attributes?.url;
  if (!checkoutUrl) {
    throw new Error('Lemon Squeezy did not return a checkout URL.');
  }

  return checkoutUrl;
}
