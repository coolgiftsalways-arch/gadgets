// Admin → Settings: prepaid (UPI) offer, delivery days, discounts, COD and
// shipping. Saved in the database and used by the shop straight away —
// backend/.env only holds the starting values.
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, Save } from "lucide-react";
import { adminFetch } from "./api";
import "../Admincss/AdminProducts.css";

const field = {
  width: "100%",
  height: 44,
  padding: "0 12px",
  marginTop: 6,
  borderRadius: 8,
  border: "1px solid var(--gad-admin-line, #ddd)",
  background: "var(--gad-admin-panel, #fff)",
  color: "var(--gad-admin-text, #10100e)",
  fontSize: 14,
};
const panelStyle = { display: "grid", gap: 16, padding: "20px 22px", marginBottom: 18 };
const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16 };
const labelStyle = { display: "block", fontSize: 12, fontWeight: 700, letterSpacing: 0.5 };
const hint = { display: "block", marginTop: 4, fontWeight: 400, fontSize: 12, color: "var(--gad-admin-muted, #77766e)", letterSpacing: 0 };
const box = (tone) => ({
  display: "flex",
  gap: 10,
  alignItems: "flex-start",
  padding: 12,
  borderRadius: 10,
  fontSize: 13,
  lineHeight: 1.5,
  background: tone === "ok" ? "rgba(46, 160, 67, .12)" : "rgba(239, 160, 40, .16)",
});

const days = ({ minDays, maxDays }) =>
  `${minDays === maxDays ? maxDays : `${minDays}–${maxDays}`} ${maxDays === 1 ? "day" : "days"}`;
const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

