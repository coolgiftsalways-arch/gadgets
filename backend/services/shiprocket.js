// Shiprocket API helper.
// Docs: https://apidocs.shiprocket.in — log in with an API user
// (Shiprocket → Settings → API → Configure → Create an API user; it must NOT be
// the email you log in to the dashboard with). The login gives a token that
// lasts 10 days; it is kept in memory and renewed automatically.
import { env } from "../config/env.js";
import { advancePaid } from "../config/store.js";

const BASE = "https://apiv2.shiprocket.in/v1/external";

// The order number Shiprocket knows this order by. Normally our order number; after
// the order was cancelled in Shiprocket and sent again it gets a suffix (GAD-XXXX-R1 …),
// because Shiprocket won't take the same order id twice.
export const shiprocketId = (order) => order.shipping?.shiprocketOrderNo || order.orderNumber;

export function nextShiprocketId(order) {
  const current = shiprocketId(order);
  const match = /-R(\d+)$/.exec(current);
  return match ? current.replace(/-R\d+$/, `-R${Number(match[1]) + 1}`) : `${order.orderNumber}-R1`;
}

export const isConfigured = () => Boolean(env.shiprocket.email && env.shiprocket.password);
export const mode = () => env.shiprocket.mode;

const NOT_SET_UP = "Shiprocket is not set up — add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD (your Shiprocket API user) to backend/.env.";

// ---------- login token ----------

let token = "";
let tokenAt = 0;
const TOKEN_LIFE_MS = 8 * 24 * 60 * 60 * 1000; // Shiprocket tokens last 10 days; renew early

async function login() {
  const response = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ email: env.shiprocket.email, password: env.shiprocket.password }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.token) {
    throw new Error(
      `Shiprocket rejected the login (${data?.message || response.status}). Check SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD — use an API user from Shiprocket → Settings → API.`,
    );
  }
  token = data.token;
  tokenAt = Date.now();
  return token;
}

async function getToken(force = false) {
  if (!force && token && Date.now() - tokenAt < TOKEN_LIFE_MS) return token;
  return login();
}

const messageOf = (data) => {
  if (!data || typeof data !== "object") return "";
  if (typeof data.message === "string" && data.message) return data.message;
  if (data.errors && typeof data.errors === "object") {
    return Object.values(data.errors).flat().filter(Boolean).join(" ");
  }
  if (typeof data.error === "string") return data.error;
  return "";
};

async function api(path, { method = "GET", body, query } = {}, retried = false) {
  if (!isConfigured()) throw new Error(NOT_SET_UP);

  const url = new URL(`${BASE}${path}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
  }

  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${await getToken()}`,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(45000),
  });

  // Token expired or revoked: log in again once.
  if (response.status === 401 && !retried) {
    await getToken(true);
    return api(path, { method, body, query }, true);
  }

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Shiprocket: unexpected reply (${response.status}) ${text.slice(0, 200)}`);
  }
  if (!response.ok) throw new Error(`Shiprocket: ${messageOf(data) || response.statusText || response.status}`);
  return data;
}

// "2026-11-05 14:30" in India time
function srDateTime(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

// ---------- pickup address ----------

let pickupCache = null;
let pickupCacheAt = 0;

export async function getPickupLocations() {
  const data = await api("/settings/company/pickup");
  const list = Array.isArray(data?.data?.shipping_address) ? data.data.shipping_address : [];
  return list.map((p) => ({
    id: String(p.id),
    title: p.pickup_location || "",
    city: p.city || "",
    pincode: String(p.pin_code || ""),
    isDefault: Number(p.is_primary_location) === 1,
  }));
}

// The pickup address: SHIPROCKET_PICKUP_LOCATION (its nickname in Shiprocket) if
// set, otherwise your primary pickup address in Shiprocket.
export async function resolvePickup() {
  if (pickupCache && Date.now() - pickupCacheAt < 10 * 60 * 1000) return pickupCache;
  const wanted = env.shiprocket.pickupLocation;
  let list = [];
  try {
    list = await getPickupLocations();
  } catch (error) {
    if (wanted) return { id: "", title: wanted, city: "", pincode: "" };
    throw error;
  }
  const found = wanted
    ? list.find((p) => p.title.toLowerCase() === wanted.toLowerCase())
    : list.find((p) => p.isDefault) || list[0];
  if (!found) {
    throw new Error(
      wanted
        ? `Pickup address "${wanted}" (SHIPROCKET_PICKUP_LOCATION) isn't in your Shiprocket account. Use its exact nickname from Shiprocket → Settings → Pickup Addresses, or remove that line.`
        : "No pickup address in Shiprocket yet. Add one in Shiprocket → Settings → Pickup Addresses.",
    );
  }
  pickupCache = found;
  pickupCacheAt = Date.now();
  return found;
}

