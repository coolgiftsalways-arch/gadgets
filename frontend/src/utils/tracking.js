// Shared tracking helpers for the storefront.
//
// GA4 events are pushed to the Google Tag Manager dataLayer (GTM container
// GTM-NKW768KV, loaded in public/gtm-init.js). The GA4 tag must exist inside
// that container. Meta events go to the Meta Pixel.
//
// Privacy: only product IDs, names, prices, quantities and variants are sent.
// Never pass names, phone numbers, emails or addresses to these helpers.
// Tracking must never break the page, so every call is wrapped in try/catch.

const CURRENCY = "INR";

function pushToDataLayer(payload) {
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(payload);
  } catch {
    /* ignore */
  }
}

// Sends one GA4 event. Clears the previous ecommerce object first so items
// from an earlier event are not mixed in.
export function gaEvent(name, params = {}) {
  pushToDataLayer({ ecommerce: null });
  pushToDataLayer({ event: name, ...params });
}

// One GA4 item. Pass plain numbers and strings only.
export function gaItem({ id, name, category, color, size, price, quantity }, index = 0) {
  return {
    item_id: String(id || ""),
    item_name: String(name || ""),
    item_category: String(category || ""),
    item_variant: [color, size].filter(Boolean).join(" / "),
    price: Number(price) || 0,
    quantity: Number(quantity) || 1,
    index,
  };
}

// Sends one Meta Pixel event (a no-op if the pixel has not loaded).
export function fbTrack(name, params = {}, options) {
  try {
    if (typeof window.fbq !== "function") return;
    if (options) window.fbq("track", name, params, options);
    else window.fbq("track", name, params);
  } catch {
    /* ignore */
  }
}

// Only short, uppercase codes such as PRICE_CHANGED are accepted. Anything else
// becomes UNKNOWN, so no message text from the server or the shopper is sent.
const SAFE_CODE = /^[A-Z][A-Z0-9_]{1,39}$/;
const safeCode = (code) => (SAFE_CODE.test(String(code || "")) ? String(code) : "UNKNOWN");

// The error code for a failed request: the server's code, else the HTTP status, else NETWORK.
export function errorCodeOf(error) {
  if (error?.code) return safeCode(error.code);
  if (error?.status) return safeCode(`HTTP_${error.status}`);
  return "NETWORK";
}

// checkout_error: where the checkout failed and why. payment_type is "cod" or "prepaid".
export function trackCheckoutError(stage, code, paymentType = "unknown") {
  gaEvent("checkout_error", {
    checkout_stage: String(stage || "unknown"),
    error_code: safeCode(code),
    payment_type: paymentType,
  });
}

// payment_failed: an online payment (UPI or COD advance) was not completed.
export function trackPaymentFailed(paymentType = "unknown", code = "NOT_PAID") {
  gaEvent("payment_failed", {
    payment_type: paymentType,
    error_code: safeCode(code),
    currency: CURRENCY,
  });
}

export const paymentType = (method) => (method === "cod" ? "cod" : "prepaid");
