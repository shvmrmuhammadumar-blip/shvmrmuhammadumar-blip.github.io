import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

type RewardType = "coins" | "gift" | "combo";

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function env(name: string, fallback = "") {
  return (Deno.env.get(name) ?? fallback).trim();
}

function keyFromObject(name: string, keyName: string) {
  try {
    return String(JSON.parse(env(name, "{}"))[keyName] ?? "");
  } catch {
    return "";
  }
}

function publishableKey() {
  return env("SUPABASE_ANON_KEY") ||
    env("SUPABASE_PUBLISHABLE_KEY") ||
    keyFromObject("SUPABASE_PUBLISHABLE_KEYS", "default");
}

function secretKey() {
  return env("SUPABASE_SERVICE_ROLE_KEY") ||
    env("SUPABASE_SECRET_KEY") ||
    keyFromObject("SUPABASE_SECRET_KEYS", "default");
}

function createSecretCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = crypto.getRandomValues(new Uint8Array(20));
  const token = Array.from(random, (byte) => alphabet[byte & 31]).join("");
  const groups = token.match(/.{1,5}/g) ?? [];
  return {
    token,
    code: `LUMO-${groups.join("-")}`,
    hint: `LUMO-•••••-•••••-•••••-${token.slice(-4)}`,
  };
}