// ---------- couriers ----------

const unitsOf = (order) => order.items.reduce((sum, item) => sum + item.quantity, 0);

// Couriers that can take this order, cheapest first.
export async function courierOptions(order, parcel) {
  const pickup = await resolvePickup();
  const cod = order.payment.method === "cod";
  const notes = [];
  let couriers = [];
  let recommendedId = "";

  if (!pickup.pincode) {
    notes.push("Couldn't read your pickup PIN code from Shiprocket, so prices aren't shown.");
    return { warehouse: pickup, couriers, notes };
  }

  try {
    const data = await api("/courier/serviceability/", {
      query: {
        pickup_postcode: pickup.pincode,
        delivery_postcode: order.shippingAddress.pincode,
        cod: cod ? 1 : 0,
        weight: parcel ? parcel.weightKg : Math.max(0.1, unitsOf(order) * env.shipway.itemWeightKg),
        length: parcel?.lengthCm,
        breadth: parcel?.breadthCm,
        height: parcel?.heightCm,
        declared_value: order.total,
      },
    });
    const list = Array.isArray(data?.data?.available_courier_companies) ? data.data.available_courier_companies : [];
    recommendedId = String(data?.data?.recommended_courier_company_id || "");
    couriers = list.map((c) => ({
      id: String(c.courier_company_id),
      name: c.courier_name || `Courier ${c.courier_company_id}`,
      charge: Number(c.rate ?? c.freight_charge) || null,
      rtoCharge: Number(c.rto_charges) || null,
      etd: c.etd || "",
    }));
    if (!couriers.length) notes.push(messageOf(data) || "No courier delivers to this PIN code.");
  } catch (error) {
    notes.push(`Serviceability check failed: ${error.message}`);
  }

  couriers.sort((a, b) => (a.charge ?? Infinity) - (b.charge ?? Infinity));
  return { warehouse: pickup, couriers, recommendedId, notes };
}

// ---------- orders ----------

// One of our orders -> Shiprocket's "create order" request. Amounts are rupees.
export function buildOrderPayload(order, { pickupLocation, parcel }) {
  const address = order.shippingAddress;
  const customer = order.customer;
  const advance = advancePaid(order);
  const discount = (order.discount || 0) + (order.couponDiscount || 0);
  const itemsTotal = order.items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const payload = {
    order_id: shiprocketId(order),
    order_date: srDateTime(order.placedAt || order.createdAt),
    pickup_location: pickupLocation,
    billing_customer_name: customer.firstName,
    billing_last_name: customer.lastName || "",
    billing_address: address.line1,
    billing_address_2: address.line2 || "",
    billing_city: address.city,
    billing_pincode: address.pincode,
    billing_state: address.state,
    billing_country: "India",
    billing_email: customer.email || "",
    billing_phone: customer.phone,
    shipping_is_billing: true,
    order_items: order.items.map((item) => ({
      name: item.color ? `${item.name} (${item.color})` : item.name,
      sku: item.sku || String(item.product),
      units: item.quantity,
      selling_price: item.price,
      discount: 0,
      tax: 0, // prices already include GST
    })),
    payment_method: order.payment.method === "cod" ? "COD" : "Prepaid",
    shipping_charges: order.shippingFee || 0,
    // The COD advance already paid online is taken off like a discount, so the
    // courier only collects what is still due.
    total_discount: discount + advance,
    sub_total: itemsTotal,
    // kg / cm — from the admin panel (or the products), else the .env defaults
    weight: Math.max(0.05, Number(parcel.weightKg)),
    length: Math.round(parcel.lengthCm),
    breadth: Math.round(parcel.breadthCm),
    height: Math.round(parcel.heightCm),
  };
  if (env.shiprocket.channelId) payload.channel_id = env.shiprocket.channelId;
  return payload;
}

