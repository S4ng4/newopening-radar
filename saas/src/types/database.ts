export type SubscriptionStatus =
  | 'free'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'expired';

export type SavedPlaceStatus = 'new' | 'contacted' | 'visited' | 'ignored';

export interface Profile {
  id: string;
  full_name: string | null;
  subscription_status: SubscriptionStatus;
  lemonsqueezy_customer_id: string | null;
  lemonsqueezy_subscription_id: string | null;
  customer_portal_url: string | null;
  created_at: string;
}

export interface SavedRadar {
  id: string;
  user_id: string;
  name: string;
  city: string;
  category: string | null;
  radius_km: number;
  alerts_enabled: boolean;
  created_at: string;
}

export interface SavedPlace {
  id: string;
  user_id: string;
  place_external_id: string | null;
  place_name: string;
  address: string | null;
  category: string | null;
  status: SavedPlaceStatus;
  notes: string | null;
  created_at: string;
}

export interface RadarOpening {
  externalId: string;
  businessName: string;
  address: string;
  city: string;
  state: string;
  metro: string;
  category: string;
  stageLabel: string;
  filingDate: string | null;
  leadScore: number;
  scoreTier: 'Hot' | 'Warm' | 'Monitor';
  sourceName: string;
  mapsUrl: string;
}
