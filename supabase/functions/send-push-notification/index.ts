import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

type NotificationRecord = {
  id?: string;
  user_id?: string;
  actor_id?: string | null;
  type?: string;
  post_id?: string | null;
  comment_id?: string | null;
};

type WebhookPayload = {
  type?: string;
  schema?: string;
  table?: string;
  record?: NotificationRecord;
};

const allowedTypes = new Set(["like", "comment", "follow", "mention", "message", "story"]);

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function hasServiceRoleBearer(request: Request): boolean {
  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  try {
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const claims = JSON.parse(atob(padded)) as { role?: string };
    return claims.role === "service_role";
  } catch {
    return false;
  }
}

function localizedMessage(type: string, locale: string, actor: string) {
  const copy: Record<string, Record<string, string>> = {
    like: {
      uz: `${actor} postingizni yoqtirdi`,
      en: `${actor} liked your post`,
      ru: `${actor} оценил(а) вашу публикацию`,
    },
    comment: {
      uz: `${actor} postingizga izoh qoldirdi`,
      en: `${actor} commented on your post`,
      ru: `${actor} прокомментировал(а) вашу публикацию`,
    },
    follow: {
      uz: `${actor} sizga obuna bo‘ldi`,
      en: `${actor} started following you`,
      ru: `${actor} подписался(ась) на вас`,
    },
    mention: {
      uz: `${actor} sizni eslatdi`,
      en: `${actor} mentioned you`,
      ru: `${actor} упомянул(а) вас`,
    },
    message: {
      uz: `${actor} sizga xabar yubordi`,
      en: `${actor} sent you a message`,
      ru: `${actor} отправил(а) вам сообщение`,
    },
    story: {
      uz: `${actor} yangi hikoya joyladi`,
      en: `${actor} added a new story`,
      ru: `${actor} добавил(а) новую историю`,
    },
  };

  return copy[type]?.[locale] ?? copy[type]?.uz ?? "You have a new LUMO notification.";
}

function localizedTitle(type: string, locale: string) {
  if (type === "message") {
    return locale === "ru" ? "Новое сообщение" : locale === "en" ? "New message" : "Yangi xabar";
  }
  if (type === "follow") {
    return locale === "ru" ? "Новый подписчик" : locale === "en" ? "New follower" : "Yangi obunachi";
  }
  return locale === "ru" ? "Новое событие" : locale === "en" ? "New activity" : "Yangi faollik";
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok");
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  // The database trigger sends the legacy service-role JWT from Supabase Vault.
  // The platform also validates its signature because verify_jwt is enabled.
  if (!hasServiceRoleBearer(request)) {
    return json({ error: "Forbidden." }, 403);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[send-push-notification] Supabase server credentials are unavailable.");
    return json({ error: "Push service is not configured." }, 500);
  }

  let payload: WebhookPayload;
  try {
    payload = await request.json() as WebhookPayload;
  } catch {
    return json({ error: "Invalid JSON payload." }, 400);
  }

  if (payload.type !== "INSERT" || payload.schema !== "public" || payload.table !== "notifications") {
    return json({ skipped: true, reason: "Unsupported database event." });
  }

  const notification = payload.record;
  const userId = notification?.user_id;
  const type = notification?.type ?? "";
  if (!userId || !notification?.id || !allowedTypes.has(type)) {
    return json({ skipped: true, reason: "Incomplete or unsupported notification." });
  }
  if (notification.actor_id && notification.actor_id === userId) {
    return json({ skipped: true, reason: "Self notifications are not sent." });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const [{ data: targets, error: tokenError }, actorResult] = await Promise.all([
    admin
      .from("user_push_tokens")
      .select("expo_push_token, locale")
      .eq("user_id", userId),
    notification.actor_id
      ? admin.from("profiles").select("username").eq("id", notification.actor_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (tokenError) {
    console.error("[send-push-notification] Could not load recipient tokens:", tokenError.message);
    return json({ error: "Could not load notification recipients." }, 500);
  }

  const actorName = actorResult.data?.username ? `@${actorResult.data.username}` : "LUMO";
  const validTargets = (targets ?? []).filter((target) =>
    /^Expo(nent)?PushToken\[[^\]]+\]$/.test(target.expo_push_token)
  );

  if (validTargets.length === 0) return json({ sent: 0, skipped: "No registered devices." });

  const route = type === "message"
    ? "/(tabs)/messages"
    : notification.post_id && ["like", "comment", "mention"].includes(type)
    ? `/post/${notification.post_id}`
    : notification.actor_id
    ? `/user/${notification.actor_id}`
    : "/(tabs)";

  const messages = validTargets.map((target) => {
    const locale = ["uz", "en", "ru"].includes(target.locale) ? target.locale : "uz";
    return {
      to: target.expo_push_token,
      title: `LUMO · ${localizedTitle(type, locale)}`,
      body: localizedMessage(type, locale, actorName),
      sound: "default",
      priority: type === "message" ? "high" : "default",
      channelId: "default",
      data: {
        notificationId: notification.id,
        type,
        actorId: notification.actor_id ?? null,
        postId: notification.post_id ?? null,
        commentId: notification.comment_id ?? null,
        route,
      },
    };
  });

  let ticketPayload: { data?: Array<{ status?: string; details?: { error?: string }; message?: string }> };
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });
    ticketPayload = await response.json();
    if (!response.ok) {
      console.error("[send-push-notification] Expo push service rejected the request:", response.status);
      return json({ error: "Push provider rejected the request." }, 502);
    }
  } catch (error) {
    console.error("[send-push-notification] Expo push request failed:", error);
    return json({ error: "Could not reach the push provider." }, 502);
  }

  const tickets = ticketPayload.data ?? [];
  const staleTokens = tickets.flatMap((ticket, index) =>
    ticket.status === "error" && ticket.details?.error === "DeviceNotRegistered"
      ? [validTargets[index]?.expo_push_token].filter(Boolean)
      : []
  );

  if (staleTokens.length > 0) {
    await admin.from("user_push_tokens").delete().in("expo_push_token", staleTokens);
  }

  const sent = tickets.filter((ticket) => ticket.status === "ok").length;
  const failed = tickets.length - sent;
  if (failed > 0) {
    console.warn("[send-push-notification] Expo returned failed push tickets:", failed);
  }

  return json({ sent, failed, removedStaleTokens: staleTokens.length });
});
