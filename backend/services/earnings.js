// What the store has really earned: money from DELIVERED orders only.
//
//   Razorpay money (UPI orders + COD advances) is read from Razorpay itself,
//   payment by payment, so refunds and Razorpay's fees are exact.
//   COD cash is what the courier collected at the door on delivered orders.
//   RTO parcels (returning / returned to you) never count as earned.
import Order from "../models/Order.js";
import { PLACED_STATUSES, amountDue } from "../config/store.js";
import * as razorpay from "./razorpay.js";
import { isRto, isRtoBack } from "./rto.js";

const PAYMENT_CACHE_MS = 10 * 60 * 1000;
const PARALLEL = 5;
const RTO_LIST_LIMIT = 50;

const paymentCache = new Map(); // payment id -> { at, payment }

async function fetchPayment(id) {
  const cached = paymentCache.get(id);
  if (cached && Date.now() - cached.at < PAYMENT_CACHE_MS) return cached.payment;
  const payment = await razorpay.fetchPayment(id);
  paymentCache.set(id, { at: Date.now(), payment });
  return payment;
}

// What our own records say was paid online for this order, in paise.
const recordedPaise = ({ payment, total }) => {
  if (payment.method === "cod") return payment.advancePaidAt ? (payment.advance || 0) * 100 : 0;
  return ["paid", "refunded"].includes(payment.status) ? total * 100 : 0;
};

// Online money for one order, in paise. verified = the numbers came from Razorpay.
async function onlineMoney(order) {
  const recorded = recordedPaise(order);
  if (!recorded && !order.payment.paymentId) return { received: 0, refunded: 0, fee: 0, verified: true };
  try {
    if (!order.payment.paymentId) throw new Error("no Razorpay payment id saved");
    const payment = await fetchPayment(order.payment.paymentId);
    const received = ["captured", "refunded"].includes(payment.status) ? Number(payment.amount) || 0 : 0;
    return {
      received,
      refunded: received ? Number(payment.amount_refunded) || 0 : 0,
      fee: received ? Number(payment.fee) || 0 : 0, // already includes GST
      verified: true,
    };
  } catch (error) {
    console.warn(`Earnings: Razorpay check failed for ${order.orderNumber}: ${error.message}`);
    return {
      received: recorded,
      refunded: order.payment.status === "refunded" ? recorded : 0,
      fee: 0,
      verified: false,
    };
  }
}

async function mapLimited(list, limit, work) {
  const results = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const index = next;
      next += 1;
      results[index] = await work(list[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return results;
}

const newBucket = () => ({ orders: 0, received: 0, refunded: 0, fees: 0, net: 0 });

function addTo(bucket, money) {
  if (!money.received) return;
  bucket.orders += 1;
  bucket.received += money.received;
  bucket.refunded += money.refunded;
  bucket.fees += money.fee;
  bucket.net += money.received - money.refunded - money.fee;
}

const inRupees = (bucket) => ({
  orders: bucket.orders,
  received: bucket.received / 100,
  refunded: bucket.refunded / 100,
  fees: bucket.fees / 100,
  net: bucket.net / 100,
});

async function calculate() {
  const orders = await Order.find({ status: { $in: PLACED_STATUSES } })
    .sort({ placedAt: -1 })
    .select("orderNumber customer.firstName customer.lastName total status payment placedAt shipping.awb shipping.courier shipping.provider shipping.providerStatus shipping.statusCode")
    .lean();

  const online = await mapLimited(orders, PARALLEL, onlineMoney);

  const upi = newBucket(); // delivered UPI orders
  const advance = newBucket(); // COD advances on delivered orders
  const undelivered = newBucket(); // still open: not earned yet
  const rtoOnline = newBucket(); // paid online, parcel came back
  const cancelled = newBucket();
  const cash = { orders: 0, amount: 0 };
  const rto = { orders: 0, returning: 0, back: 0, codLost: 0, items: [] };
  let deliveredOrders = 0;
  let unverified = 0;

  orders.forEach((order, index) => {
    const money = online[index];
    const isCod = order.payment.method === "cod";
    if (!money.verified) unverified += 1;

    if (isRto(order)) {
      const back = isRtoBack(order);
      rto.orders += 1;
      if (back) rto.back += 1;
      else rto.returning += 1;
      if (isCod) rto.codLost += amountDue(order);
      if (rto.items.length < RTO_LIST_LIMIT) {
        rto.items.push({
          _id: order._id,
          orderNumber: order.orderNumber,
          customer: order.customer,
          total: order.total,
          method: order.payment.method,
          courier: order.shipping?.courier || "",
          awb: order.shipping?.awb || "",
          courierStatus: order.shipping?.providerStatus || "RTO",
          back,
        });
      }
      addTo(rtoOnline, money);
    } else if (order.status === "delivered") {
      deliveredOrders += 1;
      addTo(isCod ? advance : upi, money);
      if (isCod && order.payment.status === "paid") {
        cash.orders += 1;
        cash.amount += amountDue(order);
      }
    } else if (order.status === "cancelled") {
      addTo(cancelled, money);
    } else {
      addTo(undelivered, money);
    }
  });

  return {
    source: !razorpay.isConfigured() ? "records" : unverified ? "partial" : "razorpay",
    unverified,
    deliveredOrders,
    earned: (upi.net + advance.net) / 100 + cash.amount,
    razorpay: { net: (upi.net + advance.net) / 100, upi: inRupees(upi), codAdvance: inRupees(advance) },
    codCash: cash,
    notEarned: { undelivered: inRupees(undelivered), rto: inRupees(rtoOnline), cancelled: inRupees(cancelled) },
    rto,
    at: new Date(),
  };
}

let running = null;

// Two open dashboards share one calculation instead of asking Razorpay twice.
export function earningsSummary() {
  running ||= calculate().finally(() => {
    running = null;
  });
  return running;
}

