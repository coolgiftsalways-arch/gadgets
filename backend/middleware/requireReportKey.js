// Protects /api/report. Expects "Authorization: Bearer <REPORT_KEY>".
// The key only opens the report: it can't sign in to the admin panel.
import crypto from "node:crypto";
import { env } from "../config/env.js";

const MIN_LENGTH = 32;
const digest = (text) => crypto.createHash("sha256").update(text).digest();

export default function requireReportKey(req, res, next) {
  if (env.reportKey.length < MIN_LENGTH) return res.status(404).json({ message: "The report is switched off." });

  const header = req.get("authorization") || "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!crypto.timingSafeEqual(digest(key), digest(env.reportKey))) {
    return res.status(401).json({ message: "Wrong report key." });
  }

  res.set("Cache-Control", "no-store, private");
  next();
}
