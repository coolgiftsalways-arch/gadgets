// Everything that changes an order lives here: taking and returning stock,
// turning a checkout into a real order, recording payments, moving an order
// through its statuses, and sending the matching emails.
import crypto from "node:crypto";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import { env } from "../config/env.js";
import { PLACED_STATUSES, campaignOfferFor } from "../config/store.js";
import { badRequest, conflict } from "../utils/httpError.js";
import { generateOrderNumber } from "../utils/orderNumber.js";
import * as razorpay from "./razorpay.js";
import { sendMail } from "./mailer.js";
import { customerOrderEmail, newOrderAlert } from "./emailTemplates.js";
import { runInBackground } from "./background.js";
import { countCouponUse } from "./couponService.js";
import { isMetaCapiConfigured, sendPurchaseToMeta } from "./metaConversions.js";
import * as shipway from "./shipway.js";
import * as shiprocket from "./shiprocket.js";

// Statuses the admin can move a placed order between.
export const ADMIN_STATUSES = PLACED_STATUSES;

// ---------- stock ----------

// Takes stock for every item. If any item runs out, everything taken so far
// is put back and that item is returned (null means success).
export async function reserveStock(items) {
  const taken = [];

  for (const item of items) {
    const result = await Product.updateOne(
      { _id: item.product, stock: { $gte: item.quantity } },
      { $inc: { stock: -item.quantity } },
    );

    if (result.modifiedCount === 0) {
      await releaseStock(taken);
      return item;
    }

    taken.push(item);
  }

  return null;
}

export async function releaseStock(items) {
  for (const item of items) {
    await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } });
  }
}

// ---------- emails ----------

async function logEmail(orderId, entry) {
  await Order.updateOne(
    { _id: orderId },
    { $push: { emails: { $each: [{ ...entry, at: new Date() }], $slice: -40 } } },
  );
}

// Sends one of the customer emails (confirmation, shipped, …) and records the
// result on the order so the admin can see whether it went out.
export async function sendOrderEmail(orderId, type) {
  const order = await Order.findById(orderId);
  if (!order) return { ok: false, error: "Order not found." };

  const to = order.customer.email;
  // Email is optional at checkout: nothing to send to.
  if (!to) return { ok: false, skipped: true, error: "This customer didn't give an email address." };

  const { subject, html, text } = customerOrderEmail(order, type);
  const result = await sendMail({ to, subject, html, text });

  await logEmail(order._id, { type, to, ok: result.ok, error: result.ok ? "" : result.error });

  if (result.ok) {
    console.log(`Email "${type}" sent to ${to} for ${order.orderNumber}`);
  } else if (!result.skipped) {
    console.error(`Email "${type}" failed for ${order.orderNumber}: ${result.error}`);
  }

  return result;
}

async function sendAdminAlert(orderId) {
  if (!env.orderAlertEmail) return;

  const order = await Order.findById(orderId);
  if (!order) return;

  const { subject, html, text } = newOrderAlert(order);
  const result = await sendMail({
    to: env.orderAlertEmail,
    subject,
    html,
    text,
    replyTo: order.customer.email || undefined,
  });

  await logEmail(order._id, {
    type: "admin-alert",
    to: env.orderAlertEmail,
    ok: result.ok,
    error: result.ok ? "" : result.error,
  });
}

// Called once, the moment an order becomes real (COD placed / UPI paid).
function announceNewOrder(order) {
  runInBackground(`coupon count ${order.orderNumber}`, () => countCouponUse(order.coupon?.code, 1));
  runInBackground(`confirmation email ${order.orderNumber}`, () =>
    sendOrderEmail(order._id, "confirmation"),
  );
  runInBackground(`admin alert ${order.orderNumber}`, () => sendAdminAlert(order._id));
  if (isMetaCapiConfigured()) {
    // One retry a minute later if Meta can't be reached.
    runInBackground(`meta purchase ${order.orderNumber}`, () =>
      sendPurchaseToMeta(order._id).catch(
        (error) =>
          new Promise((resolve, reject) => {
            console.warn(`Meta Purchase for ${order.orderNumber} failed, retrying: ${error.message}`);
            setTimeout(() => sendPurchaseToMeta(order._id).then(resolve, reject), env.isTest ? 10 : 60000).unref?.();
          }),
      ),
    );
  }
}