// Adds the order in Shiprocket (no courier, nothing charged).
// Returns { srOrderId, shipmentId }.
export async function createOrder(order, { pickupLocation, parcel }) {
  const data = await api("/orders/create/adhoc", { method: "POST", body: buildOrderPayload(order, { pickupLocation, parcel }) });
  if (!data?.order_id) throw new Error(`Shiprocket: ${messageOf(data) || "order was not added"}`);
  return { srOrderId: String(data.order_id), shipmentId: String(data.shipment_id || "") };
}

// Books the courier + AWB for a shipment (charges your Shiprocket wallet).
// courierId "" = Shiprocket picks (your courier priority settings).
export async function assignAwb(shipmentId, courierId = "") {
  const body = { shipment_id: Number(shipmentId) };
  if (courierId && /^\d+$/.test(String(courierId))) body.courier_id = Number(courierId);
  const data = await api("/courier/assign/awb", { method: "POST", body });
  const info = data?.response?.data || {};
  if (Number(data?.awb_assign_status) === 1 && info.awb_code) {
    return { awb: String(info.awb_code), courierId: String(info.courier_company_id || ""), courier: info.courier_name || "" };
  }
  const reason = info.awb_assign_error || messageOf(data) || "no courier available for this PIN code";
  throw new Error(`Shiprocket couldn't assign a courier: ${reason}`);
}

export async function generatePickup(shipmentId) {
  const data = await api("/courier/generate/pickup", { method: "POST", body: { shipment_id: [Number(shipmentId)] } });
  const info = data?.response || {};
  if (Number(data?.pickup_status) !== 1 && !info.pickup_scheduled_date) {
    // "Already in pickup queue" is fine.
    if (/already/i.test(messageOf(data))) return { pickupDate: "Scheduled" };
    throw new Error(`Shiprocket pickup: ${messageOf(data) || info.data || "failed"}`);
  }
  return { pickupDate: String(info.pickup_scheduled_date || "Scheduled") };
}

export async function generateManifest(shipmentId) {
  try {
    const data = await api("/manifests/generate", { method: "POST", body: { shipment_id: [Number(shipmentId)] } });
    return { manifestUrl: data?.manifest_url || "created" };
  } catch (error) {
    if (/already/i.test(error.message)) return { manifestUrl: "created" };
    throw error;
  }
}

export async function generateLabel(shipmentId) {
  const data = await api("/courier/generate/label", { method: "POST", body: { shipment_id: [Number(shipmentId)] } });
  return data?.label_url || "";
}

// Our order as Shiprocket has it (null if Shiprocket doesn't know it).
export async function getOrder(srOrderId) {
  try {
    const data = await api(`/orders/show/${encodeURIComponent(srOrderId)}`);
    return data?.data || null;
  } catch (error) {
    if (/not found|404/i.test(error.message)) return null;
    throw error;
  }
}

// AWB, courier and shipment id from Shiprocket's order details (field names vary).
export function readOrder(details) {
  const shipment = Array.isArray(details?.shipments) ? details.shipments[0] || {} : details?.shipments || {};
  const awb = [details?.awb_data?.awb, shipment.awb, details?.awb_code, shipment.awb_code]
    .map((value) => String(value || "").trim())
    .find(Boolean);
  return {
    awb: awb || "",
    courier: shipment.courier || details?.courier_name || "",
    courierId: String(details?.awb_data?.courier_company_id || shipment.courier_company_id || ""),
    shipmentId: String(shipment.id || details?.shipment_id || ""),
    status: String(details?.status || ""),
    cancelled: /cancel/i.test(String(details?.status || "")),
  };
}

