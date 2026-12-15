import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type SupportRequest = {
  id: number;
  user_id: string;
  category: string;
  subject: string;
  message: string;
  status: string;
  telegram_status: string;
  telegram_message_id: number | null;
  created_at: string;
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getServerKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return keys.default || Object.values(keys)[0] || "";
  } catch {
    return "";
  }
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char] ?? char));
}

function categoryLabel(category: string) {
  const labels: Record<string, string> = {
    account: "Account & profile",
    technical: "Technical issue",
    payments: "Payments & LUMO Coins",
    safety: "Safety report",
    feedback: "Feedback & ideas",
    other: "Other",
  };
  return labels[category] || "Other";
}

async function telegram(token: string, method: string, payload: Record<string, unknown>) {
  const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(String(result.description || "Telegram request failed.").slice(0, 300));
  }
  return result.result as Record<string, unknown>;
}

async function sendSupportRequest(
  admin: any,
  request: SupportRequest,
  botToken: string,
  chatId: string,
) {
  const { data: profile } = await admin
    .from("profiles")
    .select("username, full_name")
    .eq("id", request.user_id)
    .maybeSingle();

  const created = new Date(request.created_at).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Tashkent",
  }) + " (Tashkent)";

  const lines = [
    "🆘 <b>LUMO SUPPORT #" + request.id + "</b>",
    "",
    "<b>Category:</b> " + escapeHtml(categoryLabel(request.category)),
    "<b>Subject:</b> " + escapeHtml(request.subject.trim() || "—"),
    "",
    "<b>MESSAGE</b>",
    escapeHtml(request.message.slice(0, 3000)),
    "",
    "<b>ACCOUNT</b>",
    "<b>Name:</b> " + escapeHtml(profile?.full_name || "—"),
    "<b>Username:</b> " + (profile?.username ? "@" + escapeHtml(profile.username) : "—"),
    "<b>Account ID:</b> <code>" + escapeHtml(request.user_id) + "</code>",
    "",
    "<b>TIME:</b> " + escapeHtml(created),
  ];

  const sent = await telegram(botToken, "sendMessage", {
    chat_id: chatId,
    text: lines.join("\n"),
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });

  return Number(sent.message_id || 0);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return json({ error: "Sign in to contact LUMO support." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serverKey = getServerKey();
  if (!supabaseUrl || !serverKey) {
    return json({ error: "Support service is not configured." }, 500);
  }

  const admin = createClient(supabaseUrl, serverKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: authData, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !authData.user) {
    return json({ error: "Your session is invalid. Please sign in again." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const action = String(body.action || "");
  const userId = authData.user.id;
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID") || "";

  if (action === "submit") {
    const category = String(body.category || "other");
    const subject = String(body.subject || "").trim().slice(0, 100);
    const message = String(body.message || "").trim();

    if (!["account", "technical", "payments", "safety", "feedback", "other"].includes(category)) {
      return json({ error: "Choose a valid support category." }, 400);
    }
    if (message.length < 10 || message.length > 3000) {
      return json({ error: "Describe your question in 10 to 3000 characters." }, 400);
    }

    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count, error: countError } = await admin
      .from("lumo_support_requests")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", since);
    if (countError) return json({ error: "Could not verify the support request limit." }, 500);
    if ((count || 0) >= 4) {
      return json({ error: "You have sent several requests recently. Please try again in a few minutes." }, 429);
    }

    const { data: request, error: insertError } = await admin
      .from("lumo_support_requests")
      .insert({
        user_id: userId,
        category,
        subject,
        message,
        status: "new",
        telegram_status: botToken && chatId ? "pending" : "not_configured",
      })
      .select("id, user_id, category, subject, message, status, telegram_status, telegram_message_id, created_at")
      .single();

    if (insertError || !request) {
      return json({ error: "Could not save your support request. Please try again." }, 500);
    }

    let telegramStatus = "not_configured";
    let telegramError: string | null = null;
    let telegramMessageId: number | null = null;

    if (botToken && chatId) {
      try {
        telegramMessageId = await sendSupportRequest(admin, request as SupportRequest, botToken, chatId);
        telegramStatus = "sent";
      } catch (error) {
        telegramStatus = "failed";
        telegramError = (error instanceof Error ? error.message : "Telegram delivery failed.").slice(0, 500);
      }

      const { error: updateError } = await admin
        .from("lumo_support_requests")
        .update({
          telegram_status: telegramStatus,
          telegram_message_id: telegramMessageId,
          telegram_error: telegramError,
          updated_at: new Date().toISOString(),
        })
        .eq("id", request.id);
      if (updateError && telegramStatus === "sent") {
        return json({
          success: true,
          telegramStatus: "sent",
          request,
          warning: "The Telegram message was sent, but the delivery receipt could not be saved.",
        }, 201);
      }
    }

    return json({
      success: true,
      telegramStatus,
      request: { ...request, telegram_status: telegramStatus, telegram_message_id: telegramMessageId },
    }, 201);
  }

  const requestId = Number(body.requestId);
  if (!Number.isSafeInteger(requestId) || requestId <= 0) {
    return json({ error: "Invalid support request." }, 400);
  }

  const { data: request, error: readError } = await admin
    .from("lumo_support_requests")
    .select("id, user_id, category, subject, message, status, telegram_status, telegram_message_id, created_at")
    .eq("id", requestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (readError) return json({ error: "Could not load this support request." }, 500);
  if (!request) return json({ error: "This support request was not found." }, 404);

  if (action === "retry") {
    if (request.telegram_status === "sent" && request.telegram_message_id) {
      return json({ success: true, telegramStatus: "sent", message: "This request was already delivered." });
    }
    if (!botToken || !chatId) {
      return json({ error: "Telegram support delivery is not configured." }, 409);
    }

    const { error: pendingError } = await admin
      .from("lumo_support_requests")
      .update({ telegram_status: "pending", telegram_error: null, updated_at: new Date().toISOString() })
      .eq("id", requestId)
      .eq("user_id", userId);
    if (pendingError) return json({ error: "Could not prepare the retry." }, 500);

    try {
      const messageId = await sendSupportRequest(admin, request as SupportRequest, botToken, chatId);
      const { error: updateError } = await admin
        .from("lumo_support_requests")
        .update({
          telegram_status: "sent",
          telegram_message_id: messageId,
          telegram_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", requestId)
        .eq("user_id", userId);
      if (updateError) return json({ error: "Telegram received the request, but its delivery status could not be saved." }, 500);
      return json({ success: true, telegramStatus: "sent" });
    } catch (error) {
      const reason = (error instanceof Error ? error.message : "Telegram delivery failed.").slice(0, 500);
      await admin
        .from("lumo_support_requests")
        .update({ telegram_status: "failed", telegram_error: reason, updated_at: new Date().toISOString() })
        .eq("id", requestId)
        .eq("user_id", userId);
      return json({ error: "Telegram could not receive this request. Please retry." }, 502);
    }
  }

  if (action === "delete") {
    const { error: deleteError } = await admin
      .from("lumo_support_requests")
      .delete()
      .eq("id", requestId)
      .eq("user_id", userId);
    if (deleteError) return json({ error: "Could not delete this support request." }, 500);

    let telegramMessageRemoved = false;
    if (request.telegram_message_id && botToken && chatId) {
      try {
        await telegram(botToken, "deleteMessage", {
          chat_id: chatId,
          message_id: request.telegram_message_id,
        });
        telegramMessageRemoved = true;
      } catch {
        telegramMessageRemoved = false;
      }
    }

    return json({ success: true, telegramMessageRemoved });
  }

  return json({ error: "Unknown support action." }, 400);
});