// ---------- creating orders ----------

export const newAccessToken = () => crypto.randomBytes(16).toString("hex");

// Saves a new order, retrying in the (very unlikely) event that the random
// order number is already taken.
export async function saveNewOrder(order) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    order.orderNumber = generateOrderNumber();

    try {
      await order.save();
      return order;
    } catch (error) {
      const duplicateNumber = error?.code === 11000 && error?.keyPattern?.orderNumber;
      if (!duplicateNumber) throw error;
    }
  }

  throw new Error("Could not generate a unique order number.");
}

// Cash on Delivery: the order is real straight away.
export async function placeCodOrder(order) {
  const now = new Date();

  order.status = "pending";
  order.placedAt = now;
  order.seenByAdmin = false;
  order.payment.status = "pending";
  order.timeline.push({
    status: "pending",
    message: "Order placed — Cash on Delivery.",
    at: now,
  });

  await saveNewOrder(order);
  announceNewOrder(order);
  return order;
}

// ---------- UPI payments ----------

// Records a successful payment exactly once, however many times Razorpay (or
// our own status check) reports it.
export async function markPaid(orderId, paymentId = "") {
  const now = new Date();

  // COD orders pay only the advance online; the rest stays "to collect on delivery".
  const current = await Order.findById(orderId).select("payment.method payment.advance total");
  if (!current) return null;
  const codAdvance = current.payment.method === "cod";
  const due = current.total - (current.payment.advance || 0);
  // Prepaid campaign: surprise gift + voucher for the next order (UPI only).
  const offer = codAdvance ? null : campaignOfferFor("upi", now);

  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      "payment.method": codAdvance ? "cod" : "upi",
      "payment.status": { $in: ["pending", "failed"] },
      status: { $in: ["awaiting_payment", "expired"] },
    },
    {
      $set: codAdvance
        ? {
            status: "pending",
            placedAt: now,
            seenByAdmin: false,
            "payment.status": "pending", // the cash balance is still to be collected
            "payment.paymentId": paymentId,
            "payment.advancePaidAt": now,
          }
        : {
            status: "pending",
            placedAt: now,
            seenByAdmin: false,
            "payment.status": "paid",
            "payment.paymentId": paymentId,
            "payment.paidAt": now,
            ...(offer ? { offer } : {}),
          },
      $push: {
        timeline: {
          status: "pending",
          message: codAdvance
            ? `₹${current.payment.advance.toLocaleString("en-IN")} advance received — order confirmed. Pay ₹${due.toLocaleString("en-IN")} in cash on delivery.`
            : "Payment received. Your order is confirmed.",
          at: now,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (!order) return null; // already recorded

  // Rare: the money arrived after the payment window closed, when the stock
  // had already been put back on the shelf. Take it again if we still can.
  if (!order.stockReserved) {
    const missing = await reserveStock(order.items);

    if (missing) {
      order.attention = `Paid after the payment window closed and "${missing.name}" is now out of stock. Restock it or refund the customer.`;
      await Order.updateOne({ _id: order._id }, { $set: { attention: order.attention } });
      console.warn(`Order ${order.orderNumber} needs attention: ${order.attention}`);
    } else {
      order.stockReserved = true;
      await Order.updateOne({ _id: order._id }, { $set: { stockReserved: true } });
    }
  }

  announceNewOrder(order);
  return order;
}

// Gives up on a UPI checkout that was never paid: the stock goes back and the
// payment link is closed so it can't be paid later by accident.
export async function expireOrder(orderId, { cancelLink = true, message } = {}) {
  const before = await Order.findOneAndUpdate(
    { _id: orderId, status: "awaiting_payment" },
    {
      $set: { status: "expired", "payment.status": "failed", stockReserved: false },
      $push: {
        timeline: {
          status: "expired",
          message: message || "Payment was not completed.",
          at: new Date(),
        },
      },
    },
    { returnDocument: "before" },
  );

  if (!before) return null;

  if (before.stockReserved) await releaseStock(before.items);

  if (cancelLink && before.payment?.linkId && razorpay.isConfigured()) {
    runInBackground(`cancel payment link ${before.orderNumber}`, () =>
      razorpay.cancelPaymentLink(before.payment.linkId).catch(() => {
        /* already expired or paid — nothing to close */
      }),
    );
  }

  return before;
}

// Asks Razorpay whether an unpaid order has been paid in the meantime.
// Returns the up-to-date order.
export async function syncPayment(order) {
  const unpaid = ["awaiting_payment", "expired"].includes(order.status);
  if (!unpaid || !["upi", "cod"].includes(order.payment?.method)) return order;
  if (!order.payment.linkId && !order.payment.rzpOrderId) return order;
  if (!razorpay.isConfigured()) return order;

  // Paid through the pop-up checkout?
  if (order.payment.rzpOrderId) {
    const result = await razorpay.fetchOrderPayments(order.payment.rzpOrderId);
    const items = Array.isArray(result?.items) ? result.items : [];
    const captured = items.find((payment) => payment.status === "captured");
    if (captured) {
      await markPaid(order._id, captured.id || "");
      return Order.findById(order._id);
    }
  }

  if (!order.payment.linkId) return order;

  const link = await razorpay.fetchPaymentLink(order.payment.linkId);

  if (link.status === "paid") {
    const payments = Array.isArray(link.payments) ? link.payments : [];
    const captured = payments.find((payment) => payment.status === "captured") || payments[0];
    await markPaid(order._id, captured?.payment_id || "");
    return Order.findById(order._id);
  }

  return order;
}

// ---------- admin status changes ----------

const timelineMessage = (status, order) => {
  switch (status) {
    case "pending":
      return "Order received.";
    case "processing":
      return "Your order is confirmed and being prepared.";
    case "shipped": {
      const { courier, awb } = order.shipping || {};
      const parts = ["Your order has shipped"];
      if (courier) parts.push(`with ${courier}`);
      return `${parts.join(" ")}.${awb ? ` Tracking number ${awb}.` : ""}`;
    }
    case "out_for_delivery":
      return "Out for delivery.";
    case "delivered":
      return "Delivered.";
    case "cancelled":
      return "Order cancelled.";
    default:
      return "Order updated.";
  }
};

const STATUS_EMAILS = {
  shipped: "shipped",
  out_for_delivery: "out_for_delivery",
  delivered: "delivered",
  cancelled: "cancelled",
};

// Moves a placed order to another status, with the side effects that go with
// it (stock, COD collection, dates, the customer email).
export async function changeOrderStatus(order, nextStatus, { reason = "", notify = true } = {}) {
  const previous = order.status;

  if (!ADMIN_STATUSES.includes(nextStatus)) throw badRequest("That is not a valid order status.");

  if (!PLACED_STATUSES.includes(previous)) {
    throw conflict("This checkout was never paid, so it has no order status to change.");
  }

  if (previous === nextStatus) return { order, changed: false };

  const now = new Date();
  const isCod = order.payment.method === "cod";

  if (nextStatus === "cancelled") {
    // Free up the coupon use and cancel the shipment in Shipway (best effort;
    // it can't be cancelled once the courier has picked it up).
    runInBackground(`coupon release ${order.orderNumber}`, () => countCouponUse(order.coupon?.code, -1));
    if (order.shipping?.provider === "shipway" && order.shipping.pushedAt && !order.shipping.testMode && shipway.isConfigured()) {
      try {
        await shipway.cancel({ awb: order.shipping.awb, orderNumber: shipway.shipwayId(order) });
        order.shipping.providerStatus = "CANCELLED";
      } catch (error) {
        order.shipping.lastError = `Couldn't cancel in Shipway: ${error.message}`;
      }
    }
    if (order.shipping?.provider === "shiprocket" && order.shipping.pushedAt && !order.shipping.testMode && shiprocket.isConfigured()) {
      try {
        await shiprocket.cancel({ awb: order.shipping.awb, srOrderId: order.shipping.srOrderId });
        order.shipping.providerStatus = "CANCELLED";
      } catch (error) {
        order.shipping.lastError = `Couldn't cancel in Shiprocket: ${error.message}`;
      }
    }
    if (order.stockReserved) {
      await releaseStock(order.items);
      order.stockReserved = false;
    }
    order.cancelledAt = now;
    order.cancelReason = reason;
    if (isCod && order.payment.status === "pending") order.payment.status = "failed";
  } else {
    if (previous === "cancelled") {
      runInBackground(`coupon reuse ${order.orderNumber}`, () => countCouponUse(order.coupon?.code, 1));
      if (order.payment.status === "refunded") {
        throw conflict(
          "This order has been refunded, so it can't be re-opened. Ask the customer to place a new order.",
        );
      }

      const missing = await reserveStock(order.items);
      if (missing) {
        throw conflict(`Can't re-open this order — "${missing.name}" doesn't have enough stock.`);
      }

      order.stockReserved = true;
      order.cancelledAt = undefined;
      order.cancelReason = "";
      if (isCod && order.payment.status === "failed") order.payment.status = "pending";
    }

    const hasShipped = ["shipped", "out_for_delivery", "delivered"].includes(nextStatus);
    if (hasShipped && !order.shipping.shippedAt) order.shipping.shippedAt = now;
    if (!hasShipped) order.shipping.shippedAt = undefined;

    if (nextStatus === "delivered") {
      order.shipping.deliveredAt = now;
      // Cash is collected at the door.
      if (isCod && order.payment.status === "pending") {
        order.payment.status = "paid";
        order.payment.paidAt = now;
      }
    } else if (previous === "delivered") {
      order.shipping.deliveredAt = undefined;
      if (isCod && order.payment.status === "paid") {
        order.payment.status = "pending";
        order.payment.paidAt = undefined;
      }
    }
  }

  order.status = nextStatus;
  order.timeline.push({ status: nextStatus, message: timelineMessage(nextStatus, order), at: now });

  await order.save();

  const emailType = STATUS_EMAILS[nextStatus];
  if (notify && emailType) {
    runInBackground(`${emailType} email ${order.orderNumber}`, () =>
      sendOrderEmail(order._id, emailType),
    );
  }

  return { order, changed: true, previous };
}

// Marks a paid UPI order as refunded (or undoes that). The refund itself is
// made in the Razorpay dashboard — this only records it.
export async function setRefunded(order, refunded) {
  if (order.payment.method !== "upi") {
    throw badRequest("Only online payments can be marked as refunded.");
  }

  if (refunded) {
    if (order.payment.status !== "paid") throw conflict("Only a paid order can be refunded.");
    order.payment.status = "refunded";
    order.payment.refundedAt = new Date();
    order.timeline.push({ status: order.status, message: "Refund issued.", at: new Date() });
  } else {
    if (order.payment.status !== "refunded") return order;
    order.payment.status = "paid";
    order.payment.refundedAt = undefined;
  }

  await order.save();
  return order;
}

// ---------- deleting ----------

// Permanently removes an order. Puts reserved stock back and frees the coupon
// use. Refuses while a real Shipway shipment is still live — cancel it first,
// which also cancels it in Shipway.
export async function deleteOrder(order) {
  const ship = order.shipping || {};
  const liveShipment =
    ["shipway", "shiprocket"].includes(ship.provider) && ship.awb && !ship.testMode && order.status !== "cancelled";
  if (liveShipment) {
    const name = ship.provider === "shiprocket" ? "Shiprocket" : "Shipway";
    throw conflict(
      `This order has a live ${name} shipment (AWB ${ship.awb}). Set its status to Cancelled first — that cancels the courier too — then delete it.`,
    );
  }

  if (order.stockReserved) await releaseStock(order.items);

  // The coupon use was counted when the order was placed and given back on cancel.
  const couponCounted = PLACED_STATUSES.includes(order.status) && order.status !== "cancelled";
  if (couponCounted) {
    runInBackground(`coupon release ${order.orderNumber}`, () => countCouponUse(order.coupon?.code, -1));
  }

  await Order.deleteOne({ _id: order._id });
}
