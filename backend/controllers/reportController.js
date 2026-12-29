// The read-only business report. It includes customer details, so every field is
// named one by one: login tokens, payment links and IP addresses must never get in.
import Contact from "../models/Contact.js";
import Coupon from "../models/Coupon.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import Review from "../models/Review.js";
import Subscriber from "../models/Subscriber.js";
import Visit from "../models/Visit.js";
import { PLACED_STATUSES, STATUS_LABELS, advancePaid, amountDue } from "../config/store.js";
import { isRto } from "../services/rto.js";
import { dayKey, daysUpTo } from "../services/visitStats.js";
import { badRequest } from "../utils/httpError.js";
import { integer, isObjectId } from "../utils/validate.js";
import { abandonedRows } from "./abandonedController.js";

const ORDERS_PER_PAGE = 500;
// Visits are deleted after 90 days; the oldest days are already incomplete.
const MAX_VISIT_DAYS = 88;
const LIST_LIMIT = 5000;

const itemsText = (items = []) =>
  items
    .map((item) => `${item.quantity} x ${[item.name, item.color, item.size].filter(Boolean).join(", ")}`)
    .join("; ");

const orderRow = (order) => {
  const { customer = {}, shippingAddress: address = {}, payment = {}, shipping = {} } = order;
  return {
    orderNumber: order.orderNumber,
    placed: PLACED_STATUSES.includes(order.status),
    createdAt: order.placedAt || order.createdAt,
    status: STATUS_LABELS[order.status] || order.status,
    name: [customer.firstName, customer.lastName].filter(Boolean).join(" "),
    phone: customer.phone || "",
    email: customer.email || "",
    address: [address.line1, address.line2].filter(Boolean).join(", "),
    city: address.city || "",
    state: address.state || "",
    pincode: address.pincode || "",
    items: itemsText(order.items),
    units: (order.items || []).reduce((sum, item) => sum + item.quantity, 0),
    subtotal: order.subtotal,
    coupon: order.coupon?.code || "",
    couponDiscount: order.couponDiscount || 0,
    discount: order.discount || 0,
    shippingFee: order.shippingFee || 0,
    total: order.total,
    method: payment.method === "cod" ? "COD" : "Prepaid",
    paymentStatus: payment.status || "",
    advancePaid: advancePaid(order),
    dueOnDelivery: payment.method === "cod" ? amountDue(order) : 0,
    paymentId: payment.paymentId || "",
    paidAt: payment.paidAt || payment.advancePaidAt || null,
    refundedAt: payment.refundedAt || null,
    courierService: shipping.provider || "",
    courierOrderNumber: shipping.provider ? shipping.shiprocketOrderNo || shipping.shipwayOrderId || order.orderNumber : "",
    courier: shipping.courier || "",
    awb: shipping.awb || "",
    courierStatus: shipping.providerStatus || "",
    rto: isRto(order),
    shippedAt: shipping.shippedAt || null,
    deliveredAt: shipping.deliveredAt || null,
    cancelReason: order.cancelReason || "",
    attention: order.attention || "",
    adminNote: order.adminNote || "",
    source: order.source || "",
  };
};

// GET /api/report/orders?after=<cursor> — oldest change first. "next" is where to go on
// later: an order that changes moves to the end, so nothing is missed between two calls.
export async function reportOrders(req, res) {
  const after = String(req.query.after || "");
  let filter = {};
  if (after) {
    const [time, id] = after.split("_");
    const at = new Date(Number(time));
    if (!/^\d{1,14}$/.test(time) || Number.isNaN(at.getTime()) || !isObjectId(id)) throw badRequest("Invalid cursor.");
    filter = { $or: [{ updatedAt: { $gt: at } }, { updatedAt: at, _id: { $gt: id } }] };
  }

  const orders = await Order.find(filter)
    .sort({ updatedAt: 1, _id: 1 })
    .limit(ORDERS_PER_PAGE)
    .select("-accessToken -checkoutKey -payment.linkUrl -payment.linkId -tracking -timeline -emails -links")
    .lean();

  const last = orders[orders.length - 1];
  res.json({
    orders: orders.map(orderRow),
    next: last ? `${new Date(last.updatedAt).getTime()}_${last._id}` : after,
    more: orders.length === ORDERS_PER_PAGE,
  });
}

