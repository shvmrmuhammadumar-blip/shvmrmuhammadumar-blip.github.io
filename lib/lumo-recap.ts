export type LumoActivityEvent = {
  event_type: string;
  occurred_at: string;
  metadata?: unknown;
};

export type LumoActivitySession = {
  duration_ms: number;
  started_at: string;
};

export type DailyActivity = {
  date: string;
  events: number;
};

export type LumoWeeklyRecap = {
  shared: number;
  interactions: number;
  messages: number;
  views: number;
  activeDays: number;
  timeOnLumoMs: number;
  totalEvents: number;
  mostActiveDate: string | null;
  daily: DailyActivity[];
};

const SHARED_EVENTS = new Set(['create_post', 'create_story']);
const INTERACTION_EVENTS = new Set(['like', 'comment', 'follow', 'save_post']);
const MESSAGE_EVENTS = new Set([
  'send_message',
  'send_group_message',
  'publish_channel_post',
  'forward',
]);
const VIEW_EVENTS = new Set(['reel_watch', 'post_view', 'story_view']);

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function safeDuration(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function sessionTimeInRange(
  session: LumoActivitySession,
  startMs: number,
  endMs: number,
): number {
  const sessionStart = Date.parse(session.started_at);
  const duration = safeDuration(session.duration_ms);
  if (!Number.isFinite(sessionStart) || duration === 0) return 0;

  const sessionEnd = sessionStart + duration;
  return safeDuration(
    Math.min(sessionEnd, endMs) - Math.max(sessionStart, startMs),
  );
}

/**
 * Ranks no content and invents no metrics: this is a summary of the
 * signed-in user's own persisted activity rows and tracked sessions.
 */
export function buildLumoWeeklyRecap(
  events: readonly LumoActivityEvent[],
  sessions: readonly LumoActivitySession[],
  startDate: Date,
  endDate: Date,
): LumoWeeklyRecap {
  const daily: DailyActivity[] = [];
  const dayIndex = new Map<string, number>();
  const firstDay = new Date(startDate);
  firstDay.setHours(0, 0, 0, 0);
  const lastDay = new Date(endDate);
  lastDay.setHours(0, 0, 0, 0);

  for (
    const cursor = new Date(firstDay);
    cursor.getTime() <= lastDay.getTime();
    cursor.setDate(cursor.getDate() + 1)
  ) {
    const date = localDateKey(cursor);
    dayIndex.set(date, daily.length);
    daily.push({ date, events: 0 });
  }

  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  let shared = 0;
  let interactions = 0;
  let messages = 0;
  let views = 0;
  let totalEvents = 0;

  for (const event of events) {
    const occurredAt = new Date(event.occurred_at);
    const timestamp = occurredAt.getTime();
    if (!Number.isFinite(timestamp) || timestamp < startMs || timestamp > endMs) {
      continue;
    }

    const index = dayIndex.get(localDateKey(occurredAt));
    if (index === undefined) continue;

    daily[index].events += 1;
    totalEvents += 1;
    if (SHARED_EVENTS.has(event.event_type)) shared += 1;
    if (INTERACTION_EVENTS.has(event.event_type)) interactions += 1;
    if (MESSAGE_EVENTS.has(event.event_type)) messages += 1;
    if (VIEW_EVENTS.has(event.event_type)) views += 1;
  }

  const timeOnLumoMs = sessions.reduce(
    (total, session) => total + sessionTimeInRange(session, startMs, endMs),
    0,
  );
  const activeDays = daily.filter((day) => day.events > 0).length;
  const mostActiveDate = daily.reduce<DailyActivity | null>((best, day) => {
    if (day.events === 0) return best;
    if (!best || day.events > best.events) return day;
    return best;
  }, null)?.date ?? null;

  return {
    shared,
    interactions,
    messages,
    views,
    activeDays,
    timeOnLumoMs,
    totalEvents,
    mostActiveDate,
    daily,
  };
}
