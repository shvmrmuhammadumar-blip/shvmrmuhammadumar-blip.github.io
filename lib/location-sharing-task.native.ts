import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { supabase } from './supabase';
import { LOCATION_TASK_NAME } from './location-sharing';

type BackgroundLocationPayload = {
  locations?: Location.LocationObject[];
};

async function saveBackgroundCoordinates(userId: string, location: Location.LocationObject) {
  const { coords } = location;
  const { error } = await supabase.from('user_locations').upsert(
    {
      user_id: userId,
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy_meters: coords.accuracy,
      heading_degrees: coords.heading,
      speed_mps: coords.speed,
    },
    { onConflict: 'user_id' },
  );

  if (error) throw error;
}

TaskManager.defineTask<BackgroundLocationPayload>(
  LOCATION_TASK_NAME,
  async ({ data, error }) => {
    if (error || !data?.locations?.length) return;

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return;

      const { data: sharing } = await supabase
        .from('user_locations')
        .select('sharing_enabled')
        .eq('user_id', userId)
        .maybeSingle();

      if (!sharing?.sharing_enabled) return;

      const latest = data.locations[data.locations.length - 1];
      await saveBackgroundCoordinates(userId, latest);
    } catch {
      // A later location event retries transient network failures.
    }
  },
);

export {};
