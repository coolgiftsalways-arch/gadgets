// Store rules that the storefront, the checkout and the emails all share.
// The server is the only place prices are calculated — the browser just
// displays what these functions return.
import { env, isRazorpayConfigured } from "./env.js";

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

export const PRODUCT_CATEGORIES = [
  "Lights & Lamps",
  "Bike & Car",
  "Mugs & Cups",
  "Desk & Décor",
  "Gifts",
  "Audio",
  "Wearables",
  "Power",
  "Camera",
  "Accessories",
  "Smart Home",
  "Terrariums",
  "Other",
];

// Line-art used on the storefront when a product has no photo yet.
export const PRODUCT_ICONS = [
  "headphones",
  "watch",
  "battery",
  "zap",
  "camera",
  "speaker",
  "smartphone",
  "plug",
  "home",
  "package",
];

export const PAYMENT_METHODS = ["upi", "cod"];

// Every stage an order can be in.
//   awaiting_payment – UPI checkout started, money not received yet
//   expired          – the customer never paid; stock was put back
//   pending          – a real order (UPI paid or COD placed), waiting for you
//   processing       – confirmed and being packed
//   shipped / out_for_delivery / delivered / cancelled
export const ORDER_STATUSES = [
  "awaiting_payment",
  "expired",
  "pending",
  "processing",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

// Statuses that count as a real order (shown to the admin by default).
export const PLACED_STATUSES = [
  "pending",
  "processing",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
];

export const STATUS_LABELS = {
  awaiting_payment: "Awaiting payment",
  expired: "Payment not completed",
  pending: "Pending",
  processing: "Processing",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const isUpiAvailable = () => isRazorpayConfigured();
export const isCodAvailable = () => env.store.codEnabled;

export function shippingFor(subtotal) {
  const { shippingFee, freeShippingAbove } = env.store;
  if (!shippingFee) return 0;
  if (freeShippingAbove > 0 && subtotal >= freeShippingAbove) return 0;
  return shippingFee;
}

export function deliveryFor(method) {
  const window = method === "upi" ? env.store.upiDelivery : env.store.codDelivery;
  const minDays = Math.min(window.minDays, window.maxDays);
  const maxDays = Math.max(window.minDays, window.maxDays);
  return { minDays, maxDays };
}

// "2 days" / "2–3 days"
export function daysLabel({ minDays, maxDays }) {
  const range = minDays === maxDays ? `${maxDays}` : `${minDays}–${maxDays}`;
  return `${range} ${maxDays === 1 ? "day" : "days"}`;
}

// All amounts are whole rupees. A coupon comes off the subtotal first, then
// the payment-method discount (UPI_DISCOUNT_PERCENT or COD_DISCOUNT_PERCENT) on what is left. The total can never drop
// below ₹1 (Razorpay's minimum charge).
// COD advance: paid online to confirm a COD order (needs Razorpay).
export const codAdvanceFor = (total) =>
  isUpiAvailable() && env.store.codAdvance > 0 ? Math.min(env.store.codAdvance, Math.max(0, total)) : 0;

// What was already paid online towards a COD order, and what is left to collect in cash.
export const advancePaid = (order) =>
  order?.payment?.method === "cod" && order.payment.advancePaidAt ? order.payment.advance || 0 : 0;
export const amountDue = (order) => Math.max(0, (order?.total || 0) - advancePaid(order));

//
// `items` ([{ price, quantity }]) is needed for the End of Season Sale: on UPI each piece
// costs the sale price (or its own price, if that is lower). The normal UPI % is off while
// the sale runs. Coupons don't stack with it — the shopper gets whichever total is cheaper.
export function priceOrder(subtotal, method, couponDiscount = 0, items = []) {
  const sale = method === "upi" && items.length ? activeSeasonSale() : null;
  const discountPercent =
    sale ? 0 : method === "upi" ? env.store.upiDiscountPercent : method === "cod" ? env.store.codDiscountPercent : 0;
  const shippingFee = shippingFor(subtotal);

  const coupon = Math.max(0, Math.min(couponDiscount, subtotal + shippingFee - 1));
  const afterCoupon = subtotal - coupon;

  let discount = Math.round((afterCoupon * discountPercent) / 100);
  discount = Math.max(0, Math.min(discount, afterCoupon + shippingFee - 1));

  if (sale) {
    const saleTotal = items.reduce(
      (sum, { price, quantity }) =>
        sum + Math.min(sale.price, price) * quantity,
      0,
    );
    if (saleTotal > 0 && saleTotal <= afterCoupon - discount) {
      return {
        subtotal,
        couponDiscount: 0,
        discount: subtotal - saleTotal,
        discountPercent: 0, // not a flat % — see seasonSalePrice
        seasonSalePrice: sale.price,
        shippingFee,
        total: saleTotal + shippingFee,
        advance: 0,
        payNow: saleTotal + shippingFee,
        payOnDelivery: 0,
        delivery: deliveryFor(method),
      };
    }
  }

  const total = afterCoupon - discount + shippingFee;
  const advance = method === "cod" ? codAdvanceFor(total) : 0;

  return {
    subtotal,
    couponDiscount: coupon,
    discount,
    discountPercent,
    shippingFee,
    total,
    advance, // COD: paid online now
    payNow: method === "cod" ? advance : total,
    payOnDelivery: method === "cod" ? total - advance : 0,
    delivery: deliveryFor(method),
  };
}

// The End of Season Sale while it is running (null otherwise). UPI orders only.
// endsAt is the exact moment it stops: the end of its last day in India.
export function activeSeasonSale(now = new Date()) {
  const { enabled, price, endsAt } = env.seasonSale;
  if (!enabled || !(price > 0) || !isUpiAvailable()) return null;
  const end = endsAt ? new Date(`${endsAt}T23:59:59+05:30`) : null;
  if (end && (Number.isNaN(end.getTime()) || now > end)) return null;
  return { price, endsAt: end ? end.toISOString() : "" };
}

// The prepaid offer campaign while it is running (null otherwise). UPI orders only.
export function activeCampaign(now = new Date()) {
  const c = env.campaign;
  if (!c.enabled) return null;
  if (c.endsAt) {
    const end = new Date(`${c.endsAt}T23:59:59+05:30`);
    if (!Number.isNaN(end.getTime()) && now > end) return null;
  }
  const percent = env.store.upiDiscountPercent;
  const voucher = c.voucherCode && c.voucherAmount > 0
    ? { code: c.voucherCode, amount: c.voucherAmount, minOrder: c.voucherMinOrder }
    : null;
  // Faster delivery for prepaid orders (UPI_DELIVERY_*_DAYS), e.g. "DELIVERED IN 2 DAYS".
  const upi = deliveryFor("upi");
  const cod = deliveryFor("cod");
  const fastDelivery = c.fastDelivery && (!isCodAvailable() || upi.maxDays < cod.maxDays) ? upi : null;
  const parts = [
    fastDelivery ? `DELIVERED IN ${daysLabel(fastDelivery).toUpperCase()}` : "",
    percent > 0 ? `FLAT ${percent}% OFF` : "",
    c.gift ? "FREE SURPRISE GIFT" : "",
    voucher ? `₹${voucher.amount.toLocaleString("en-IN")} VOUCHER FOR YOUR NEXT ORDER` : "",
  ].filter(Boolean);
  return {
    banner: c.banner || (parts.length ? `${parts.join(" + ")} — ON ALL PREPAID (UPI) ORDERS` : ""),
    percent,
    gift: c.gift,
    voucher,
    fastDelivery, // { minDays, maxDays } or null
    endsAt: c.endsAt || "",
  };
}

// Saved on a prepaid order placed during the campaign (what the customer was promised).
export function campaignOfferFor(method, now = new Date()) {
  const campaign = method === "upi" ? activeCampaign(now) : null;
  if (!campaign || (!campaign.gift && !campaign.voucher && !campaign.fastDelivery)) return null;
  return {
    gift: campaign.gift,
    fastDelivery: Boolean(campaign.fastDelivery),
    voucherCode: campaign.voucher?.code || "",
    voucherAmount: campaign.voucher?.amount || 0,
    voucherMinOrder: campaign.voucher?.minOrder || 0,
  };
}

// What the storefront needs to know before checkout.
export function publicStoreConfig() {
  return {
    storeName: env.store.name,
    currency: "INR",
    maxQuantityPerItem: env.store.maxQuantityPerItem,
    shipping: {
      fee: env.store.shippingFee,
      freeAbove: env.store.freeShippingAbove,
    },
    payment: {
      upi: {
        enabled: isUpiAvailable(),
        discountPercent: env.store.upiDiscountPercent,
        delivery: deliveryFor("upi"),
        windowMinutes: env.store.paymentWindowMinutes,
      },
      cod: {
        enabled: isCodAvailable(),
        discountPercent: env.store.codDiscountPercent,
        advance: codAdvanceFor(Infinity), // ₹ paid online to confirm a COD order (0 = none)
        delivery: deliveryFor("cod"),
      },
    },
    support: {
      email: env.store.supportEmail,
      phone: env.store.supportPhone,
      whatsapp: env.store.supportWhatsapp,
    },
    campaign: activeCampaign(),
    seasonSale: activeSeasonSale(),
    states: INDIAN_STATES,
    categories: PRODUCT_CATEGORIES,
  };
}
