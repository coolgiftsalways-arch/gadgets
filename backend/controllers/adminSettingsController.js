// Admin → Settings: prepaid offer, delivery days, discounts, COD and shipping.
import Coupon from "../models/Coupon.js";
import { env, isRazorpayConfigured } from "../config/env.js";
import { activeCampaign } from "../config/store.js";
import { currentSettings, saveStoreSettings, SETTINGS } from "../services/storeSettings.js";
import { badRequest } from "../utils/httpError.js";

// Is the voucher code a real, usable coupon? (customers are emailed this code)
async function voucherStatus() {
  const code = env.campaign.voucherCode;
  if (!code) return null;
  const coupon = await Coupon.findOne({ code }).lean();
  if (!coupon) return { code, exists: false, problems: ["This coupon doesn't exist yet."] };

  const problems = [];
  const now = new Date();
  if (!coupon.active) problems.push("The coupon is switched off.");
  if (coupon.expiresAt && coupon.expiresAt < now) problems.push("The coupon has expired.");
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) problems.push("The coupon has been used up.");
  if (coupon.type === "flat" && env.campaign.voucherAmount > 0 && coupon.value !== env.campaign.voucherAmount) {
    problems.push(`The coupon gives ₹${coupon.value} off, but the offer promises ₹${env.campaign.voucherAmount}.`);
  }
  return {
    code,
    exists: true,
    type: coupon.type,
    value: coupon.value,
    minOrder: coupon.minOrder,
    paymentMethod: coupon.paymentMethod,
    problems,
  };
}

async function payload() {
  return {
    ...currentSettings(),
    razorpayConfigured: isRazorpayConfigured(),
    campaignLive: activeCampaign(),
    voucher: await voucherStatus(),
  };
}

// GET /api/admin/settings
export async function getSettings(req, res) {
  res.set("Cache-Control", "no-store");
  res.json(await payload());
}

// PUT /api/admin/settings  { values: { key: value, ... }, reset: [key, ...], createVoucher: true }
export async function updateSettings(req, res) {
  const body = req.body || {};
  const known = new Set(SETTINGS.map((s) => s.key));
  const values = Object.fromEntries(
    Object.entries(body.values && typeof body.values === "object" ? body.values : {}).filter(([key]) => known.has(key)),
  );
  const reset = Array.isArray(body.reset) ? body.reset.filter((key) => known.has(key)) : [];

  const result = await saveStoreSettings(values, { reset });
  if (result.errors) throw badRequest(result.errors.join(" "), { errors: result.errors });

  // Make the voucher coupon for the owner if it doesn't exist yet: ₹ flat off, UPI only.
  const { voucherCode, voucherAmount, voucherMinOrder } = env.campaign;
  if (body.createVoucher && voucherCode && voucherAmount > 0 && !(await Coupon.exists({ code: voucherCode }))) {
    await Coupon.create({
      code: voucherCode,
      description: `Prepaid offer: ₹${voucherAmount} off your next UPI order`,
      type: "flat",
      value: voucherAmount,
      minOrder: voucherMinOrder,
      paymentMethod: "upi",
      active: true,
    });
  }

  res.json(await payload());
}
