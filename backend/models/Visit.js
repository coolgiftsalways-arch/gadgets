// One record per visitor per day, for Admin → Visitors.
// The visitor id is a random code from the shopper's browser — no name, phone,
// email or IP address is stored. Records are deleted after 90 days.
import mongoose from "mongoose";

const visitSchema = new mongoose.Schema({
  day: { type: String, required: true }, // "2026-12-23" in the store's timezone
  visitor: { type: String, required: true },
  returning: { type: Boolean, default: false }, // had been here on an earlier day
  views: { type: Number, default: 0 },
  pages: [{ _id: false, path: String, at: Date }], // the latest pages opened that day
  source: { type: String, default: "" }, // "Instagram", "Google"… for the first page that day
  campaign: { type: String, default: "" }, // utm_campaign from an ad link
  device: { type: String, default: "" }, // Phone / Tablet / Computer
  os: { type: String, default: "" },
  browser: { type: String, default: "" },
  product: { type: Boolean, default: false }, // opened a product page
  bag: { type: Boolean, default: false }, // had something in the bag
  checkout: { type: Boolean, default: false }, // opened checkout
  ordered: { type: Boolean, default: false }, // saw the "order placed" page
  createdAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now },
});

visitSchema.index({ day: 1, visitor: 1 }, { unique: true });
visitSchema.index({ visitor: 1, day: 1 });
visitSchema.index({ lastSeenAt: 1 });
visitSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export default mongoose.models.Visit || mongoose.model("Visit", visitSchema);
