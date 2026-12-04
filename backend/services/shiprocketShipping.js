// Ships an order with Shiprocket and keeps its tracking up to date.
// Works the same way as the Shipway flow in shippingService.js.
import Order from "../models/Order.js";
import * as shiprocket from "./shiprocket.js";
import * as shipway from "./shipway.js";
import { env } from "../config/env.js";
import { conflict } from "../utils/httpError.js";
import { parcelFor } from "./parcel.js";
import { advanceTo, applyParcel, applyTracking } from "./shippingService.js";

const isShiprocket = (ship) => ship?.provider === "shiprocket";
const NOT_SET_UP = "Shiprocket isn't set up yet — add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD to backend/.env.";

function guard(order) {
  if (!["pending", "processing", "shipped"].includes(order.status)) {
    throw conflict("Only Pending, Processing or Shipped orders can be sent to Shiprocket.");
  }
  const ship = order.shipping;
  if (ship.awb && !isShiprocket(ship)) {
    throw conflict(`This order already has a tracking number (${ship.awb}) that wasn't made by Shiprocket. Clear it in the manual shipping section first.`);
  }
  if (ship.pushedAt && ship.provider && !isShiprocket(ship) && ship.testMode !== "mock") {
    throw conflict("This order was already sent to Shipway. Cancel it there first if you want to use Shiprocket.");
  }
}

// Courier choices (with prices) for the admin panel's dropdown.
export async function courierChoices(order, rawParcel) {
  const mode = shiprocket.mode();
  if (mode !== "live") return { mode, couriers: [], warehouse: null, notes: [] };
  if (!shiprocket.isConfigured()) throw conflict(NOT_SET_UP);
  try {
    if (rawParcel) applyParcel(order, rawParcel); // only for the price check — not saved here
    const parcel = await parcelFor(order);
    return { mode, parcel, ...(await shiprocket.courierOptions(order, parcel)) };
  } catch (error) {
    throw conflict(error.message);
  }
}

// Adds the order in Shiprocket if it isn't there yet.
async function ensureCreated(order, parcel) {
  const ship = order.shipping;
  if (ship.pushedAt && ship.srShipmentId && ship.testMode !== "mock") return;
  const pickup = await shiprocket.resolvePickup();
  const { srOrderId, shipmentId } = await shiprocket.createOrder(order, { pickupLocation: pickup.title, parcel });
  ship.srOrderId = srOrderId;
  ship.srShipmentId = shipmentId;
  ship.pushedAt = new Date();
}

