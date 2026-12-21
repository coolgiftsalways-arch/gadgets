// Customer-facing order endpoints: price check, checkout, the payment screen,
// the "thank you" page and order tracking.
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import { env } from "../config/env.js";
import {
  PLACED_STATUSES,
  STATUS_LABELS,
  advancePaid,
  amountDue,
  isCodAvailable,
  isUpiAvailable,
  activeCampaign,
  priceOrder,
} from "../config/store.js";
import {
  HttpError,
  badRequest,
  conflict,
  notFound,
} from "../utils/httpError.js";
import { normalizeOrderNumber } from "../utils/orderNumber.js";
import {
  email,
  integer,
  isObjectId,
  line,
  phone,
  pincode,
} from "../utils/validate.js";
import * as razorpay from "../services/razorpay.js";
import { checkCoupon, couponDiscountFor } from "../services/couponService.js";
import * as shipway from "../services/shipway.js";
import * as shiprocket from "../services/shiprocket.js";
import { syncFromShiprocket } from "../services/shiprocketShipping.js";
import {
  catchUpFromScans,
  refreshTracking,
  syncFromShipway,
} from "../services/shippingService.js";
import {
  expireOrder,
  markPaid,
  newAccessToken,
  placeCodOrder,
  releaseStock,
  reserveStock,
  saveNewOrder,
  syncPayment,
} from "../services/orderService.js";

const TOKEN_PATTERN = /^[0-9a-f]{32}$/;
const CHECKOUT_KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- the cart ----------

function pickColor(product, wanted) {
  if (!product.colors.length) return "";
  const match = product.colors.find(
    (color) => color.toLowerCase() === String(wanted || "").toLowerCase(),
  );
  return match || product.colors[0];
}

// The size exactly as listed on the product ("ind 8" -> "IND 8"), or "" if not listed.
function pickSize(product, wanted) {
  const sizes = product.sizes || [];
  if (!sizes.length) return "";
  const clean = String(wanted || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  return sizes.find((size) => size.toLowerCase() === clean) || "";
}

// Looks up every cart line in the database. Prices and stock always come from
// here — whatever the browser sent is ignored.
//
// strict = true  (checkout): any problem stops the order.
// strict = false (cart page): problems are reported and quantities trimmed.
async function resolveCart(rawItems, { strict }) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw badRequest("Your cart is empty.", { code: "CART_EMPTY" });
  }
  if (rawItems.length > 40)
    throw badRequest("There are too many items in your cart.");

  const wanted = [];

  for (const raw of rawItems) {
    const productId = isObjectId(raw?.productId) ? raw.productId : "";
    const slug = line(raw?.slug, 80).toLowerCase();
    const quantity = integer(raw?.quantity, { min: 1, max: 1000 });

    if ((!productId && !slug) || quantity === null) {
      if (strict) {
        throw badRequest(
          "An item in your cart could not be read. Please refresh your cart.",
          {
            code: "CART_CHANGED",
          },
        );
      }
      continue;
    }

    wanted.push({
      key: line(raw?.key, 120),
      productId,
      slug,
      quantity,
      color: line(raw?.color, 30),
      size: line(raw?.size, 20),
    });
  }

  const ids = [
    ...new Set(wanted.map((item) => item.productId).filter(Boolean)),
  ];
  const slugs = [...new Set(wanted.map((item) => item.slug).filter(Boolean))];

  const products = await Product.find({
    $or: [{ _id: { $in: ids } }, { slug: { $in: slugs } }],
  });
  const byId = new Map(
    products.map((product) => [product._id.toString(), product]),
  );
  const bySlug = new Map(products.map((product) => [product.slug, product]));

  const maxPerItem = env.store.maxQuantityPerItem;
  const takenPerProduct = new Map();
  const lines = [];
  const problems = [];

  for (const want of wanted) {
    const product = byId.get(want.productId) || bySlug.get(want.slug);

    if (!product || product.status !== "active") {
      problems.push({
        key: want.key,
        code: "UNAVAILABLE",
        message: "An item in your cart is no longer available and was removed.",
      });
      continue;
    }

    // Products with sizes need a valid, available size.
    const size = pickSize(product, want.size);
    if (product.sizes?.length && !size) {
      problems.push({
        key: want.key,
        code: "SIZE_REQUIRED",
        message: `Please choose a size for ${product.name}.`,
      });
      continue;
    }
    if (size && (product.soldOutSizes || []).includes(size)) {
      problems.push({
        key: want.key,
        code: "SIZE_SOLD_OUT",
        message: `${product.name} in size ${size} is sold out. Please pick another size.`,
      });
      continue;
    }

    const id = product._id.toString();
    const alreadyTaken = takenPerProduct.get(id) || 0;
    const available = Math.max(
      0,
      Math.min(maxPerItem, product.stock) - alreadyTaken,
    );

    if (available <= 0) {
      problems.push({
        key: want.key,
        code: product.stock <= 0 ? "SOLD_OUT" : "LIMIT",
        message:
          product.stock <= 0
            ? `${product.name} is sold out.`
            : `You can order up to ${Math.min(maxPerItem, product.stock)} of ${product.name}.`,
      });
      continue;
    }

    let quantity = want.quantity;

    if (quantity > available) {
      problems.push({
        key: want.key,
        code: "QUANTITY_REDUCED",
        message:
          product.stock < maxPerItem
            ? `Only ${product.stock} of ${product.name} left in stock.`
            : `You can order up to ${maxPerItem} of ${product.name}.`,
      });
      quantity = available;
    }

    takenPerProduct.set(id, alreadyTaken + quantity);

    const color = pickColor(product, want.color);
    const existing = lines.find(
      (entry) =>
        entry.product === product &&
        entry.color === color &&
        entry.size === size,
    );

    if (existing) existing.quantity += quantity;
    else lines.push({ key: want.key, product, color, size, quantity });
  }

  if (strict && problems.length) {
    throw conflict(problems[0].message, { code: "CART_CHANGED", problems });
  }

  const subtotal = lines.reduce(
    (sum, entry) => sum + entry.product.price * entry.quantity,
    0,
  );

  return { lines, problems, subtotal };
}