export default function AdminSettings() {
  const [data, setData] = useState(null); // what the server has
  const [form, setForm] = useState(null); // what is on screen
  const [createVoucher, setCreateVoucher] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const take = useCallback((result) => {
    setData(result);
    setForm({ ...result.values });
  }, []);

  useEffect(() => {
    adminFetch("/settings").then(take).catch((err) => setError(err.message));
  }, [take]);

  if (!form) return <div className="gad-products-page"><p>{error || "Loading…"}</p></div>;

  const set = (key, value) => {
    setMessage("");
    setForm((current) => ({ ...current, [key]: value }));
  };
  const changedKeys = Object.keys(form).filter((key) => String(form[key]) !== String(data.values[key]));
  const dirty = changedKeys.length > 0;

  const save = async (reset = []) => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const values = Object.fromEntries(changedKeys.map((key) => [key, form[key]]));
      take(await adminFetch("/settings", { method: "PUT", body: { values, reset, createVoucher } }));
      setMessage(reset.length ? "Back to the .env value." : "Saved — the shop is using these settings now.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // One input. kind: number | text | date | toggle
  const input = (key, label, { kind = "number", help, placeholder, suffix } = {}) => {
    const fromAdmin = data.changed.includes(key);
    const resetLink = fromAdmin && (
      <button
        type="button"
        onClick={() => save([key])}
        disabled={saving || dirty}
        title={dirty ? "Save or undo your other changes first" : `Go back to the .env value (${String(data.defaults[key]) || "empty"})`}
        style={{ marginLeft: 8, border: 0, background: "none", color: "var(--gad-admin-muted, #77766e)", cursor: "pointer", fontSize: 11 }}
      >
        <RotateCcw size={11} /> reset
      </button>
    );

    if (kind === "toggle") {
      return (
        <label style={{ ...labelStyle, display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
          <input type="checkbox" checked={Boolean(form[key])} onChange={(e) => set(key, e.target.checked)} style={{ width: 20, height: 20, flex: "none" }} />
          <span>
            {label}
            {resetLink}
            {help && <small style={hint}>{help}</small>}
          </span>
        </label>
      );
    }
    return (
      <label style={labelStyle}>
        {label}
        {suffix ? ` (${suffix})` : ""}
        {resetLink}
        <input
          style={field}
          type={kind}
          min={kind === "number" ? 0 : undefined}
          value={form[key] ?? ""}
          placeholder={placeholder}
          onChange={(e) => set(key, kind === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)}
        />
        {help && <small style={hint}>{help}</small>}
      </label>
    );
  };

  const panel = (eyebrow, title, children) => (
    <section className="gad-products-panel" style={panelStyle}>
      <div className="gad-products-panel-heading" style={{ padding: 0, margin: 0 }}>
        <div>
          <span className="gad-products-eyebrow">{eyebrow}</span>
          <h2>{title}<span>.</span></h2>
        </div>
      </div>
      {children}
    </section>
  );

  const live = data.campaignLive;
  const voucher = data.voucher;
  const upiFaster = form.upiDeliveryMaxDays < form.codDeliveryMaxDays || !form.codEnabled;

  return (
    <div className="gad-products-page">
      <header className="gad-products-header">
        <div>
          <span className="gad-products-eyebrow">GADGETÉ / STORE</span>
          <h1>SETTINGS<span>.</span></h1>
          <p>Prepaid offer, delivery days, discounts and Cash on Delivery. Changes go live as soon as you save.</p>
        </div>
        <div className="gad-products-header-actions">
          {dirty && (
            <button type="button" className="gad-products-export" onClick={() => setForm({ ...data.values })} disabled={saving}>
              UNDO
            </button>
          )}
          <button type="button" className="gad-products-add" onClick={() => save()} disabled={saving || !dirty}>
            <Save size={17} /> {saving ? "SAVING…" : dirty ? `SAVE (${changedKeys.length})` : "SAVED"}
          </button>
        </div>
      </header>

      {message && <p className="gad-products-note">{message}</p>}
      {error && <p className="gad-product-form-error">{error}</p>}

      {/* What customers see right now */}
      <section className="gad-products-panel" style={panelStyle}>
        <span className="gad-products-eyebrow">LIVE ON THE SHOP NOW</span>
        {live ? (
          <div style={box("ok")}>
            <CheckCircle2 size={18} style={{ flex: "none" }} />
            <span>
              <strong>Prepaid offer is ON.</strong> Banner: “{live.banner}”
              {live.endsAt && <> · ends {live.endsAt}</>}
            </span>
          </div>
        ) : (
          <div style={box("warn")}>
            <AlertTriangle size={18} style={{ flex: "none" }} />
            <span>The prepaid offer is OFF (or has ended). Customers only see the normal UPI discount.</span>
          </div>
        )}
        {!data.razorpayConfigured && (
          <div style={box("warn")}>
            <AlertTriangle size={18} style={{ flex: "none" }} />
            <span>Online payment (Razorpay) isn&apos;t set up on the server, so UPI orders — and this offer — can&apos;t be taken yet.</span>
          </div>
        )}
      </section>

      {panel("UPI / PREPAID ORDERS ONLY", "END OF SEASON SALE", (
        <>
          {input("seasonSaleEnabled", "SEASON SALE IS ON", {
            kind: "toggle",
            help: "Any product at this price when paid by UPI. The normal UPI % is off while the sale runs. Coupons don't stack with it.",
          })}
          <div style={grid}>
            {input("seasonSalePrice", "PRICE FOR ANY PRODUCT", { suffix: "₹" })}
            {input("seasonSaleEndsAt", "LAST DAY OF THE SALE", { kind: "date", help: "Stops by itself at midnight (India time)." })}
          </div>
        </>
      ))}

      {panel("UPI / PREPAID ORDERS ONLY", "PREPAID OFFER", (
        <>
          {input("campaignEnabled", "PREPAID OFFER IS ON", {
            kind: "toggle",
            help: "Shows the top banner, the gift box on the homepage and the offer at checkout.",
          })}
          <div style={grid}>
            {input("campaignFastDelivery", "EXPRESS DELIVERY PROMISE", {
              kind: "toggle",
              help: upiFaster
                ? `“Delivered in ${days({ minDays: form.upiDeliveryMinDays, maxDays: form.upiDeliveryMaxDays })}” for UPI orders (set the days below).`
                : "Not shown: make UPI delivery faster than COD below.",
            })}
            {input("campaignGift", "FREE SURPRISE GIFT", {
              kind: "toggle",
              help: "Orders get a 🎁 ADD GIFT tag so you remember to pack it.",
            })}
          </div>
          <div style={grid}>
            {input("upiDiscountPercent", "UPI DISCOUNT", { suffix: "%", help: "Off every UPI order (0 = none)." })}
            {input("campaignEndsAt", "OFFER ENDS ON", { kind: "date", help: "Leave empty to run until you switch it off." })}
          </div>
          <div style={grid}>
            {input("voucherCode", "NEXT-ORDER VOUCHER CODE", {
              kind: "text",
              placeholder: "e.g. NEXT500",
              help: "Emailed to the customer after they pay. Leave empty for no voucher.",
            })}
            {input("voucherAmount", "VOUCHER VALUE", { suffix: "₹", help: "e.g. 500" })}
            {input("voucherMinOrder", "VOUCHER MIN. ORDER", { suffix: "₹", help: "0 = no minimum" })}
          </div>

          {form.voucherCode && voucher?.code === form.voucherCode && voucher.exists && !voucher.problems.length && (
            <div style={box("ok")}>
              <CheckCircle2 size={18} style={{ flex: "none" }} />
              <span>
                Coupon {voucher.code} is ready: {voucher.type === "flat" ? rupees(voucher.value) : `${voucher.value}%`} off
                {voucher.minOrder ? ` on orders above ${rupees(voucher.minOrder)}` : ""}
                {voucher.paymentMethod === "upi" ? ", UPI only" : ""}. Edit it in Admin → Coupons.
              </span>
            </div>
          )}
          {form.voucherCode && voucher?.code === form.voucherCode && voucher.problems.length > 0 && (
            <div style={box("warn")}>
              <AlertTriangle size={18} style={{ flex: "none" }} />
              <span>
                <strong>Coupon {voucher.code}:</strong> {voucher.problems.join(" ")}
                {voucher.exists && " Fix it in Admin → Coupons."}
              </span>
            </div>
          )}
          {form.voucherCode && (!voucher || voucher.code !== form.voucherCode || !voucher.exists) && (
            <label style={{ ...labelStyle, display: "flex", gap: 10, alignItems: "center", fontWeight: 400 }}>
              <input type="checkbox" checked={createVoucher} onChange={(e) => setCreateVoucher(e.target.checked)} style={{ width: 18, height: 18 }} />
              If coupon {form.voucherCode} doesn&apos;t exist, create it when I save ({rupees(form.voucherAmount)} off, UPI only
              {form.voucherMinOrder ? `, orders above ${rupees(form.voucherMinOrder)}` : ""})
            </label>
          )}

          {input("campaignBanner", "BANNER TEXT (OPTIONAL)", {
            kind: "text",
            placeholder: live?.banner || "Built automatically from the offer",
            help: "Leave empty and it's written for you, e.g. “DELIVERED IN 2 DAYS + FLAT 10% OFF + … ON ALL PREPAID (UPI) ORDERS”.",
          })}
        </>
      ))}

      {panel("PROMISED AT CHECKOUT", "DELIVERY DAYS", (
        <>
          <div style={grid}>
            {input("upiDeliveryMinDays", "UPI — FASTEST", { suffix: "days" })}
            {input("upiDeliveryMaxDays", "UPI — SLOWEST", { suffix: "days", help: "Same as fastest = “in 2 days”." })}
            {input("codDeliveryMinDays", "COD — FASTEST", { suffix: "days" })}
            {input("codDeliveryMaxDays", "COD — SLOWEST", { suffix: "days" })}
          </div>
          <small style={hint}>Only promise what your courier can actually do — UPI orders get a ⚡ SHIP FAST tag in Orders.</small>
        </>
      ))}

      {panel("PAYMENT", "CASH ON DELIVERY", (
        <>
          {input("codEnabled", "OFFER CASH ON DELIVERY", { kind: "toggle", help: "Switch off to take prepaid (UPI) orders only." })}
          <div style={grid}>
            {input("codDiscountPercent", "COD DISCOUNT", { suffix: "%", help: "0 = none." })}
            {input("codAdvance", "COD ADVANCE", { suffix: "₹", help: "Paid online to confirm a COD order; the rest in cash. 0 = none." })}
            {input("paymentWindowMinutes", "TIME TO FINISH A UPI PAYMENT", { suffix: "minutes", help: "16 or more." })}
          </div>
        </>
      ))}

      {panel("SHIPPING & STORE", "OTHER", (
        <>
          <div style={grid}>
            {input("shippingFee", "SHIPPING CHARGE", { suffix: "₹", help: "0 = free shipping." })}
            {input("freeShippingAbove", "FREE SHIPPING ABOVE", { suffix: "₹", help: "0 = never free (when there is a charge)." })}
            {input("maxQuantityPerItem", "MAX QTY PER ITEM")}
            {input("lowStockThreshold", "LOW STOCK ALERT AT")}
          </div>
          <div style={grid}>
            {input("supportEmail", "SUPPORT EMAIL", { kind: "email" })}
            {input("supportPhone", "SUPPORT PHONE", { kind: "text" })}
            {input("supportWhatsapp", "WHATSAPP NUMBER", { kind: "text", help: "With country code, e.g. 919876543210" })}
          </div>
        </>
      ))}

      <p className="gad-products-note">
        Settings with a “reset” link were changed here; the rest still come from backend/.env. The shop picks up changes within about 30 seconds.
      </p>
    </div>
  );
}