// "Book courier + pickup": add order → courier + AWB → label → manifest → pickup.
// Safe to press again after an error: finished steps are skipped.
// carrierId: courier picked in the admin panel, "auto" for Shiprocket's choice,
// or "" to use SHIPROCKET_COURIER_ID (if set) / Shiprocket's choice.
export async function shipOrder(order, { carrierId = "", parcel: rawParcel = null } = {}) {
  guard(order);
  const mode = shiprocket.mode();
  const ship = order.shipping;

  // ---------- TEST: nothing is sent to Shiprocket ----------
  if (mode === "mock") {
    const tag = order.orderNumber.slice(-6);
    Object.assign(ship, {
      provider: "shiprocket",
      testMode: "mock",
      awb: `TESTSR${tag}`,
      courier: "TEST COURIER (not real)",
      providerStatus: "TEST — NOT SENT TO SHIPROCKET",
      pushedAt: new Date(),
      lastError: "",
    });
    order.markModified("shipping");
    await order.save();
    await advanceTo(order, "processing");
    return order;
  }

  if (!shiprocket.isConfigured()) throw conflict(NOT_SET_UP);

  if (ship.testMode === "mock") {
    for (const key of ["awb", "courier", "providerStatus", "statusCode", "testMode", "pushedAt", "carrierId", "labelUrl", "trackingUrl", "srOrderId", "srShipmentId"]) {
      ship[key] = undefined;
    }
  }

  try {
    if (rawParcel && !ship.awb) applyParcel(order, rawParcel);
    const parcel = await parcelFor(order);
    ship.provider = "shiprocket";

    // ---------- TEST: only add the order in Shiprocket (no courier, no charge) ----------
    if (mode === "create_only") {
      await ensureCreated(order, parcel);
      Object.assign(ship, { testMode: "create_only", providerStatus: "NEW (test – no courier booked)", lastError: "" });
      order.markModified("shipping");
      await order.save();
      return order;
    }
    ship.testMode = undefined;

    // 1. Add the order + book courier + AWB (charges your Shiprocket wallet)
    if (!ship.awb) {
      await ensureCreated(order, parcel);
      await order.save();
      const chosen = carrierId === "auto" ? "" : String(carrierId || env.shiprocket.courierId || "").trim();
      const booked = await shiprocket.assignAwb(ship.srShipmentId, chosen);
      ship.awb = booked.awb;
      ship.carrierId = booked.courierId;
      ship.courier = booked.courier || ship.courier;
      ship.providerStatus = "AWB ASSIGNED";
      await order.save();
    }

    let stepError = "";

    // 2. Label
    if (!ship.labelUrl) {
      try {
        ship.labelUrl = await shiprocket.generateLabel(ship.srShipmentId);
      } catch (error) {
        stepError = error.message;
      }
    }

    // 3. Pickup (Shiprocket wants the pickup booked before the manifest)
    if (!ship.pickupDate) {
      try {
        const { pickupDate } = await shiprocket.generatePickup(ship.srShipmentId);
        ship.pickupDate = pickupDate;
        ship.providerStatus = "PICKUP SCHEDULED";
      } catch (error) {
        stepError = `${error.message} — you can schedule the pickup in the Shiprocket panel.`;
      }
    }

    // 4. Manifest
    if (!ship.manifestId && ship.pickupDate) {
      try {
        const { manifestUrl } = await shiprocket.generateManifest(ship.srShipmentId);
        ship.manifestId = manifestUrl;
      } catch (error) {
        stepError = stepError || error.message;
      }
    }

    if (!ship.trackingUrl) {
      try {
        applyTracking(order, shiprocket.readTracking(await shiprocket.trackAwb(ship.awb)));
      } catch {
        /* tracking may not be live for a few minutes */
      }
    }

    ship.lastError = stepError;
    order.markModified("shipping");
    await order.save();
    await advanceTo(order, "processing");
    return order;
  } catch (error) {
    ship.lastError = error.message;
    order.markModified("shipping");
    await order.save().catch(() => {});
    throw conflict(error.message);
  }
}

// "Send to Shiprocket": only adds the order to your Shiprocket account.
// No courier is booked, nothing is charged and no pickup is scheduled —
// you ship it yourself in the Shiprocket dashboard.
export async function sendToShiprocket(order, { parcel: rawParcel = null, resend = false } = {}) {
  guard(order);
  const ship = order.shipping;

  // "Send again" after the order was cancelled / deleted in Shiprocket: it goes in
  // under a new order id (GAD-XXXX-R1).
  if (resend && !ship.awb) {
    if (ship.pushedAt && ship.testMode !== "mock") ship.shiprocketOrderNo = shiprocket.nextShiprocketId(order);
    for (const key of ["pushedAt", "testMode", "srOrderId", "srShipmentId"]) ship[key] = undefined;
  }

  if (shiprocket.mode() === "mock") {
    Object.assign(ship, { provider: "shiprocket", testMode: "mock", pushedAt: new Date(), providerStatus: "TEST — NOT SENT TO SHIPROCKET", lastError: "" });
    order.markModified("shipping");
    await order.save();
    return order;
  }
  if (!shiprocket.isConfigured()) throw conflict(NOT_SET_UP);

  try {
    if (!ship.pushedAt || ship.testMode === "mock") {
      if (rawParcel) applyParcel(order, rawParcel);
      ship.testMode = undefined;
      ship.srShipmentId = undefined;
      await ensureCreated(order, await parcelFor(order));
    }
    ship.provider = "shiprocket";
    ship.testMode = undefined;
    ship.providerStatus = "IN SHIPROCKET — courier not booked yet";
    ship.lastError = "";
    order.markModified("shipping");
    await order.save();
    return order;
  } catch (error) {
    ship.lastError = error.message;
    order.markModified("shipping");
    await order.save().catch(() => {});
    throw conflict(error.message);
  }
}