const toOrderItem = ({ product, color, size, quantity }) => ({
  product: product._id,
  name: product.name,
  sku: product.sku,
  slug: product.slug,
  image: product.images[0] || "",
  color,
  size: size || "",
  price: product.price,
  quantity,
});

// POST /api/orders/quote  { items: [{ productId | slug, quantity, color }] }
// The cart and checkout pages call this to show live prices, stock and totals.
export async function quote(req, res) {
  const { lines, problems, subtotal } = await resolveCart(req.body?.items, {
    strict: false,
  });

  // Optional coupon: checked here so the checkout page can show it straight away.
  const { coupon, error: couponError } = await checkCoupon(
    req.body?.couponCode,
    { subtotal },
  );
  const couponDiscount = coupon ? couponDiscountFor(coupon, subtotal) : 0;
  const couponInfo = coupon
    ? {
        code: coupon.code,
        description: coupon.description,
        paymentMethod: coupon.paymentMethod,
        discount: couponDiscount,
      }
    : couponError
      ? { error: couponError }
      : null;

  // A coupon limited to one payment method only applies to that option.
  const optionPrice = (method) =>
    priceOrder(
      subtotal,
      method,
      coupon &&
        (coupon.paymentMethod === "any" || coupon.paymentMethod === method)
        ? couponDiscount
        : 0,
    );

  res.set("Cache-Control", "no-store");
  res.json({
    items: lines.map(({ key, product, color, size, quantity }) => ({
      key,
      productId: product._id.toString(),
      slug: product.slug,
      sku: product.sku,
      name: product.name,
      category: product.category,
      icon: product.icon,
      shortDescription: product.shortDescription,
      image: product.images[0] || "",
      color,
      size: size || "",
      price: product.price,
      compareAtPrice:
        product.compareAtPrice > product.price ? product.compareAtPrice : 0,
      quantity,
      stock: product.stock,
      maxQuantity: Math.min(env.store.maxQuantityPerItem, product.stock),
      lineTotal: product.price * quantity,
    })),
    problems,
    itemCount: lines.reduce((sum, entry) => sum + entry.quantity, 0),
    subtotal,
    coupon: couponInfo,
    options: {
      upi: { enabled: isUpiAvailable(), ...optionPrice("upi") },
      cod: { enabled: isCodAvailable(), ...optionPrice("cod") },
    },
    campaign: activeCampaign(),
  });
}