// GET /api/report/visits?days=3 — visitors per day and per source.
export async function reportVisits(req, res) {
  const days = integer(req.query.days ?? 3, { min: 1, max: MAX_VISIT_DAYS });
  if (!days) throw badRequest(`"days" must be 1 to ${MAX_VISIT_DAYS}.`);

  const count = (field) => ({ $sum: { $cond: [`$${field}`, 1, 0] } });
  const rows = await Visit.aggregate([
    { $match: { day: { $gte: daysUpTo(dayKey(new Date()), days)[0] } } },
    {
      $group: {
        _id: { day: "$day", source: "$source" },
        visitors: { $sum: 1 },
        returning: count("returning"),
        views: { $sum: "$views" },
        product: count("product"),
        bag: count("bag"),
        checkout: count("checkout"),
        ordered: count("ordered"),
      },
    },
    { $sort: { "_id.day": 1, "_id.source": 1 } },
  ]);
  res.json({ rows: rows.map(({ _id, ...row }) => ({ day: _id.day, source: _id.source || "", ...row })) });
}

// Units and money per product, from real orders that were not cancelled.
const soldByProduct = (since) =>
  Order.aggregate([
    { $match: { status: { $in: PLACED_STATUSES.filter((status) => status !== "cancelled") }, ...(since && { placedAt: { $gte: since } }) } },
    { $unwind: "$items" },
    {
      $group: {
        _id: "$items.product",
        units: { $sum: "$items.quantity" },
        value: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
      },
    },
  ]).then((rows) => new Map(rows.map((row) => [String(row._id), row])));

// GET /api/report/lists — the short lists, always complete.
export async function reportLists(req, res) {
  const newest = (model) => model.find().sort({ createdAt: -1 }).limit(LIST_LIMIT).lean();
  const [products, sold, sold30, coupons, abandoned, reviews, messages, subscribers] = await Promise.all([
    Product.find().sort({ sortOrder: 1, createdAt: 1 }).lean(),
    soldByProduct(),
    soldByProduct(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
    newest(Coupon),
    abandonedRows(),
    newest(Review),
    newest(Contact),
    newest(Subscriber),
  ]);

  res.json({
    products: products.map((p) => ({
      name: p.name,
      sku: p.sku,
      category: p.category,
      price: p.price,
      compareAtPrice: p.compareAtPrice || 0,
      stock: p.stock,
      status: p.status,
      units30: sold30.get(String(p._id))?.units || 0,
      units: sold.get(String(p._id))?.units || 0,
      value: sold.get(String(p._id))?.value || 0,
    })),
    coupons: coupons.map((c) => ({
      code: c.code,
      description: c.description,
      type: c.type,
      value: c.value,
      maxDiscount: c.maxDiscount,
      minOrder: c.minOrder,
      paymentMethod: c.paymentMethod,
      usedCount: c.usedCount,
      usageLimit: c.usageLimit,
      expiresAt: c.expiresAt || null,
      active: c.active,
    })),
    abandoned: abandoned.map((a) => ({
      at: a.at,
      stage: a.stage,
      name: a.name || "",
      phone: a.phone,
      city: a.city || "",
      items: itemsText(a.items),
      value: a.value || 0,
      orderNumber: a.orderNumber || "",
      followUp: a.status,
    })),
    reviews: reviews.map((r) => ({
      createdAt: r.createdAt,
      product: r.productName,
      rating: r.rating,
      name: r.name,
      city: r.city,
      text: r.text,
      verified: r.verified,
      status: r.status,
    })),
    messages: messages.map((m) => ({
      createdAt: m.createdAt,
      name: m.name,
      email: m.email,
      phone: m.phone,
      topic: m.topic,
      orderNumber: m.orderNumber,
      message: m.message,
      read: m.read,
    })),
    subscribers: subscribers.map((s) => ({ createdAt: s.createdAt, email: s.email })),
  });
}