// Picks up the courier + tracking number booked in the Shiprocket dashboard.
// Returns { order, linked, removed }.
export async function syncFromShiprocket(order) {
  const ship = order.shipping;
  if (!ship?.pushedAt || !isShiprocket(ship)) throw conflict("This order hasn't been sent to Shiprocket yet.");
  if (ship.testMode === "mock") throw conflict("This is a TEST order — it isn't really in Shiprocket.");
  if (ship.awb) return { order, linked: true };

  const details = ship.srOrderId ? await shiprocket.getOrder(ship.srOrderId) : null;
  const info = details ? shiprocket.readOrder(details) : null;
  ship.syncedAt = new Date();

  if (!info || info.cancelled) {
    // Cancelled or deleted in Shiprocket: show SEND TO SHIPROCKET again (under a new order id).
    if (info) ship.shiprocketOrderNo = shiprocket.nextShiprocketId(order);
    for (const key of ["pushedAt", "srOrderId", "srShipmentId"]) ship[key] = undefined;
    ship.providerStatus = info ? "CANCELLED IN SHIPROCKET" : "NOT IN SHIPROCKET";
    order.markModified("shipping");
    await order.save();
    return { order, linked: false, removed: true };
  }

  if (info.shipmentId) ship.srShipmentId = info.shipmentId;
  if (info.status) ship.providerStatus = info.status.toUpperCase();
  if (!info.awb) {
    order.markModified("shipping");
    await order.save();
    return { order, linked: false };
  }

  ship.awb = info.awb;
  ship.courier = info.courier || ship.courier || "";
  if (info.courierId) ship.carrierId = info.courierId;
  ship.lastError = "";
  order.markModified("shipping");
  await order.save();

  try {
    await refreshShiprocketTracking(order);
  } catch {
    /* tracking can take a little while to go live */
  }
  await advanceTo(order, "processing");
  return { order, linked: true };
}

export async function refreshShiprocketTracking(order) {
  const tracking = shiprocket.readTracking(await shiprocket.trackAwb(order.shipping.awb));
  applyTracking(order, tracking);
  order.markModified("shipping");
  await order.save();
  await advanceTo(
    order,
    shipway.furthest(shiprocket.mapStatus(tracking.code, tracking.text), shipway.statusFromEvents(order.shipping.events)),
  );
  return order;
}

// Shiprocket tracking webhook body -> update the matching order.
export async function applyShiprocketWebhook(body = {}) {
  const awb = String(body.awb || "").trim();
  const orderNo = String(body.order_id || "").trim();
  const srOrderId = String(body.sr_order_id || "").trim();

  let order = awb ? await Order.findOne({ "shipping.awb": awb }) : null;
  if (!order && srOrderId) order = await Order.findOne({ "shipping.srOrderId": srOrderId });
  if (!order && orderNo) {
    order =
      (await Order.findOne({ "shipping.shiprocketOrderNo": orderNo })) ||
      (await Order.findOne({ orderNumber: orderNo.replace(/-R\d+$/, "") }));
  }
  if (!order) return null;

  const ship = order.shipping;
  if (!ship.provider) ship.provider = "shiprocket";
  if (ship.provider !== "shiprocket") return order;
  if (awb && !ship.awb) ship.awb = awb;
  if (body.courier_name && !ship.courier) ship.courier = String(body.courier_name);

  const code = String(body.shipment_status_id ?? body.current_status_id ?? "");
  const text = String(body.current_status || body.shipment_status || "");
  const scans = Array.isArray(body.scans) ? body.scans : [];
  applyTracking(order, {
    code,
    status: shiprocket.statusLabel(code, text),
    etd: body.etd || "",
    events: scans.length
      ? scans
          .slice()
          .reverse() // Shiprocket sends oldest first
          .slice(0, 20)
          .map((scan) => ({ date: scan.date, status: scan.activity || scan["sr-status-label"] || scan.status, location: scan.location || "" }))
      : null,
  });

  order.markModified("shipping");
  await order.save();
  await advanceTo(order, shipway.furthest(shiprocket.mapStatus(code, text), shipway.statusFromEvents(ship.events)));
  return order;
}