// ---------- checkout ----------

function cleanCustomer(raw = {}) {
  return {
    firstName: line(raw.firstName, 60),
    lastName: line(raw.lastName, 60),
    // Left as typed when invalid so the model can answer with a clear message.
    email: email(raw.email) || line(raw.email, 254).toLowerCase(),
    phone: phone(raw.phone) || line(raw.phone, 20),
  };
}

function cleanAddress(raw = {}) {
  return {
    line1: line(raw.line1 ?? raw.address1, 200),
    line2: line(raw.line2 ?? raw.address2, 200),
    city: line(raw.city, 80),
    state: line(raw.state, 60),
    pincode: pincode(raw.pincode) || line(raw.pincode, 12),
  };
}

// Ad-matching details for the Meta Conversions API (IP, browser, Meta cookies).
const FBP_PATTERN = /^fb\.\d\.\d{10,13}\.\d{1,25}$/;
const FBC_PATTERN = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]{10,500}$/;
function trackingFrom(req, raw = {}) {
  const fbp = line(raw?.fbp, 120);
  const fbc = line(raw?.fbc, 600);
  const pageUrl = line(raw?.pageUrl, 500);
  return {
    ip: line(req.ip, 64),
    userAgent: line(req.get("user-agent"), 400),
    fbp: FBP_PATTERN.test(fbp) ? fbp : undefined,
    fbc: FBC_PATTERN.test(fbc) ? fbc : undefined,
    pageUrl: /^https?:\/\//i.test(pageUrl) ? pageUrl : undefined,
  };
}

// Where the shopper came from, so links in emails and the redirect after
// payment go back to the same address. Only our own addresses are accepted.
function requestLinks(req) {
  const self = `${req.protocol}://${req.host}`;
  const origin = String(req.get("origin") || "").replace(/\/+$/, "");

  const site =
    origin && (env.clientUrls.includes(origin) || origin === self)
      ? origin
      : env.clientUrl;

  return { site, api: env.serverUrl || self };
}

function checkoutResponse(order) {
  const awaiting = order.status === "awaiting_payment";

  return {
    orderId: order.accessToken,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.payment.method,
    paymentStatus: order.payment.status,
    subtotal: order.subtotal,
    discount: order.discount,
    couponCode: order.coupon?.code || "",
    couponDiscount: order.couponDiscount || 0,
    discountPercent: order.payment.discountPercent,
    shippingFee: order.shippingFee,
    total: order.total,
    delivery: order.delivery,
    advance: order.payment.advance || 0,
    payNow:
      order.payment.method === "cod" ? order.payment.advance || 0 : order.total,
    payOnDelivery:
      order.payment.method === "cod"
        ? order.total - (order.payment.advance || 0)
        : 0,
    paymentUrl: awaiting ? order.payment.linkUrl || null : null,
    expiresAt: awaiting ? order.payment.linkExpiresAt || null : null,
    checkout: awaiting ? popupCheckout(order) : null,
  };
}

// Everything the Razorpay pop-up needs. The phone (and email, if given) are
// sent filled in and hidden, so the shopper isn't asked for them again.
function popupCheckout(order) {
  if (!order.payment.rzpOrderId || !env.razorpay.keyId) return null;
  const amount =
    order.payment.method === "cod" ? order.payment.advance || 0 : order.total;
  return {
    key: env.razorpay.keyId,
    orderId: order.payment.rzpOrderId,
    amount: Math.round(amount * 100),
    currency: "INR",
    name: env.store.name,
    description: `Order ${order.orderNumber}`,
    upiOnly: env.razorpay.upiOnly,
    prefill: {
      name: `${order.customer.firstName} ${order.customer.lastName}`.trim(),
      email: order.customer.email || "",
      contact: order.customer.phone ? `+91${order.customer.phone}` : "",
    },
  };
}

