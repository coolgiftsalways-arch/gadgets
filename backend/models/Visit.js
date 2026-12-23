// One record per visitor per day, for the visitor numbers on the admin dashboard.
// The visitor id is a random code from the shopper's browser — no name, phone,
// email or IP address is stored. Records are deleted after 90 days.
import mongoose from "mongoose";

const visitSchema = new mongoose.Schema({
  day: { type: String, required: true }, // "2026-12-23" in the store's timezone
  visitor: { type: String, required: true },
  views: { type: Number, default: 0 },
  product: { type: Boolean, default: false }, // opened a product page
  checkout: { type: Boolean, default: false }, // opened checkout
  createdAt: { type: Date, default: Date.now },
  lastSeenAt: { type: Date, default: Date.now },
});

visitSchema.index({ day: 1, visitor: 1 }, { unique: true });
visitSchema.index({ lastSeenAt: 1 });
visitSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export default mongoose.models.Visit || mongoose.model("Visit", visitSchema);
