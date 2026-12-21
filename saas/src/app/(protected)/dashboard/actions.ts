'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { SavedPlaceStatus } from '@/types/database';

const VALID_PLACE_STATUSES = new Set<SavedPlaceStatus>([
  'new',
  'contacted',
  'visited',
  'ignored',
]);

async function requireAuthUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Authentication required.');
  }
  return { supabase, user };
}

export async function createSavedRadarAction(formData: FormData) {
  const { supabase, user } = await requireAuthUser();

  const name = String(formData.get('name') || '').trim();
  const city = String(formData.get('city') || '').trim();
  const category = String(formData.get('category') || '').trim() || null;
  const rawRadius = Number(formData.get('radius_km') || 5);
  const radiusKm = Number.isFinite(rawRadius)
    ? Math.max(1, Math.min(250, Math.round(rawRadius)))
    : 5;
  const alertsEnabled = formData.get('alerts_enabled') === 'on';

  if (!name || !city) {
    return { error: 'Radar name and city are required.' };
  }

  const { error } = await supabase.from('saved_radars').insert({
    user_id: user.id,
    name: name.slice(0, 80),
    city: city.slice(0, 80),
    category: category ? category.slice(0, 80) : null,
    radius_km: radiusKm,
    alerts_enabled: alertsEnabled,
  });

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { ok: true };
}

export async function toggleRadarAlertsAction(
  radarId: string,
  nextEnabled: boolean
) {
  const { supabase, user } = await requireAuthUser();

  const { error } = await supabase
    .from('saved_radars')
    .update({ alerts_enabled: nextEnabled })
    .eq('id', radarId)
    .eq('user_id', user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { ok: true };
}

export async function deleteSavedRadarAction(radarId: string) {
  const { supabase, user } = await requireAuthUser();

  const { error } = await supabase
    .from('saved_radars')
    .delete()
    .eq('id', radarId)
    .eq('user_id', user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { ok: true };
}

export async function savePlaceAction(input: {
  placeExternalId: string;
  placeName: string;
  address: string;
  category: string;
}) {
  const { supabase, user } = await requireAuthUser();

  const { error } = await supabase.from('saved_places').upsert(
    {
      user_id: user.id,
      place_external_id: input.placeExternalId,
      place_name: input.placeName.slice(0, 140),
      address: input.address.slice(0, 200),
      category: input.category.slice(0, 80),
      status: 'new',
    },
    { onConflict: 'user_id,place_external_id', ignoreDuplicates: true }
  );

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { ok: true };
}

export async function updateSavedPlaceAction(
  placeId: string,
  status: SavedPlaceStatus,
  notes: string
) {
  const { supabase, user } = await requireAuthUser();

  if (!VALID_PLACE_STATUSES.has(status)) {
    return { error: 'Invalid place status.' };
  }

  const { error } = await supabase
    .from('saved_places')
    .update({
      status,
      notes: notes.trim().slice(0, 1000) || null,
    })
    .eq('id', placeId)
    .eq('user_id', user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { ok: true };
}

export async function deleteSavedPlaceAction(placeId: string) {
  const { supabase, user } = await requireAuthUser();

  const { error } = await supabase
    .from('saved_places')
    .delete()
    .eq('id', placeId)
    .eq('user_id', user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath('/dashboard');
  return { ok: true };
}
