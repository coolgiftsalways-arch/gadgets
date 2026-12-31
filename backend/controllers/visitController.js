import { publicTraffic, recordVisit } from "../services/visitStats.js";
import { cleanPath, deviceOf, sourceOf } from "../utils/visitInfo.js";

const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|preview|lighthouse|headless|python|curl|wget/i;

// POST /api/store/visit
// { visitor, path, bag, utm, campaign, click, referrer } — path "" = only the bag changed
export async function addVisit(req, res) {
  const body = req.body || {};
  const visitor = String(body.visitor || "");
  const ua = req.get("user-agent") || "";
  if (/^[a-z0-9]{16,40}$/.test(visitor) && ua && !BOTS.test(ua)) {
    try {
      await recordVisit({
        visitor,
        path: body.path ? cleanPath(body.path) : "",
        bag: body.bag === true,
        source: sourceOf(body, ua, req.hostname || ""),
        campaign: String(body.campaign || "").replace(/[^\w .|&+-]/g, "").trim().slice(0, 80),
        ...deviceOf(ua),
      });
    } catch (error) {
      console.error("Visit not counted:", error.message); // never the shopper's problem
    }
  }
  res.status(204).end();
}

// GET /api/store/traffic — { online, today, week, products: { slug: visitors this week } }
export async function getTraffic(req, res) {
  const data = await publicTraffic();
  res.set("Cache-Control", "public, max-age=30");
  res.json(data);
}