// The same checkout sent twice (double click, flaky network retry) returns
// the order that already exists instead of creating another.
async function existingCheckout(checkoutKey) {
  if (!checkoutKey) return null;

  let order = await Order.findOne({ checkoutKey });

  // The first request may still be creating its payment link.
  for (let tries = 0; order && tries < 12; tries += 1) {
    const linkPending =
      order.status === "awaiting_payment" && !order.payment.linkUrl;
    if (!linkPending) break;
    await sleep(400);
    order = await Order.findOne({ checkoutKey });
  }

  return order;
}

function describeOrder(order) {
  const list = order.items
    .map(
      (item) =>
        `${item.name}${item.size ? ` (${item.size})` : ""} x${item.quantity}`,
    )
    .join(", ");
  if (order.payment.method === "cod") {
    const codNote =
      order.discount > 0
        ? `, ${order.payment.discountPercent}% COD discount applied`
        : "";
    return `${env.store.name} order ${order.orderNumber} — COD advance (rest ₹${(order.total - order.payment.advance).toLocaleString("en-IN")} on delivery${codNote}) — ${list}`;
  }
  const note =
    order.discount > 0
      ? ` (${order.payment.discountPercent}% UPI discount applied)`
      : "";
  return `${env.store.name} order ${order.orderNumber} — ${list}${note}`;
}