export const trackAwb = (awb) => api(`/courier/track/awb/${encodeURIComponent(awb)}`);

// Cancels the shipment (AWB) and then the order in Shiprocket. Best effort.
export async function cancel({ awb, srOrderId }) {
  if (awb) {
    await api("/orders/cancel/shipment/awbs", { method: "POST", body: { awbs: [awb] } });
  }
  if (srOrderId) {
    try {
      await api("/orders/cancel", { method: "POST", body: { ids: [Number(srOrderId)] } });
    } catch (error) {
      // Once a courier is assigned the order cancel may be refused; the AWB cancel above is what matters.
      if (!awb) throw error;
    }
  }
}

// ---------- tracking ----------

// Shiprocket shipment status ids -> readable text.
export const STATUS_LABELS = {
  1: "AWB assigned",
  2: "Label generated",
  3: "Pickup scheduled",
  4: "Pickup queued",
  5: "Manifest generated",
  6: "Shipped",
  7: "Delivered",
  8: "Cancelled",
  9: "RTO initiated",
  10: "RTO delivered (back with you)",
  12: "Lost",
  13: "Pickup error",
  14: "RTO acknowledged",
  15: "Pickup rescheduled",
  16: "Cancellation requested",
  17: "Out for delivery",
  18: "In transit",
  19: "Out for pickup",
  20: "Pickup exception",
  21: "Undelivered",
  22: "Delayed",
  38: "Reached destination hub",
  42: "Picked up",
};

export const statusLabel = (code, text = "") => STATUS_LABELS[Number(code)] || text || (code ? String(code) : "");

// Shiprocket status -> our order status (null = leave it alone).
export function mapStatus(code = "", text = "") {
  const c = Number(code);
  if (c === 7) return "delivered";
  if (c === 17) return "out_for_delivery";
  if ([6, 18, 38, 42].includes(c)) return "shipped";
  if (STATUS_LABELS[c]) return null;
  const s = String(text || "").toUpperCase();
  if (!s || /RTO|UNDELIVERED|CANCEL|LOST|DAMAGED|FAIL|RETURN/.test(s)) return null;
  if (s.includes("OUT FOR DELIVERY")) return "out_for_delivery";
  if (s.includes("DELIVERED")) return "delivered";
  if (/OUT FOR PICKUP|AWB|LABEL|SCHEDULED|MANIFEST|QUEUE/.test(s)) return null;
  if (/PICKED UP|IN TRANSIT|SHIPPED|REACHED|DISPATCHED|RECEIVED AT/.test(s)) return "shipped";
  return null;
}

// Turns Shiprocket's tracking reply for one AWB into { code, status, courier, trackUrl, etd, events }.
export function readTracking(data) {
  const t = data?.tracking_data || (data && typeof data === "object" ? Object.values(data)[0]?.tracking_data : null) || {};
  if (t.error && !t.shipment_track) throw new Error(`Shiprocket: ${t.error}`);
  const track = Array.isArray(t.shipment_track) ? t.shipment_track[0] || {} : {};
  const activities = Array.isArray(t.shipment_track_activities) ? t.shipment_track_activities : null;

  const code = t.shipment_status ?? "";
  const text = track.current_status || "";
  return {
    code: code === "" ? "" : String(code),
    status: statusLabel(code, text),
    text,
    courier: track.courier_name || "",
    trackUrl: t.track_url || "",
    etd: t.etd || track.edd || "",
    events: activities
      ? activities.slice(0, 20).map((event) => ({
          date: event.date,
          status: event.activity || event["sr-status-label"] || event.status,
          location: event.location || "",
        }))
      : null,
  };
}