async function hashSecretCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function authorize(req: Request) {
  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return { error: "Authentication required.", status: 401 as const };

  const url = env("SUPABASE_URL");
  const publishable = publishableKey();
  const secret = secretKey();
  if (!url || !publishable || !secret) {
    return { error: "Secret Code service is not configured.", status: 503 as const };
  }

  const userClient = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData.user) {
    return { error: "Your session is not valid.", status: 401 as const };
  }

  const admin = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: roleRows, error: roleError } = await admin
    .from("platform_roles")
    .select("role")
    .eq("user_id", userData.user.id);

  if (roleError) {
    return { error: "Staff permissions could not be verified.", status: 503 as const };
  }

  const roles = (roleRows ?? []).map((row: { role: string }) => row.role);
  if (!roles.some((role: string) => ["owner", "developer", "admin"].includes(role))) {
    return { error: "Only LUMO Owner, Developer or Admin can manage Secret Codes.", status: 403 as const };
  }

  return { admin, user: userData.user };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const auth = await authorize(req);
    if ("error" in auth) return json({ error: auth.error }, auth.status);

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body.action !== "string") {
      return json({ error: "Invalid Secret Code request." }, 400);
    }

    if (body.action === "list") {
      const [codesResult, redemptionsResult, statsResult] = await Promise.all([
        auth.admin
          .from("lumo_secret_codes")
          .select("id, name, code_hint, reward_type, coin_amount, gift_id, max_redemptions, redemption_count, expires_at, is_active, revoked_at, created_at, created_by")
          .order("created_at", { ascending: false })
          .limit(100),
        auth.admin
          .from("lumo_secret_code_redemptions")
          .select("id, secret_code_id, user_id, reward_type, coins_awarded, gift_id, redeemed_at")
          .order("redeemed_at", { ascending: false })
          .limit(50),
        auth.admin.rpc("get_lumo_secret_code_stats"),
      ]);

      if (codesResult.error || redemptionsResult.error || statsResult.error) {
        return json({ error: "Secret Code analytics could not be loaded." }, 500);
      }

      const codes = codesResult.data ?? [];
      const redemptions = redemptionsResult.data ?? [];
      const relatedUserIds = [...new Set([
        ...codes.map((code: { created_by: string | null }) => code.created_by).filter(Boolean),
        ...redemptions.map((item: { user_id: string }) => item.user_id),
      ])] as string[];

      let people: Array<{ id: string; username: string; full_name: string | null }> = [];
      if (relatedUserIds.length) {
        const { data: peopleData, error: peopleError } = await auth.admin
          .from("profiles")
          .select("id, username, full_name")
          .in("id", relatedUserIds);
        if (peopleError) return json({ error: "Secret Code member history could not be loaded." }, 500);
        people = (peopleData ?? []) as typeof people;
      }

      const peopleById = new Map<string, { id: string; username: string; full_name: string | null }>(people.map((person) => [person.id, person] as const));
      const codesById = new Map<string, { id: string; code_hint: string }>(codes.map((code: { id: string; code_hint: string }) => [code.id, code] as const));

      return json({
        success: true,
        codes: codes.map((code: { created_by: string | null }) => ({
          ...code,
          created_by_username: code.created_by ? peopleById.get(code.created_by)?.username ?? null : null,
        })),
        redemptions: redemptions.map((item: { user_id: string; secret_code_id: string }) => ({
          ...item,
          code_hint: codesById.get(item.secret_code_id)?.code_hint ?? "LUMO Secret Code",
          username: peopleById.get(item.user_id)?.username ?? null,
          full_name: peopleById.get(item.user_id)?.full_name ?? null,
        })),
        stats: statsResult.data ?? {
          total_codes: codes.length,
          active_codes: 0,
          total_redemptions: codes.reduce((sum: number, code: { redemption_count: number }) => sum + Number(code.redemption_count ?? 0), 0),
          total_coins_awarded: 0,
          total_gifts_awarded: 0,
        },
      });
    }

    if (body.action === "revoke") {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
        return json({ error: "Select a valid Secret Code." }, 400);
      }

      const { data, error } = await auth.admin
        .from("lumo_secret_codes")
        .update({
          is_active: false,
          revoked_at: new Date().toISOString(),
          revoked_by: auth.user.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("is_active", true)
        .select("id")
        .maybeSingle();

      if (error) return json({ error: "Secret Code could not be revoked." }, 500);
      if (!data) return json({ error: "This code is already inactive or does not exist." }, 404);
      return json({ success: true, id: data.id });
    }

    if (body.action === "delete") {
      const id = typeof body.id === "string" ? body.id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
        return json({ error: "Select a valid Secret Code." }, 400);
      }

      const { data: code, error: codeError } = await auth.admin
        .from("lumo_secret_codes")
        .select("id, is_active, revoked_at, expires_at, max_redemptions, redemption_count")
        .eq("id", id)
        .maybeSingle();

      if (codeError) return json({ error: "Secret Code could not be loaded for deletion." }, 500);
      if (!code) return json({ error: "This Secret Code no longer exists." }, 404);

      const wasActive = Boolean(
        code.is_active &&
        !code.revoked_at &&
        (!code.expires_at || new Date(code.expires_at).getTime() > Date.now()) &&
        (code.max_redemptions === null || code.redemption_count < code.max_redemptions)
      );

      // Lock the code row and disable it before checking history, so a concurrent
      // redemption cannot slip in while an unused code is being permanently deleted.
      if (code.is_active) {
        const { error: deactivateError } = await auth.admin
          .from("lumo_secret_codes")
          .update({
            is_active: false,
            revoked_at: new Date().toISOString(),
            revoked_by: auth.user.id,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id)
          .eq("is_active", true);

        if (deactivateError) {
          return json({ error: "Secret Code could not be disabled before deletion." }, 500);
        }
      }

      const { count: redemptionRows, error: historyError } = await auth.admin
        .from("lumo_secret_code_redemptions")
        .select("id", { count: "exact", head: true })
        .eq("secret_code_id", id);

      if (historyError) {
        return json({ error: "Secret Code redemption history could not be verified." }, 500);
      }

      if (Number(code.redemption_count ?? 0) > 0 || Number(redemptionRows ?? 0) > 0) {
        return json({
          success: false,
          code_revoked: true,
          was_active: wasActive,
          error: "This code has redemption history. It was revoked, but its record is kept to preserve the reward history.",
        });
      }

      const { data: deleted, error: deleteError } = await auth.admin
        .from("lumo_secret_codes")
        .delete()
        .eq("id", id)
        .eq("redemption_count", 0)
        .select("id")
        .maybeSingle();

      if (deleteError) {
        return json({
          success: false,
          code_revoked: true,
          was_active: wasActive,
          error: "The code could not be permanently deleted. It has been disabled and its history was preserved.",
        });
      }
      if (!deleted) {
        return json({
          success: false,
          code_revoked: true,
          was_active: wasActive,
          error: "The code was not deleted because it changed or has redemption history. It has been disabled.",
        });
      }

      return json({ success: true, id: deleted.id, was_active: wasActive });
    }

    if (body.action !== "create") {
      return json({ error: "Unknown Secret Code action." }, 400);
    }

    const codeName = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
    if (codeName.length < 2 || codeName.length > 80) {
      return json({ error: "Enter a code name between 2 and 80 characters." }, 400);
    }

    const rewardType = body.reward_type as RewardType;
    if (!["coins", "gift", "combo"].includes(rewardType)) {
      return json({ error: "Choose a valid reward type." }, 400);
    }

    const rawCoinAmount = Number(body.coin_amount ?? 0);
    const coinAmount = Number.isSafeInteger(rawCoinAmount) ? rawCoinAmount : -1;
    const giftId = typeof body.gift_id === "string" ? body.gift_id : null;
    const validGiftId = giftId && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(giftId);
    if (
      (rewardType === "coins" && (coinAmount <= 0 || validGiftId)) ||
      (rewardType === "gift" && (coinAmount !== 0 || !validGiftId)) ||
      (rewardType === "combo" && (coinAmount <= 0 || !validGiftId)) ||
      coinAmount > 100_000_000
    ) {
      return json({ error: "Coin amount or Gift selection does not match this reward type." }, 400);
    }

    // Secret Codes are unlimited globally; the database enforces one redemption per account.
    const maxRedemptions: number | null = null;

    let expiresAt: string | null = null;
    if (body.valid_for_days !== null && body.valid_for_days !== undefined && body.valid_for_days !== 0) {
      const days = Number(body.valid_for_days);
      if (!Number.isSafeInteger(days) || days < 1 || days > 365) {
        return json({ error: "Validity must be 1–365 days or unlimited." }, 400);
      }
      expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    }

    if (validGiftId) {
      const { data: gift, error: giftError } = await auth.admin
        .from("gift_catalog")
        .select("id, is_published")
        .eq("id", giftId)
        .maybeSingle();
      if (giftError || !gift || !gift.is_published) {
        return json({ error: "Select a published Gift from the LUMO Store." }, 400);
      }
    }

    const generated = createSecretCode();
    const { data: created, error: createError } = await auth.admin
      .from("lumo_secret_codes")
      .insert({
        name: codeName,
        code_hash: await hashSecretCode(generated.token),
        code_hint: generated.hint,
        reward_type: rewardType,
        coin_amount: coinAmount,
        gift_id: validGiftId ? giftId : null,
        max_redemptions: maxRedemptions,
        expires_at: expiresAt,
        created_by: auth.user.id,
      })
      .select("id, name, code_hint, reward_type, coin_amount, gift_id, max_redemptions, redemption_count, expires_at, is_active, created_at")
      .single();

    if (createError || !created) {
      return json({ error: "Secret Code could not be created. Retry once if no code was displayed." }, 500);
    }

    // The plaintext code is stored for staff visibility and returned to the authorized manager.
    return json({ success: true, code: generated.code, secretCode: created });
  } catch {
    return json({ error: "Unexpected Secret Code service error." }, 500);
  }
});