// POST /api/orders/checkout
// body: { items, customer, shippingAddress, paymentMethod: "upi" | "cod",
//         expectedTotal?, checkoutKey? }
export async function checkout(req, res) {
  const body = req.body || {};
  const method = ["upi", "cod"].includes(body.paymentMethod)
    ? body.paymentMethod
    : null;

  if (!method) throw badRequest("Please choose a payment method.");

  if (method === "upi" && !isUpiAvailable()) {
    throw new HttpError(
      503,
      isCodAvailable()
        ? "Online payment isn't available right now. Please choose Cash on Delivery."
        : "Online payment isn't available right now. Please try again later.",
    );
  }

  if (method === "cod" && !isCodAvailable()) {
    throw badRequest("Cash on Delivery isn't available. Please pay online.");
  }

  const checkoutKey = CHECKOUT_KEY_PATTERN.test(body.checkoutKey)
    ? body.checkoutKey
    : undefined;

  const repeat = await existingCheckout(checkoutKey);
  if (repeat) return res.json(checkoutResponse(repeat));

  const { lines, subtotal } = await resolveCart(body.items, { strict: true });
  const items = lines.map(toOrderItem);
  const customer = cleanCustomer(body.customer);

  let coupon = null;
  if (body.couponCode) {
    const result = await checkCoupon(body.couponCode, {
      subtotal,
      method,
      phone: customer.phone,
    });
    if (result.error)
      throw badRequest(result.error, { code: "COUPON_INVALID" });
    coupon = result.coupon;
  }

  const price = priceOrder(
    subtotal,
    method,
    couponDiscountFor(coupon, subtotal),
  );

  // The shopper agreed to the total on their screen. If a price changed since
  // the page loaded, show them the new total instead of charging it silently.
  const expectedTotal = integer(body.expectedTotal, { min: 0 });
  if (expectedTotal !== null && expectedTotal !== price.total) {
    throw conflict(
      "Prices in your cart have changed. Please review your order and try again.",
      {
        code: "PRICE_CHANGED",
      },
    );
  }

  const order = new Order({
    orderNumber: "PENDING", // replaced with a real number when saved
    accessToken: newAccessToken(),
    items,
    customer,
    shippingAddress: cleanAddress(body.shippingAddress),
    subtotal: price.subtotal,
    discount: price.discount,
    coupon: coupon
      ? { code: coupon.code, description: coupon.description }
      : undefined,
    couponDiscount: price.couponDiscount,
    shippingFee: price.shippingFee,
    total: price.total,
    payment: {
      method,
      status: "pending",
      discountPercent: price.discountPercent,
      advance: price.advance,
    },
    delivery: price.delivery,
    // UPI, and COD with an advance, wait for an online payment first.
    status: method === "cod" && !price.advance ? "pending" : "awaiting_payment",
    source: /Mobi|Android|iPhone|iPad/i.test(req.get("user-agent") || "")
      ? "Mobile website"
      : "Website",
    links: requestLinks(req),
    checkoutKey,
    tracking: trackingFrom(req, body.tracking),
  });

  // Check the form before touching stock (errors become a 400 with a clear message).
  await order.validate();

  const soldOut = await reserveStock(items);
  if (soldOut) {
    throw conflict(`${soldOut.name} just sold out. Please update your cart.`, {
      code: "CART_CHANGED",
    });
  }
  order.stockReserved = true;

  try {
    if (method === "cod" && !price.advance) {
      await placeCodOrder(order);
      return res.status(201).json(checkoutResponse(order));
    }

    order.timeline.push({
      status: "awaiting_payment",
      message:
        method === "cod"
          ? `Checkout started — waiting for the ₹${price.advance.toLocaleString("en-IN")} COD advance.`
          : "Checkout started — waiting for payment.",
    });
    await saveNewOrder(order);
  } catch (error) {
    await releaseStock(items);

    // Lost a race with an identical request: hand back that order.
    if (error?.code === 11000 && error?.keyPattern?.checkoutKey) {
      const winner = await existingCheckout(checkoutKey);
      if (winner) return res.json(checkoutResponse(winner));
    }

    throw error;
  }

  // One fixed-amount Razorpay payment link: the full total (UPI) or the COD advance.
  try {
    const expiresAt = new Date(
      Date.now() + env.store.paymentWindowMinutes * 60 * 1000,
    );

    const link = await razorpay.createPaymentLink({
      amount: method === "cod" ? order.payment.advance : order.total,
      referenceId: order.orderNumber,
      description: describeOrder(order),
      customer: {
        name: `${order.customer.firstName} ${order.customer.lastName}`.trim(),
        ...(order.customer.email ? { email: order.customer.email } : {}),
        contact: `+91${order.customer.phone}`,
      },
      expiresAt,
      callbackUrl: `${order.links.api}/api/orders/payment-callback`,
      notes: { brand: env.store.name, orderNumber: order.orderNumber },
    });

    // The pop-up checkout on our own page needs a Razorpay order. If that
    // fails the payment link above still works, so don't stop the checkout.
    try {
      const rzpOrder = await razorpay.createOrder({
        amount: method === "cod" ? order.payment.advance : order.total,
        receipt: order.orderNumber,
        notes: { brand: env.store.name, orderNumber: order.orderNumber },
      });
      order.payment.rzpOrderId = rzpOrder.id;
    } catch (error) {
      console.error(
        `Razorpay order error for ${order.orderNumber} (payment link still works):`,
        error.message,
      );
    }

    order.payment.linkId = link.id;
    order.payment.linkUrl = link.short_url;
    order.payment.linkExpiresAt = expiresAt;
    await order.save();
  } catch (error) {
    console.error(
      `Razorpay payment link error for ${order.orderNumber}:`,
      error.message,
    );
    await expireOrder(order._id, {
      cancelLink: false,
      message: "Payment could not be started.",
    });
    throw new HttpError(
      502,
      "We couldn't start the payment. Please try again in a moment.",
    );
  }

  res.status(201).json(checkoutResponse(order));
}

// ---------- payment results ----------

