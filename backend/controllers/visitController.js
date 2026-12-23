import { recordVisit } from "../services/visitStats.js";

const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|preview|lighthouse|headless|python|curl|wget/i;

// POST /api/store/visit  { visitor, page: "product" | "checkout" | "other" }
export async function addVisit(req, res) {
  const visitor = String(req.body?.visitor || "");
  if (/^[a-z0-9]{16,40}$/.test(visitor) && !BOTS.test(req.get("user-agent") || "bot")) {
    try {
      await recordVisit(visitor, String(req.body?.page || ""));
    } catch (error) {
      console.error("Visit not counted:", error.message); // never the shopper's problem
    }
  }
  res.status(204).end();
}
