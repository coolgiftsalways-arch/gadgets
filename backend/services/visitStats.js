// Counts website visitors and sums them up for the admin dashboard.
import Order from "../models/Order.js";
import Visit from "../models/Visit.js";
import { env } from "../config/env.js";
import { PLACED_STATUSES } from "../config/store.js";

const ONLINE_MS = 5 * 60 * 1000;

export const dayKey = (date) => new Date(date).toLocaleDateString("en-CA", { timeZone: env.store.timezone });

export async function recordVisit(visitor, page) {
  const now = new Date();
  const seen = { lastSeenAt: now };
  if (page === "product" || page === "checkout") seen[page] = true;

  const save = () =>
    Visit.updateOne(
      { day: dayKey(now), visitor },
      { $inc: { views: 1 }, $set: seen, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );
  try {
    await save();
  } catch (error) {
    // Two pages opened at the same moment both tried to add the record: try once more.
    if (error?.code !== 11000) throw error;
    await save();
  }
}

export const countVisitors = (day) => Visit.countDocuments({ day });

// dayKeys: the days to show, oldest first.
export async function visitSummary(dayKeys, now = new Date()) {
  const inPeriod = { day: { $gte: dayKeys[0], $lte: dayKeys[dayKeys.length - 1] } };

  const [daily, totals, first, online] = await Promise.all([
    Visit.aggregate([{ $match: inPeriod }, { $group: { _id: "$day", visitors: { $sum: 1 } } }]),
    // Someone who comes back on another day is still one visitor.
    Visit.aggregate([
      { $match: inPeriod },
      {
        $group: {
          _id: "$visitor",
          views: { $sum: "$views" },
          product: { $max: "$product" },
          checkout: { $max: "$checkout" },
        },
      },
      {
        $group: {
          _id: null,
          visitors: { $sum: 1 },
          views: { $sum: "$views" },
          product: { $sum: { $cond: ["$product", 1, 0] } },
          checkout: { $sum: { $cond: ["$checkout", 1, 0] } },
        },
      },
    ]),
    Visit.findOne(inPeriod).sort({ createdAt: 1 }).select("createdAt").lean(),
    Visit.countDocuments({ lastSeenAt: { $gte: new Date(now.getTime() - ONLINE_MS) } }),
  ]);

  // Only orders since counting began, so they can be compared with the visitors.
  const orders = { upi: 0, cod: 0 };
  if (first) {
    const rows = await Order.aggregate([
      {
        $match: {
          status: { $in: PLACED_STATUSES.filter((status) => status !== "cancelled") },
          placedAt: { $gte: first.createdAt },
        },
      },
      { $group: { _id: "$payment.method", count: { $sum: 1 } } },
    ]);
    for (const row of rows) orders[row._id] = row.count;
  }

  const byDay = new Map(daily.map((row) => [row._id, row.visitors]));
  const total = totals[0] || {};
  return {
    since: first?.createdAt || null,
    today: byDay.get(dayKeys[dayKeys.length - 1]) || 0,
    online,
    visitors: total.visitors || 0,
    views: total.views || 0,
    product: total.product || 0,
    checkout: total.checkout || 0,
    upiOrders: orders.upi,
    codOrders: orders.cod,
    chart: dayKeys.map((day) => ({ date: day, visitors: byDay.get(day) || 0 })),
  };
}