// GET /api/orders/payment-callback
// Razorpay sends the customer's browser here after they pay through the link.
export async function paymentCallback(req, res) {
  const {
    razorpay_payment_id: paymentId,
    razorpay_payment_link_id: linkId,
    razorpay_payment_link_reference_id: referenceId,
    razorpay_payment_link_status: status,
    razorpay_signature: signature,
  } = req.query;

  const allStrings = [paymentId, linkId, referenceId, status, signature].every(
    (value) =>
      typeof value === "string" && value.length > 0 && value.length < 200,
  );

  const order = allStrings
    ? await Order.findOne({ "payment.linkId": linkId })
    : null;
  const site = order?.links?.site || env.clientUrl;

  if (!order) return res.redirect(`${site}/order-failed`);

  // Proves this redirect really came from Razorpay and not a typed-in address.
  const genuine = razorpay.verifyCallbackSignature({
    linkId,
    referenceId,
    status,
    paymentId,
    signature,
  });

  if (!genuine || status !== "paid") {
    return res.redirect(`${site}/order-failed?order=${order.accessToken}`);
  }

  await markPaid(order._id, paymentId);
  res.redirect(`${site}/order-success?order=${order.accessToken}`);
}

// POST /api/orders/:token/verify-payment
// The Razorpay pop-up on our page reports a successful payment here.
export async function verifyPayment(req, res) {
  let order = await findByToken(req.params.token);
  const {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
  } = req.body || {};

  const allStrings = [orderId, paymentId, signature].every(
    (value) => typeof value === "string" && value.length > 0 && value.length < 200,
  );

  const genuine =
    allStrings &&
    orderId === order.payment.rzpOrderId &&
    razorpay.verifyPaymentSignature({ orderId, paymentId, signature });

  if (!genuine) {
    // Not proof on its own — ask Razorpay directly before giving up.
    try {
      order = await syncPayment(order);
    } catch {
      /* keep the order as it is */
    }
  } else {
    await markPaid(order._id, paymentId);
    order = await Order.findById(order._id);
  }

  res.set("Cache-Control", "no-store");
  res.json(statusPayload(order));
}

// POST /api/payments/razorpay/webhook
// Optional but recommended: Razorpay calls this from its own servers, so the
// order is confirmed even if the customer closes the page right after paying.
export async function razorpayWebhook(req, res) {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;

  if (!env.razorpay.webhookSecret) {
    return res
      .status(503)
      .json({ message: "Webhook secret is not configured." });
  }

  if (
    !razorpay.verifyWebhookSignature(rawBody, req.get("x-razorpay-signature"))
  ) {
    return res.status(400).json({ message: "Invalid signature." });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ message: "Invalid payload." });
  }

  // Always answer 200 from here on so Razorpay doesn't keep retrying;
  // anything that goes wrong is logged instead.
  try {
    const link = event?.payload?.payment_link?.entity;
    const payment = event?.payload?.payment?.entity;
    const order =
      link?.id && typeof link.id === "string"
        ? await Order.findOne({ "payment.linkId": link.id })
        : null;

    // Pop-up checkout payments carry the Razorpay order id instead.
    const popupOrder =
      !order && typeof payment?.order_id === "string" && payment.order_id
        ? await Order.findOne({ "payment.rzpOrderId": payment.order_id })
        : null;

    if (
      popupOrder &&
      ["payment.captured", "order.paid"].includes(event.event) &&
      (event.event === "order.paid" || payment?.status === "captured")
    ) {
      await markPaid(popupOrder._id, typeof payment?.id === "string" ? payment.id : "");
    }

    if (order) {
      if (event.event === "payment_link.paid") {
        await markPaid(
          order._id,
          typeof payment?.id === "string" ? payment.id : "",
        );
      } else if (
        ["payment_link.expired", "payment_link.cancelled"].includes(event.event)
      ) {
        await expireOrder(order._id, { cancelLink: false });
      }
    }
  } catch (error) {
    console.error("Razorpay webhook handling failed:", error.message);
  }

  res.json({ ok: true });
}

// ---------- the customer's own order pages ----------

async function findByToken(token) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token))
    throw notFound("Order not found.");
  const order = await Order.findOne({ accessToken: token });
  if (!order) throw notFound("Order not found.");
  return order;
}

const statusPayload = (order) => ({
  orderNumber: order.orderNumber,
  status: order.status,
  paymentStatus: order.payment.status,
  placed: PLACED_STATUSES.includes(order.status),
  expiresAt: order.payment.linkExpiresAt || null,
});

