// Counts website visitors and sums them up for Admin → Visitors.
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import Visit from "../models/Visit.js";
import { env } from "../config/env.js";
import { PLACED_STATUSES } from "../config/store.js";

const ONLINE_MS = 5 * 60 * 1000;
const PAGES_KEPT = 40;
const RECENT_SHOWN = 100;
const STEPS = ["product", "bag", "checkout", "ordered"];

export const dayKey = (date) => new Date(date).toLocaleDateString("en-CA", { timeZone: env.store.timezone });

// The last `count` days up to and including `day`, oldest first.
export const daysUpTo = (day, count) =>
  Array.from({ length: count }, (_, i) =>
    new Date(Date.parse(`${day}T12:00:00Z`) - (count - 1 - i) * 86400000).toISOString().slice(0, 10),
  );

// path "" = not a new page, just "something was put in the bag".
export async function recordVisit({ visitor, path = "", bag = false, ...info }) {
  const now = new Date();
  const day = dayKey(now);
  const seen = { lastSeenAt: now };
  if (bag) seen.bag = true;
  if (path.startsWith("/product/")) seen.product = true;
  if (path === "/checkout" && bag) seen.checkout = true;
  if (path === "/order-success") seen.ordered = true;

  const update = { $set: seen, $setOnInsert: { createdAt: now, ...info } };
  if (path) {
    update.$inc = { views: 1 };
    update.$push = { pages: { $each: [{ path, at: now }], $slice: -PAGES_KEPT } };
  }

  const save = () => Visit.updateOne({ day, visitor }, update, { upsert: true });
  let result;
  try {
    result = await save();
  } catch (error) {
    // Two pages opened at the same moment both tried to add the record: try once more.
    if (error?.code !== 11000) throw error;
    result = await save();
  }
  if (result.upsertedCount && (await Visit.exists({ visitor, day: { $lt: day } }))) {
    await Visit.updateOne({ day, visitor }, { $set: { returning: true } });
  }
}

export const countVisitors = (day) => Visit.countDocuments({ day });

// How many different visitors there were for each value of a field, biggest first.
const breakdown = (match, field) =>
  Visit.aggregate([
    { $match: match },
    { $group: { _id: { value: `$${field}`, visitor: "$visitor" }, ordered: { $max: "$ordered" } } },
    { $group: { _id: "$_id.value", visitors: { $sum: 1 }, orders: { $sum: { $cond: ["$ordered", 1, 0] } } } },
    { $sort: { visitors: -1, _id: 1 } },
    { $limit: 10 },
  ]).then((rows) => rows.map((row) => ({ name: row._id || "", visitors: row.visitors, orders: row.orders })));

const reached = (steps) => Object.fromEntries(steps.map((step) => [step, { $max: `$${step}` }]));

// The latest visitors, one entry each, with everything they did in the period.
// step: only people who got that far.
async function recentVisitors(inPeriod, step) {
  const latest = await Visit.aggregate([
    { $match: step ? { ...inPeriod, [step]: true } : inPeriod },
    { $group: { _id: "$visitor", last: { $max: "$lastSeenAt" } } },
    { $sort: { last: -1 } },
    { $limit: RECENT_SHOWN },
  ]);
  const docs = await Visit.find({ ...inPeriod, visitor: { $in: latest.map((row) => row._id) } })
    .sort({ day: 1 })
    .lean();

  const byVisitor = new Map(latest.map((row) => [row._id, []]));
  for (const doc of docs) byVisitor.get(doc.visitor)?.push(doc);

  return [...byVisitor].map(([visitor, days]) => {
    const first = days[0];
    const last = days[days.length - 1];
    return {
      id: visitor.slice(0, 6).toUpperCase(),
      source: days.find((d) => d.source)?.source || "",
      campaign: days.find((d) => d.campaign)?.campaign || "",
      device: last.device,
      os: last.os,
      browser: last.browser,
      returning: days.length > 1 || first.returning,
      days: days.length,
      views: days.reduce((sum, d) => sum + d.views, 0),
      ...Object.fromEntries(STEPS.map((name) => [name, days.some((d) => d[name])])),
      firstSeenAt: first.createdAt,
      lastSeenAt: last.lastSeenAt,
      pages: days.flatMap((d) => d.pages || []).slice(-PAGES_KEPT),
    };
  });
}

