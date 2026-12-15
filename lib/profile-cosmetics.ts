import { supabase } from './supabase';
import type { ProfileFrameSlug } from '../components/ProfileCosmeticFrame';

const cosmeticsDb = supabase as any;

export type ProfileFrame = {
  id: string;
  slug: ProfileFrameSlug;
  title: string;
  description: string;
  coin_price: number;
  frame_type: 'water_flow' | 'fire_flow' | 'horror' | 'spooky' | 'snowfall' | 'shadow_cat' | 'puppy_ears';
};

export type ProfileFrameInventoryItem = {
  id: string;
  created_at: string;
  frame: ProfileFrame;
};

function normalizeFrame(value: any): ProfileFrame | null {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || !['water-flow', 'fire-flow', 'horror', 'spooky', 'snowfall', 'shadow-cat', 'puppy-ears'].includes(row.slug)) return null;
  return {
    id: String(row.id),
    slug: row.slug,
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    coin_price: Math.max(0, Math.floor(Number(row.coin_price) || 0)),
    frame_type: row.frame_type === 'fire_flow' ? 'fire_flow' : row.frame_type === 'horror' ? 'horror' : row.frame_type === 'spooky' ? 'spooky' : row.frame_type === 'snowfall' ? 'snowfall' : row.frame_type === 'shadow_cat' ? 'shadow_cat' : row.frame_type === 'puppy_ears' ? 'puppy_ears' : 'water_flow',
  };
}

export async function getProfileFrameCatalog(): Promise<ProfileFrame[]> {
  const { data, error } = await cosmeticsDb
    .from('profile_frame_catalog')
    .select('id, slug, title, description, coin_price, frame_type')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return (data ?? [])
    .map(normalizeFrame)
    .filter((frame: ProfileFrame | null): frame is ProfileFrame => Boolean(frame));
}

export async function getMyProfileFrameInventory(): Promise<ProfileFrameInventoryItem[]> {
  const { data, error } = await cosmeticsDb
    .from('profile_frame_inventory')
    .select('id, created_at, frame:profile_frame_catalog!profile_frame_inventory_frame_id_fkey(id, slug, title, description, coin_price, frame_type)')
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).flatMap((row: any) => {
    const frame = normalizeFrame(row.frame);
    return frame
      ? [{ id: String(row.id), created_at: String(row.created_at), frame }]
      : [];
  });
}

export async function getEquippedProfileFrames(userIds: string[]): Promise<Record<string, ProfileFrame>> {
  const ids = [...new Set(userIds.filter((id) => typeof id === 'string' && id.trim().length > 0))];
  if (ids.length === 0) return {};

  const { data, error } = await cosmeticsDb
    .from('profile_frame_equipment')
    .select('user_id, frame:profile_frame_catalog!profile_frame_equipment_frame_id_fkey(id, slug, title, description, coin_price, frame_type)')
    .in('user_id', ids);

  if (error) throw error;

  const frames: Record<string, ProfileFrame> = {};
  for (const row of data ?? []) {
    const frame = normalizeFrame(row.frame);
    if (frame && row.user_id) frames[String(row.user_id)] = frame;
  }
  return frames;
}

export async function getEquippedProfileFrame(userId: string): Promise<ProfileFrame | null> {
  if (!userId) return null;
  const frames = await getEquippedProfileFrames([userId]);
  return frames[userId] ?? null;
}

export async function purchaseProfileFrame(
  frameId: string,
  idempotencyKey: string,
): Promise<{ inventory_id: string; coin_balance: number; transaction_id: string }> {
  const { data, error } = await cosmeticsDb.rpc('purchase_profile_frame', {
    p_frame_id: frameId,
    p_idempotency_key: idempotencyKey,
  });

  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.inventory_id || !row?.transaction_id) {
    throw new Error('The frame purchase response was incomplete.');
  }

  return {
    inventory_id: String(row.inventory_id),
    coin_balance: Math.max(0, Math.floor(Number(row.coin_balance) || 0)),
    transaction_id: String(row.transaction_id),
  };
}

export async function setProfileFrameEquipped(frameId: string | null): Promise<void> {
  const { error } = await cosmeticsDb.rpc('set_profile_frame_equipped', {
    p_frame_id: frameId,
  });
  if (error) throw error;
}

export function createProfileFrameRequestKey(): string {
  return `profile-frame-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}
