import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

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
  return env("SUPABASE_ANON_KEY")
    || env("SUPABASE_PUBLISHABLE_KEY")
    || keyFromObject("SUPABASE_PUBLISHABLE_KEYS", "default");
}

function secretKey() {
  return env("SUPABASE_SERVICE_ROLE_KEY")
    || env("SUPABASE_SECRET_KEY")
    || keyFromObject("SUPABASE_SECRET_KEYS", "default");
}

function readBearerToken(req: Request) {
  const header = (req.headers.get("Authorization") ?? "").trim();
  return header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : header;
}

function normalizeCodeName(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).join(" ").toUpperCase();
}

async function hashSecretCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const token = readBearerToken(req);
    if (!token) return json({ error: "Authentication required." }, 401);

    const url = env("SUPABASE_URL");
    const publishable = publishableKey();
    const secret = secretKey();

    if (!url || !publishable || !secret) {
      console.error("secret_code_service_not_configured", {
        hasUrl: Boolean(url),
        hasPublishableKey: Boolean(publishable),
        hasSecretKey: Boolean(secret),
      });
      return json({ error: "Secret Code service is not configured." }, 503);
    }

    const userClient = createClient(url, publishable, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + token } },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) {
      console.warn("secret_code_auth_failed", {
        message: userError?.message ?? "No authenticated user returned",
        status: userError?.status ?? null,
      });
      return json({ error: "Your session is not valid. Please sign in again." }, 401);
    }

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const entered = typeof body?.code === "string" ? body.code : "";
    const codeName = normalizeCodeName(entered);

    if (!codeName || codeName.length > 80) {
      return json({ success: false, status: "invalid_code" });
    }

    const admin = createClient(url, secret, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const normalizedToken = codeName.replace(/^LUMO-/, "").replace(/-/g, "");
    const tokenHash = await hashSecretCode(normalizedToken);
    let { data, error } = await admin.rpc("redeem_lumo_secret_code", {
      p_user_id: userData.user.id,
      p_code_hash: tokenHash,
    });

    // Support historical hashes of the formatted code before checking legacy
    // campaigns that still store the original plaintext code value.
    if (!error && data?.status === "invalid_code") {
      const displayHash = await hashSecretCode(codeName);
      const displayHashResult = await admin.rpc("redeem_lumo_secret_code", {
        p_user_id: userData.user.id,
        p_code_hash: displayHash,
      });
      data = displayHashResult.data;
      error = displayHashResult.error;
    }

    if (!error && data?.status === "invalid_code") {
      const legacyResult = await admin.rpc("redeem_lumo_secret_code", {
        p_user_id: userData.user.id,
        p_code_hash: codeName,
      });
      data = legacyResult.data;
      error = legacyResult.error;
    }

    if (error) {
      console.error("secret_code_rpc_failed", {
        code: error.code ?? null,
        message: error.message,
        details: error.details ?? null,
        hint: error.hint ?? null,
      });
      return json({
        error: "Could not redeem this code. Try again.",
        code: error.code ?? "RPC_ERROR",
      }, 500);
    }

    return json(data as Record<string, unknown>);
  } catch (error) {
    console.error("secret_code_unexpected_error",
      error instanceof Error
        ? { name: error.name, message: error.message }
        : String(error)
    );
    return json({ error: "Could not redeem this code. Try again." }, 500);
  }
});