// dayKeys: the days to count, oldest first. chartKeys: the days in the chart.
export async function visitSummary(dayKeys, { now = new Date(), step = "", chartKeys = dayKeys } = {}) {
  const inPeriod = { day: { $gte: dayKeys[0], $lte: dayKeys[dayKeys.length - 1] } };
  const inChart = { day: { $gte: chartKeys[0], $lte: chartKeys[chartKeys.length - 1] } };
  const filter = STEPS.includes(step) ? step : "";

  const [daily, totals, first, today, online, sources, campaigns, devices, systems, browsers, hours, products, pages, recent] =
    await Promise.all([
      Visit.aggregate([{ $match: inChart }, { $group: { _id: "$day", visitors: { $sum: 1 } } }]),
      // Someone who comes back on another day is still one visitor.
      Visit.aggregate([
        { $match: inPeriod },
        {
          $group: {
            _id: "$visitor",
            views: { $sum: "$views" },
            days: { $sum: 1 },
            returning: { $max: "$returning" },
            ...reached(STEPS),
          },
        },
        {
          $group: {
            _id: null,
            visitors: { $sum: 1 },
            views: { $sum: "$views" },
            returning: { $sum: { $cond: [{ $or: ["$returning", { $gt: ["$days", 1] }] }, 1, 0] } },
            onePage: { $sum: { $cond: [{ $lte: ["$views", 1] }, 1, 0] } },
            ...Object.fromEntries(STEPS.map((name) => [name, { $sum: { $cond: [`$${name}`, 1, 0] } }])),
          },
        },
      ]),
      Visit.findOne(inPeriod).sort({ createdAt: 1 }).select("createdAt").lean(),
      countVisitors(dayKey(now)),
      Visit.countDocuments({ lastSeenAt: { $gte: new Date(now.getTime() - ONLINE_MS) } }),
      breakdown(inPeriod, "source"),
      breakdown({ ...inPeriod, campaign: { $nin: ["", null] } }, "campaign"),
      breakdown(inPeriod, "device"),
      breakdown(inPeriod, "os"),
      breakdown(inPeriod, "browser"),
      Visit.aggregate([
        { $match: inPeriod },
        { $unwind: "$pages" },
        { $group: { _id: { $hour: { date: "$pages.at", timezone: env.store.timezone } }, views: { $sum: 1 } } },
      ]),
      topPages(inPeriod, /^\/product\//),
      topPages(inPeriod, /^\/(?!product\/)/),
      recentVisitors(inPeriod, filter),
    ]);

  // Only orders in these days, and since counting began, so they can be compared with the visitors.
  const orders = { upi: 0, cod: 0 };
  if (first) {
    const rows = await Order.aggregate([
      {
        $match: {
          status: { $in: PLACED_STATUSES.filter((status) => status !== "cancelled") },
          placedAt: { $gte: first.createdAt },
        },
      },
      { $set: { day: { $dateToString: { format: "%Y-%m-%d", date: "$placedAt", timezone: env.store.timezone } } } },
      { $match: inPeriod },
      { $group: { _id: "$payment.method", count: { $sum: 1 } } },
    ]);
    for (const row of rows) orders[row._id] = row.count;
  }

  // Product names for the addresses shown.
  const slugOf = (path) => path.slice("/product/".length);
  const slugs = new Set(products.map((row) => slugOf(row.path)));
  for (const visitor of recent) {
    for (const page of visitor.pages) if (page.path.startsWith("/product/")) slugs.add(slugOf(page.path));
  }
  const named = await Product.find({ slug: { $in: [...slugs] } }).select("slug name").lean();

  const byDay = new Map(daily.map((row) => [row._id, row.visitors]));
  const byHour = new Map(hours.map((row) => [row._id, row.views]));
  const total = totals[0] || {};
  return {
    since: first?.createdAt || null,
    today,
    online,
    visitors: total.visitors || 0,
    views: total.views || 0,
    returning: total.returning || 0,
    onePage: total.onePage || 0,
    product: total.product || 0,
    bag: total.bag || 0,
    checkout: total.checkout || 0,
    upiOrders: orders.upi,
    codOrders: orders.cod,
    chart: chartKeys.map((day) => ({ date: day, visitors: byDay.get(day) || 0 })),
    hours: Array.from({ length: 24 }, (_, hour) => byHour.get(hour) || 0),
    sources,
    campaigns,
    devices,
    systems,
    browsers,
    products,
    pages,
    productNames: Object.fromEntries(named.map((product) => [product.slug, product.name])),
    recent,
  };
}

// Real visitor numbers for the shop page. Totals only, nothing about any one person.
// Worked out at most once a minute, however many shoppers are on the site.
const TRAFFIC_MS = 60 * 1000;
let traffic = { at: 0, request: null };

export function publicTraffic(now = Date.now()) {
  if (!traffic.request || now - traffic.at > TRAFFIC_MS) {
    const request = countTraffic(new Date(now));
    traffic = { at: now, request };
    request.catch(() => {
      if (traffic.request === request) traffic = { at: 0, request: null };
    });
  }
  return traffic.request;
}

async function countTraffic(now) {
  const today = dayKey(now);
  const inWeek = { day: { $gte: daysUpTo(today, 7)[0], $lte: today } };
  const [online, todayCount, week, products] = await Promise.all([
    Visit.countDocuments({ lastSeenAt: { $gte: new Date(now.getTime() - ONLINE_MS) } }),
    countVisitors(today),
    // Someone who comes back on another day is still one visitor.
    Visit.aggregate([{ $match: inWeek }, { $group: { _id: "$visitor" } }, { $count: "visitors" }]),
    Visit.aggregate([
      { $match: { ...inWeek, product: true } },
      { $unwind: "$pages" },
      { $match: { "pages.path": /^\/product\// } },
      { $group: { _id: { path: "$pages.path", visitor: "$visitor" } } },
      { $group: { _id: "$_id.path", visitors: { $sum: 1 } } },
    ]),
  ]);
  return {
    online,
    today: todayCount,
    week: week[0]?.visitors || 0,
    products: Object.fromEntries(products.map((row) => [row._id.slice("/product/".length), row.visitors])),
  };
}

function topPages(inPeriod, pattern) {
  return Visit.aggregate([
    { $match: inPeriod },
    { $unwind: "$pages" },
    { $match: { "pages.path": pattern } },
    { $group: { _id: { path: "$pages.path", visitor: "$visitor" }, views: { $sum: 1 } } },
    { $group: { _id: "$_id.path", visitors: { $sum: 1 }, views: { $sum: "$views" } } },
    { $sort: { visitors: -1, views: -1, _id: 1 } },
    { $limit: 10 },
  ]).then((rows) => rows.map((row) => ({ path: row._id, visitors: row.visitors, views: row.views })));
}