// The payment screen polls every few seconds; ask Razorpay at most this often per order.
const SYNC_EVERY_MS = 2500;
const lastSync = new Map();

function shouldSync(orderId) {
  const key = orderId.toString();
  const now = Date.now();

  if (now - (lastSync.get(key) || 0) < SYNC_EVERY_MS) return false;

  if (lastSync.size > 2000) lastSync.clear();
  lastSync.set(key, now);
  return true;
}

// GET /api/orders/:token/status — "has the payment come through yet?"
export async function orderStatus(req, res) {
  let order = await findByToken(req.params.token);

  if (order.status === "awaiting_payment" && shouldSync(order._id)) {
    try {
      order = await syncPayment(order);
    } catch (error) {
      console.warn(
        `Payment status check failed for ${order.orderNumber}:`,
        error.message,
      );
    }
  }

  res.set("Cache-Control", "no-store");
  res.json(statusPayload(order));
}

// POST /api/orders/:token/cancel-payment — the customer went back to change
// their details. Frees the stock straight away (unless they did pay).
export async function cancelPayment(req, res) {
  let order = await findByToken(req.params.token);

  if (order.status === "awaiting_payment") {
    try {
      order = await syncPayment(order);
    } catch {
      /* fall through and cancel */
    }

    if (order.status === "awaiting_payment") {
      await expireOrder(order._id, {
        message: "Checkout cancelled before payment.",
      });
      order = await Order.findById(order._id);
    }
  }

  res.set("Cache-Control", "no-store");
  res.json(statusPayload(order));
}

const maskEmail = (address = "") => {
  const [name, domain] = address.split("@");
  if (!name || !domain) return "";
  return `${name[0]}${"*".repeat(Math.max(2, Math.min(6, name.length - 1)))}@${domain}`;
};

const addDays = (date, days) =>
  new Date(new Date(date).getTime() + days * 86400000);

const paymentLabel = (order) => {
  if (order.payment.method === "cod") {
    const paid = advancePaid(order);
    return paid
      ? `Cash on Delivery (₹${paid} paid online)`
      : "Cash on Delivery";
  }
  if (order.payment.status === "refunded") return "Paid online — refunded";
  if (order.payment.status === "paid") return "Paid online (UPI)";
  return "Online payment (UPI)";
};

// What a customer may see about an order. No street address, phone or full
// email — the Track Order page only asks for an order number.
function publicOrder(order, { includeEmail = false } = {}) {
  const placedAt = order.placedAt || order.createdAt;

  let estimatedDelivery = null;
  if (order.shipping?.estimatedDelivery) {
    estimatedDelivery = {
      from: order.shipping.estimatedDelivery,
      to: order.shipping.estimatedDelivery,
    };
  } else if (
    order.delivery?.maxDays !== undefined &&
    order.delivery?.maxDays !== null
  ) {
    estimatedDelivery = {
      from: addDays(placedAt, order.delivery.minDays || 0),
      to: addDays(placedAt, order.delivery.maxDays),
    };
  }

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    statusLabel: STATUS_LABELS[order.status] || order.status,
    placed: PLACED_STATUSES.includes(order.status),
    placedAt,
    customer: {
      firstName: order.customer.firstName,
      ...(includeEmail ? { email: maskEmail(order.customer.email) } : {}),
    },
    shipTo: `${order.shippingAddress.city}, ${order.shippingAddress.state} – ${order.shippingAddress.pincode}`,
    payment: {
      method: order.payment.method,
      status: order.payment.status,
      label: paymentLabel(order),
      discountPercent: order.payment.discountPercent,
      advancePaid: advancePaid(order),
      dueOnDelivery:
        order.payment.method === "cod" && order.payment.status !== "paid"
          ? amountDue(order)
          : 0,
    },
    subtotal: order.subtotal,
    discount: order.discount,
    couponCode: order.coupon?.code || "",
    couponDiscount: order.couponDiscount || 0,
    shippingFee: order.shippingFee,
    total: order.total,
    items: order.items.map((item) => ({
      name: item.name,
      slug: item.slug,
      color: item.color,
      size: item.size || "",
      image: item.image,
      price: item.price,
      quantity: item.quantity,
    })),
    delivery: order.delivery,
    estimatedDelivery,
    tracking: {
      courier: order.shipping?.courier || "",
      awb: order.shipping?.awb || "",
      trackingUrl: order.shipping?.trackingUrl || "",
      status: order.shipping?.providerStatus || "",
      shippedAt: order.shipping?.shippedAt || null,
      deliveredAt: order.shipping?.deliveredAt || null,
    },
    // Courier scans from Shipway (newest first), then our own updates.
    courierEvents: (order.shipping?.events || []).map((event) => ({
      message: event.status,
      location: event.location || "",
      date: event.date,
    })),
    timeline: [...order.timeline]
      .filter((entry) => entry.status !== "awaiting_payment")
      .reverse()
      .map((entry) => ({
        status: entry.status,
        message: entry.message,
        location: entry.location || "",
        date: entry.at,
      })),
  };
}

