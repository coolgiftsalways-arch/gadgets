// Meta Conversions API: tells Meta about every real order straight from this
// server, so Purchases are counted even when the browser pixel is blocked
// (ad blockers, iPhones, shoppers who pay on Razorpay and close the tab).
//
// The browser pixel sends the same Purchase with eventID "purchase_<order number>"
// (OrderSuccess.jsx). Sending the same event_id here lets Meta count each order once.
//
// Needs META_PIXEL_ID and META_CAPI_TOKEN in backend/.env. Without them this does nothing.
import crypto from "node:crypto";
import Order from "../models/Order.js";
import { env } from "../config/env.js";

export const isMetaCapiConfigured = () => Boolean(env.meta.pixelId && env.meta.capiToken);

// Meta wants personal details lower-cased, trimmed and SHA-256 hashed (never sent in plain text).
const hash = (value) => {
  const clean = String(value || "").trim().toLowerCase();
  return clean ? crypto.createHash("sha256").update(clean).digest("hex") : undefined;
};
const hashLettersOnly = (value) => hash(String(value || "").toLowerCase().replace(/[^a-z\u0900-\u097f]/g, ""));

// Only the fields that are filled in.
const compact = (object) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== ""));

export function purchaseEvent(order) {
  const items = order.items || [];
  const placedAt = order.placedAt || order.createdAt || new Date();
  const tracking = order.tracking || {};
  const address = order.shippingAddress || {};
  const phone = String(order.customer?.phone || "").replace(/\D/g, "");

  return {
    event_name: "Purchase",
    event_time: Math.floor(new Date(placedAt).getTime() / 1000),
    event_id: `purchase_${order.orderNumber}`, // same as the browser pixel, so Meta de-duplicates
    action_source: "website",
    event_source_url: tracking.pageUrl || (order.links?.site ? `${order.links.site}/checkout` : undefined),
    user_data: compact({
      ph: phone ? [hash(`91${phone.slice(-10)}`)] : undefined,
      em: order.customer?.email ? [hash(order.customer.email)] : undefined,
      fn: order.customer?.firstName ? [hashLettersOnly(order.customer.firstName)] : undefined,
      ln: order.customer?.lastName ? [hashLettersOnly(order.customer.lastName)] : undefined,
      ct: address.city ? [hashLettersOnly(address.city)] : undefined,
      st: address.state ? [hashLettersOnly(address.state)] : undefined,
      zp: address.pincode ? [hash(address.pincode)] : undefined,
      country: [hash("in")],
      external_id: phone ? [hash(phone.slice(-10))] : undefined,
      client_ip_address: tracking.ip || undefined,
      client_user_agent: tracking.userAgent || undefined,
      fbp: tracking.fbp || undefined,
      fbc: tracking.fbc || undefined,
    }),
    custom_data: {
      currency: "INR",
      value: Number(order.total) || 0,
      order_id: order.orderNumber,
      content_type: "product",
      content_ids: items.map((item) => String(item.slug)),
      contents: items.map((item) => ({
        id: String(item.slug),
        quantity: Number(item.quantity) || 1,
        item_price: Number(item.price) || 0,
      })),
      num_items: items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0),
    },
  };
}

// Sends the Purchase for one order, once. Safe to call more than once.
export async function sendPurchaseToMeta(orderId) {
  if (!isMetaCapiConfigured()) return { skipped: true };

  // Claim the order first so two callers can't both send it.
  const order = await Order.findOneAndUpdate(
    { _id: orderId, "tracking.capiSentAt": { $exists: false }, "tracking.capiClaimedAt": { $exists: false } },
    { $set: { "tracking.capiClaimedAt": new Date() } },
    { new: true },
  ).lean();
  if (!order) return { skipped: true };

  const { pixelId, capiToken, testEventCode, graphUrl, apiVersion } = env.meta;
  const body = {
    data: [purchaseEvent(order)],
    ...(testEventCode ? { test_event_code: testEventCode } : {}),
  };

  try {
    const response = await fetch(`${graphUrl}/${apiVersion}/${encodeURIComponent(pixelId)}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${capiToken}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error?.message || `Meta answered ${response.status}`);

    await Order.updateOne(
      { _id: orderId },
      { $set: { "tracking.capiSentAt": new Date() }, $unset: { "tracking.capiError": "" } },
    );
    return { sent: true, received: result.events_received };
  } catch (error) {
    // Let a later call try again, and keep the reason for the admin.
    await Order.updateOne(
      { _id: orderId },
      { $set: { "tracking.capiError": String(error.message).slice(0, 300) }, $unset: { "tracking.capiClaimedAt": "" } },
    );
    throw error;
  }
}
