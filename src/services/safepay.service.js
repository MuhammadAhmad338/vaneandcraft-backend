/**
 * Safepay integration (https://getsafepay.com).
 *
 * Flow:
 *  1. createCheckout() creates a Safepay tracker for the order total and returns a hosted-checkout URL.
 *  2. The customer pays on Safepay and is redirected back to the storefront.
 *  3. Safepay calls our webhook. ONLY a webhook with a valid HMAC signature, matching tracker and
 *     matching amount marks the order as paid. The browser redirect alone never does.
 *
 * Endpoints and payload shapes follow Safepay's public "Express Checkout" docs. Confirm them against your
 * merchant dashboard docs before going live; everything Safepay-specific is isolated in this file.
 */
import crypto from "node:crypto";
import { env, safepayEnabled } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

const BASE = {
  sandbox: "https://sandbox.api.getsafepay.com",
  production: "https://api.getsafepay.com",
};

export function safepayBaseUrl() {
  return BASE[env.SAFEPAY_ENV];
}

export async function createSafepayTracker(amount) {
  if (!safepayEnabled) throw new ApiError(503, "Online payment is not configured yet. Please choose Cash on Delivery.");
  const res = await fetch(`${safepayBaseUrl()}/order/v1/init`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client: env.SAFEPAY_API_KEY,
      amount,
      currency: "PKR",
      environment: env.SAFEPAY_ENV,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.data?.token) {
    console.error("Safepay init failed", res.status, json);
    throw new ApiError(502, "Could not start online payment. Please try again or choose Cash on Delivery.");
  }
  return json.data.token;
}

export function buildCheckoutUrl(opts) {
  const params = new URLSearchParams({
    env: env.SAFEPAY_ENV,
    beacon: opts.tracker,
    source: "custom",
    order_id: opts.orderNumber,
    redirect_url: opts.redirectUrl,
    cancel_url: opts.cancelUrl,
  });
  return `${safepayBaseUrl()}/components?${params.toString()}`;
}

function safeEqualHex(a, b) {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && ab.length > 0 && crypto.timingSafeEqual(ab, bb);
}

/**
 * Verifies the `X-SFPY-SIGNATURE` header: HMAC-SHA512 with the webhook secret.
 * Safepay signs the `data` object; we also accept a signature over the raw body.
 */
export function verifyWebhookSignature(rawBody, parsed, signature) {
  if (!env.SAFEPAY_WEBHOOK_SECRET || !signature) return false;
  const candidates = [];
  if (rawBody?.length) candidates.push(rawBody.toString("utf8"));
  const data = parsed?.data;
  if (data !== undefined) candidates.push(JSON.stringify(data));
  return candidates.some((payload) =>
    safeEqualHex(crypto.createHmac("sha512", env.SAFEPAY_WEBHOOK_SECRET).update(payload).digest("hex"), signature),
  );
}

/** Verifies the `sig` Safepay appends on redirect: HMAC-SHA256(tracker, secret key). */
export function verifyRedirectSignature(tracker, sig) {
  if (!env.SAFEPAY_SECRET_KEY) return false;
  const expected = crypto.createHmac("sha256", env.SAFEPAY_SECRET_KEY).update(tracker).digest("hex");
  return safeEqualHex(expected, sig);
}