// GET /api/orders/:token — the "thank you" page
export async function getOrder(req, res) {
  const order = await findByToken(req.params.token);

  res.set("Cache-Control", "no-store");
  res.json({ order: publicOrder(order, { includeEmail: true }) });
}

const TRACK_REFRESH_MS = 30 * 60 * 1000;

// GET /api/orders/:orderNumber/tracking — the Track Order page
export async function trackOrder(req, res) {
  const orderNumber = normalizeOrderNumber(req.params.orderNumber);

  if (!orderNumber) {
    throw badRequest(
      "Please enter your order number exactly as shown in your confirmation email (for example GAD-7K3M9QX2).",
    );
  }

  let order = await Order.findOne({
    orderNumber,
    status: { $in: PLACED_STATUSES },
  });

  if (!order) {
    throw notFound(
      "We couldn't find an order with that number. Please check it and try again.",
    );
  }

  // Courier booked in the Shipway dashboard but the AWB not picked up yet:
  // ask Shipway now (at most every 30 minutes per order) instead of waiting for the sweep.
  const waiting = order.shipping || {};
  const waitingStale =
    !waiting.syncedAt ||
    Date.now() - new Date(waiting.syncedAt).getTime() > TRACK_REFRESH_MS;
  if (
    ["pending", "processing"].includes(order.status) &&
    ["shipway", "shiprocket"].includes(waiting.provider) &&
    waiting.pushedAt &&
    !waiting.awb &&
    !waiting.testMode &&
    waitingStale &&
    (waiting.provider === "shiprocket"
      ? shiprocket.isConfigured()
      : shipway.isConfigured())
  ) {
    try {
      order = (
        waiting.provider === "shiprocket"
          ? await syncFromShiprocket(order)
          : await syncFromShipway(order)
      ).order;
    } catch (error) {
      console.warn(
        `${waiting.provider} sync failed for ${order.orderNumber}: ${error.message}`,
      );
    }
  }

  // Fresh courier status when the customer looks (at most every 30 minutes per order).
  const ship = order.shipping || {};
  const onTheWay = ["processing", "shipped", "out_for_delivery"].includes(
    order.status,
  );
  const stale =
    !ship.syncedAt ||
    Date.now() - new Date(ship.syncedAt).getTime() > TRACK_REFRESH_MS;
  const providerReady =
    (ship.provider === "shipway" && shipway.isConfigured()) ||
    (ship.provider === "shiprocket" && shiprocket.isConfigured());
  if (onTheWay && ship.awb && providerReady && !ship.testMode && stale) {
    try {
      order = await refreshTracking(order);
    } catch (error) {
      console.warn(
        `Tracking refresh failed for ${order.orderNumber}: ${error.message}`,
      );
    }
  }

  // Even without a fresh Shipway call, catch up from the scans we already have.
  if (onTheWay && ship.events?.length) {
    try {
      order = await catchUpFromScans(order);
    } catch (error) {
      console.warn(
        `Scan catch-up failed for ${order.orderNumber}: ${error.message}`,
      );
    }
  }

  res.set("Cache-Control", "no-store");
  res.json({ order: publicOrder(order) });
}
