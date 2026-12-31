import { useCallback, useEffect, useState } from "react";
import { Check, MessageCircle, RotateCcw, Send, ShoppingBag, SkipForward, Users, X } from "lucide-react";
import { adminFetch, formatDateTime, money } from "./api";
import { BUSINESS } from "../data/business";
import { loadStoreConfig } from "../storeConfig";
import { saleFrom, upiUnitPrice } from "../seasonSale";
import "../Admincss/AdminProducts.css";

const FILTERS = [
  ["open", "To follow up"],
  ["contacted", "Contacted"],
  ["dismissed", "Dismissed"],
];

// Keep messages to plain text. Emojis and "smart" punctuation get mangled into broken
// "?" boxes by some WhatsApp clients, so strip them out of every message we send.
function plainText(text) {
  return String(text || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00D7/g, "x")
    .replace(/\uFFFD|\uFE0F|\u200D/g, "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}]/gu, "")
    .replace(/[\uD800-\uDFFF]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

// "MahendRa jadhav" -> "Mahendra". Numbers / junk names fall back to "there".
function firstName(name) {
  const first = (name || "").trim().split(/\s+/)[0] || "";
  if (!/^[A-Za-z][A-Za-z.'-]{1,}$/.test(first)) return "there";
  const clean = first.replace(/\.+$/, "").split(".").pop() || first;
  return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

// "Rs.1,799" — plain "Rs." because some WhatsApp clients mangle the rupee sign.
const rs = (amount) => `Rs.${Math.round(amount).toLocaleString("en-IN")}`;

// Total for one payment method, worked out the same way as the checkout
// (store discount % off the products, then shipping).
function totalFor(subtotal, percent, config) {
  const fee = config?.shipping?.fee || 0;
  const freeAbove = config?.shipping?.freeAbove || 0;
  const shipping = fee && !(freeAbove > 0 && subtotal >= freeAbove) ? fee : 0;
  const discount = Math.round((subtotal * (percent || 0)) / 100);
  return subtotal - discount + shipping;
}

// UPI total for a cart, including the End of Season Sale while it runs.
function upiTotalFor(items, subtotal, config) {
  const normal = totalFor(subtotal, config?.payment?.upi?.discountPercent, config);
  if (!saleFrom(config) || !items.length) return normal;
  const products = items.reduce((sum, i) => sum + upiUnitPrice(i.price || 0, config) * (i.quantity || 1), 0);
  return Math.min(normal, products + totalFor(subtotal, 0, config) - subtotal);
}

// Shoppers who chose COD but stopped at the small online advance: explain it isn't extra.
const droppedAtCodAdvance = (row) => /COD confirmation/i.test(row.stage || "");
function codAdvanceLines(config, hindi = false) {
  const advance = config?.payment?.cod?.advance || 0;
  if (!advance) return [];
  return hindi
    ? [`COD के लिए सिर्फ ${rs(advance)} ऑनलाइन देकर ऑर्डर कन्फर्म करें - यह अलग से नहीं है, बाकी पैसे डिलीवरी पर कैश में।`]
    : [`For COD, just pay ${rs(advance)} online to confirm - it is NOT extra, it comes off your total and you pay the rest in cash at delivery.`];
}

// Coupons that can be put in a message right now: switched on, started, not expired, not used up.
function usableCoupons(list, now = Date.now()) {
  return (list || []).filter(
    (c) =>
      c.active &&
      (!c.startsAt || new Date(c.startsAt).getTime() <= now) &&
      (!c.expiresAt || new Date(c.expiresAt).getTime() > now) &&
      !(c.usageLimit > 0 && c.usedCount >= c.usageLimit),
  );
}

// What the chosen coupon does for this cart, priced the same way as checkout:
// coupon off the products first, then the UPI / COD % off what is left.
// null when there's no coupon or the cart is below the coupon's minimum order.
function couponOffer(coupon, items, subtotal, config) {
  if (!coupon || subtotal <= 0) return null;
  if (coupon.minOrder > 0 && subtotal < coupon.minOrder) return null;
  let off = coupon.type === "percent" ? Math.round((subtotal * coupon.value) / 100) : Math.round(coupon.value);
  if (coupon.type === "percent" && coupon.maxDiscount > 0) off = Math.min(off, coupon.maxDiscount);
  off = Math.max(0, Math.min(off, subtotal - 1));
  if (!off) return null;

  const fee = config?.shipping?.fee || 0;
  const freeAbove = config?.shipping?.freeAbove || 0;
  const shipping = fee && !(freeAbove > 0 && subtotal >= freeAbove) ? fee : 0;
  const after = subtotal - off;
  const priceWith = (percent) => after - Math.round((after * (percent || 0)) / 100) + shipping;

  const upi = config?.payment?.upi;
  const cod = config?.payment?.cod;
  const upiTotal = coupon.paymentMethod !== "cod" && upi?.enabled ? priceWith(upi.discountPercent) : 0;
  const codTotal = coupon.paymentMethod !== "upi" && cod?.enabled ? priceWith(cod.discountPercent) : 0;
  if (!upiTotal && !codTotal) return null;
  // The season sale already beats this coupon (they don't stack), so don't promise it.
  if (saleFrom(config) && upiTotal && upiTotalFor(items, subtotal, config) <= upiTotal) return null;

  return {
    code: coupon.code,
    method: coupon.paymentMethod,
    label: coupon.type === "percent" ? `${coupon.value}% OFF` : `${rs(coupon.value)} OFF`,
    labelHi: coupon.type === "percent" ? `${coupon.value}% की एक्स्ट्रा छूट` : `${rs(coupon.value)} की एक्स्ट्रा छूट`,
    upiTotal,
    codTotal,
    until: coupon.expiresAt
      ? new Date(coupon.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
      : "",
    once: coupon.perCustomerLimit === 1,
  };
}

// "SPECIAL FOR YOU: use code CART for an EXTRA 10% OFF on UPI - only Rs.647 ..."
function couponLines(offer, hindi = false) {
  if (!offer) return [];
  const where = { upi: hindi ? " UPI पर" : " on UPI", cod: hindi ? " कैश ऑन डिलीवरी पर" : " on Cash on Delivery", any: "" }[offer.method] || "";
  const both = offer.upiTotal && offer.codTotal;
  if (hindi) {
    const price = both
      ? `UPI पर सिर्फ ${rs(offer.upiTotal)}, COD पर ${rs(offer.codTotal)}`
      : `सिर्फ ${rs(offer.upiTotal || offer.codTotal)}`;
    const terms = [offer.until ? `${offer.until} तक` : "", offer.once ? "सिर्फ एक बार" : ""].filter(Boolean).join(", ");
    return [
      `आपके लिए खास: कोड ${offer.code} से${where} ${offer.labelHi} - ${price}${terms ? ` (${terms})` : ""}।`,
      "नीचे दिए लिंक से खोलने पर कोड अपने आप लग जाएगा।",
    ];
  }
  const price = both
    ? `UPI only ${rs(offer.upiTotal)}, COD ${rs(offer.codTotal)}`
    : `your price only ${rs(offer.upiTotal || offer.codTotal)}`;
  const terms = [offer.until ? `valid till ${offer.until}` : "", offer.once ? "one time use" : ""].filter(Boolean).join(", ");
  return [
    `SPECIAL FOR YOU: use code ${offer.code} for an EXTRA ${offer.label}${where} - ${price}${terms ? ` (${terms})` : ""}.`,
    "The code is applied automatically when you open the link below.",
  ];
}

// Product page for a one-item cart, otherwise the cart. With a coupon, the link carries
// ?coupon=CODE so the site applies it at checkout without the shopper typing anything.
function cartLink(items, offer) {
  const item = items[0];
  const base =
    item && items.length === 1 ? `https://${BUSINESS.website}/product/${item.slug}` : `https://${BUSINESS.website}/cart`;
  return offer ? `${base}?coupon=${encodeURIComponent(offer.code)}` : base;
}

// Default reminder text for one shopper (the admin reviews / edits it before sending).
// Lists each product with its price, then the UPI (discounted) and COD totals.
function draftMessage(row, config, coupon) {
  const items = row.items || [];
  const lines = items.map(
    (i) => `- ${i.name}${i.quantity > 1 ? ` x${i.quantity}` : ""}: ${rs(i.price * i.quantity)}`,
  );
  const subtotal = items.reduce((sum, i) => sum + (i.price || 0) * (i.quantity || 1), 0);
  const offer = couponOffer(coupon, items, subtotal, config);
  const link = cartLink(items, offer);

  const upi = config?.payment?.upi;
  const cod = config?.payment?.cod;
  const prices = [];
  if (subtotal > 0 && upi?.enabled) {
    const upiTotal = upiTotalFor(items, subtotal, config);
    const codTotal = totalFor(subtotal, cod?.enabled ? cod.discountPercent : 0, config);
    const extras = config?.campaign?.gift ? " + a FREE surprise gift" : "";
    prices.push(
      saleFrom(config)
        ? `END OF SEASON SALE: any product at ${rs(saleFrom(config).price)} or less on UPI${extras}. Your total: only ${rs(upiTotal)}`
        : upi.discountPercent > 0
        ? `Pay online (UPI) and get ${upi.discountPercent}% OFF${extras}: only ${rs(upiTotal)}`
        : `Pay online (UPI): ${rs(upiTotal)}`,
    );
    if (cod?.enabled) {
      prices.push(`Cash on Delivery: ${rs(codTotal)}`);
      if (codTotal > upiTotal) prices.push(`You save ${rs(codTotal - upiTotal)} by paying online.`);
    }
  } else if (cod?.enabled) {
    prices.push("Cash on Delivery is available.");
  }

  return plainText(
    [
      `Hi ${firstName(row.name)}, this is ${BUSINESS.tradeName}. ` +
        (items.length ? `You left these in your cart and they're still available:` : "You left some items in your cart."),
      ...lines,
      ...(prices.length ? ["", ...prices] : []),
      ...(offer ? ["", ...couponLines(offer)] : []),
      ...(droppedAtCodAdvance(row) ? ["", ...codAdvanceLines(config)] : []),
      "",
      `Complete your order here: ${link}`,
      "Any questions? Just reply to this message.",
    ].join("\n"),
  );
}

// Message types the admin can pick for reminders (remembered on this computer).
const TEMPLATES = {
  reminder: "Cart reminder",
  christmas: "Christmas offer (English + Hindi)",
};
const TEMPLATE_KEY = "gad-abandoned-template";
const COUPON_KEY = "gad-abandoned-coupon";

// Christmas offer, English then Hindi in one message. Uses TODAY's product prices
// (prices: slug -> current product), so shoppers see the new, lower price.
function christmasMessage(row, config, prices, coupon) {
  const items = (row.items || []).map((i) => {
    const now = prices?.[i.slug];
    const price = now?.price > 0 ? now.price : i.price || 0;
    return { ...i, oldPrice: i.price || 0, price, name: now?.name || i.name };
  });
  const subtotal = items.reduce((sum, i) => sum + i.price * (i.quantity || 1), 0);
  const offer = couponOffer(coupon, items, subtotal, config);
  const link = cartLink(items, offer);
  const lines = items.map((i) => {
    const qty = i.quantity || 1;
    const was = i.oldPrice > i.price ? ` (was ${rs(i.oldPrice * qty)})` : "";
    return `- ${i.name}${qty > 1 ? ` x${qty}` : ""}: ${rs(i.price * qty)}${was}`;
  });

  const upi = config?.payment?.upi;
  const cod = config?.payment?.cod;
  const campaign = config?.campaign;
  const upiTotal = upi?.enabled ? upiTotalFor(items, subtotal, config) : 0;
  const codTotal = cod?.enabled ? totalFor(subtotal, cod.discountPercent, config) : 0;
  const sale = saleFrom(config);
  const fast = campaign?.fastDelivery || null;
  const days = fast ? (fast.minDays === fast.maxDays ? `${fast.maxDays}` : `${fast.minDays}-${fast.maxDays}`) : "";

  // "30% OFF + FREE surprise gift + delivery in 2 days"
  const perksEn = [
    sale ? `any product at ${rs(sale.price)} or less` : upi?.discountPercent > 0 ? `${upi.discountPercent}% OFF` : "",
    campaign?.gift ? "FREE surprise gift" : "",
    days ? `delivery in ${days} days` : "",
  ].filter(Boolean);
  const perksHi = [
    sale ? `कोई भी प्रोडक्ट ${rs(sale.price)} या उससे कम में` : upi?.discountPercent > 0 ? `${upi.discountPercent}% की छूट` : "",
    campaign?.gift ? "फ्री सरप्राइज़ गिफ्ट" : "",
    days ? `${days} दिन में डिलीवरी` : "",
  ].filter(Boolean);
  const voucher = campaign?.voucher?.amount > 0 ? rs(campaign.voucher.amount) : "";

  const name = firstName(row.name);
  const english = [
    `Hi ${name}, this is ${BUSINESS.tradeName}.`,
    "Our CHRISTMAS OFFER is live and prices have dropped!",
    ...(lines.length ? ["", "Your cart at the new price:", ...lines] : []),
    "",
    ...(upi?.enabled
      ? [`Pay online (UPI)${perksEn.length ? `: ${perksEn.join(" + ")}` : ""} - only ${rs(upiTotal)}`]
      : []),
    ...(voucher && upi?.enabled ? [`Plus a ${voucher} voucher for your next order.`] : []),
    ...(cod?.enabled ? [`Cash on Delivery: ${rs(codTotal)}`] : []),
    ...(offer ? ["", ...couponLines(offer), ""] : []),
    ...(droppedAtCodAdvance(row) ? codAdvanceLines(config) : []),
    "Hurry, the offer is for a limited time only.",
  ];
  const hindi = [
    name === "there" ? "नमस्ते!" : `नमस्ते ${name} जी!`,
    "हमारा क्रिसमस ऑफर शुरू हो गया है और दाम कम हो गए हैं!",
    "",
    ...(upi?.enabled
      ? [`UPI / ऑनलाइन पेमेंट पर${perksHi.length ? ` ${perksHi.join(" + ")}` : ""} - सिर्फ ${rs(upiTotal)}`]
      : []),
    ...(voucher && upi?.enabled ? [`साथ में अगले ऑर्डर के लिए ${voucher} का वाउचर।`] : []),
    ...(cod?.enabled ? [`कैश ऑन डिलीवरी: ${rs(codTotal)}`] : []),
    ...(offer ? ["", ...couponLines(offer, true), ""] : []),
    ...(droppedAtCodAdvance(row) ? codAdvanceLines(config, true) : []),
    "जल्दी करें, ऑफर सीमित समय के लिए है।",
  ];

  return plainText(
    [...english, "", "-----", "", ...hindi, "", `Order here / यहाँ ऑर्डर करें: ${link}`, "Any questions? Just reply. / कोई सवाल हो तो यहीं जवाब दें।"].join("\n"),
  );
}

function whatsappUrl(phone, message) {
  return `https://wa.me/91${phone}?text=${encodeURIComponent(plainText(message))}`;
}

// Bulk sending opens each chat straight in WhatsApp Web (always in the same tab) or in the
// WhatsApp desktop app, so you don't pile up a new tab per shopper.
const BULK_TARGETS = {
  web: { label: "WhatsApp Web", url: (phone, text) => `https://web.whatsapp.com/send?phone=91${phone}&text=${encodeURIComponent(text)}` },
  app: { label: "WhatsApp app", url: (phone, text) => `whatsapp://send?phone=91${phone}&text=${encodeURIComponent(text)}` },
};
const BULK_TARGET_KEY = "gad-abandoned-bulk-target";
const BULK_WINDOW = "gadgete-whatsapp";

function openBulkChat(target, phone, text) {
  const url = (BULK_TARGETS[target] || BULK_TARGETS.web).url(phone, text);
  if (target === "app") {
    window.location.href = url; // hands off to the desktop app, the admin page stays open
    return;
  }
  const win = window.open(url, BULK_WINDOW);
  if (win) win.opener = null;
}

const AdminAbandoned = () => {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("open");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Message being reviewed before it goes out: { row, text } or null.
  const [review, setReview] = useState(null);
  // Store prices settings (UPI / COD discount) for the message text.
  const [config, setConfig] = useState(null);
  // Bulk "send to all" run: { queue: [rows], index, text, sent, skipped } or null.
  const [bulk, setBulk] = useState(null);
  const [bulkTarget, setBulkTarget] = useState(() => localStorage.getItem(BULK_TARGET_KEY) || "web");
  // Which message to draft, and today's product prices (for the offer message).
  const [template, setTemplate] = useState(() =>
    TEMPLATES[localStorage.getItem(TEMPLATE_KEY)] ? localStorage.getItem(TEMPLATE_KEY) : "reminder",
  );
  const [prices, setPrices] = useState({});
  // Coupon to offer in every message ("" = none), remembered on this computer.
  const [coupons, setCoupons] = useState([]);
  const [couponCode, setCouponCode] = useState(() => localStorage.getItem(COUPON_KEY) || "");
  const coupon = coupons.find((c) => c.code === couponCode) || null;
  const chooseCoupon = (code) => {
    setCouponCode(code);
    localStorage.setItem(COUPON_KEY, code);
  };
  const chooseTemplate = (key) => {
    setTemplate(key);
    localStorage.setItem(TEMPLATE_KEY, key);
  };
  const draft = (row) =>
    template === "christmas" ? christmasMessage(row, config, prices, coupon) : draftMessage(row, config, coupon);
  const chooseBulkTarget = (target) => {
    setBulkTarget(target);
    localStorage.setItem(BULK_TARGET_KEY, target);
  };
  useEffect(() => {
    loadStoreConfig().then(setConfig);
    adminFetch("/products")
      .then((data) => setPrices(Object.fromEntries((data.products || []).map((p) => [p.slug, p]))))
      .catch(() => {});
    adminFetch("/coupons")
      .then((data) => setCoupons(usableCoupons(data.coupons)))
      .catch(() => {});
  }, []);

  const load = useCallback(() => {
    adminFetch("/abandoned")
      .then((data) => {
        setRows(data.rows);
        setError("");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (row, status) => {
    setRows((current) => current.map((r) => (r.phone === row.phone ? { ...r, status } : r)));
    await adminFetch(`/abandoned/${row.phone}`, { method: "PATCH", body: { status } }).catch((e) => {
      alert(e.message);
      load();
    });
  };

  const openReview = (row) => setReview({ row, text: draft(row) });

  // Send the reviewed message, mark the shopper contacted and (optionally) move
  // straight on to reviewing the next shopper in the list.
  const sendReviewed = (goNext) => {
    if (!review) return;
    const text = plainText(review.text);
    if (!text) return;
    const { row } = review;
    window.open(whatsappUrl(row.phone, text), "_blank", "noopener,noreferrer");
    if (row.status === "open") setStatus(row, "contacted");
    const list = rows.filter((r) => r.status === filter);
    const next = goNext ? list[list.findIndex((r) => r.phone === row.phone) + 1] : null;
    setReview(next ? { row: next, text: draft(next) } : null);
  };

  // Bulk: the list is fixed when the run starts, so marking people contacted doesn't
  // shift who comes next. Each "Send" opens one chat with the message ready to go.
  // Works on the tab you're looking at: "To follow up" or "Contacted" (message them again).
  const startBulk = () => {
    const queue = bulkRows;
    if (!queue.length) return;
    if (filter === "contacted" && !window.confirm(`Message all ${queue.length} shoppers you already contacted again?`)) return;
    setReview(null);
    setBulk({ queue, index: 0, text: draft(queue[0]), sent: 0, skipped: 0 });
  };

  const bulkAdvance = (sentNow) => {
    setBulk((current) => {
      if (!current) return null;
      const index = current.index + 1;
      const next = current.queue[index];
      return {
        ...current,
        index,
        text: next ? draft(next) : "",
        sent: current.sent + (sentNow ? 1 : 0),
        skipped: current.skipped + (sentNow ? 0 : 1),
      };
    });
  };

  const bulkSend = () => {
    if (!bulk) return;
    const row = bulk.queue[bulk.index];
    const text = plainText(bulk.text);
    if (!row || !text) return;
    openBulkChat(bulkTarget, row.phone, text);
    if (row.status === "open") setStatus(row, "contacted");
    bulkAdvance(true);
  };

  const shown = rows.filter((row) => row.status === filter);
  const openRows = rows.filter((row) => row.status === "open");
  const openValue = openRows.reduce((sum, row) => sum + (row.value || 0), 0);
  const bulkRows = filter === "dismissed" ? [] : shown;

  return (
    <div className="gad-products-page">
      <header className="gad-products-header">
        <div>
          <span className="gad-products-eyebrow">GADGETÉ / RECOVER SALES</span>
          <h1>ABANDONED CARTS<span>.</span></h1>
          <p>
            People who reached checkout in the last 30 days but didn't order. Tap WhatsApp to review and send a friendly reminder,
            then mark them as contacted.
          </p>
        </div>
      </header>

      <section className="gad-products-stats">
        <article className="gad-product-stat-card">
          <span className="gad-product-stat-icon"><ShoppingBag size={19} /></span>
          <small>TO FOLLOW UP</small>
          <strong>{openRows.length}</strong>
          <em>Shoppers who didn't order</em>
        </article>
        <article className="gad-product-stat-card">
          <span className="gad-product-stat-icon"><ShoppingBag size={19} /></span>
          <small>LEFT IN CARTS</small>
          <strong>{money(openValue)}</strong>
          <em>Sales you can still win</em>
        </article>
        <article className="gad-product-stat-card">
          <span className="gad-product-stat-icon"><MessageCircle size={19} /></span>
          <small>CONTACTED</small>
          <strong>{rows.filter((row) => row.status === "contacted").length}</strong>
          <em>Already messaged</em>
        </article>
      </section>

      <section className="gad-products-panel">
        <div className="gad-products-toolbar" style={{ gap: 8, flexWrap: "wrap" }}>
          {FILTERS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              style={{
                padding: "9px 14px",
                borderRadius: 8,
                border: "1px solid currentColor",
                background: filter === key ? "#164e74" : "transparent",
                color: filter === key ? "#fff" : "inherit",
                fontFamily: "inherit",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {label} ({rows.filter((row) => row.status === key).length})
            </button>
          ))}
          <label style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}>
            MESSAGE
            <select
              value={template}
              onChange={(e) => chooseTemplate(e.target.value)}
              style={{ height: 36, padding: "0 8px", borderRadius: 8, border: "1px solid currentColor", background: "transparent", color: "inherit", fontFamily: "inherit", fontSize: 12 }}
            >
              {Object.entries(TEMPLATES).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          <label
            style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}
            title="Adds this coupon to every message, with the shopper's final price. The link applies it at checkout by itself."
          >
            COUPON
            <select
              value={coupon ? couponCode : ""}
              onChange={(e) => chooseCoupon(e.target.value)}
              style={{ height: 36, padding: "0 8px", borderRadius: 8, border: "1px solid currentColor", background: "transparent", color: "inherit", fontFamily: "inherit", fontSize: 12 }}
            >
              <option value="">No coupon</option>
              {coupons.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.type === "percent" ? `${c.value}%` : rs(c.value)} off
                  {c.paymentMethod === "upi" ? " · UPI only" : c.paymentMethod === "cod" ? " · COD only" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={startBulk}
            disabled={!bulkRows.length}
            title={filter === "contacted" ? "Message everyone you already contacted again" : "Go through everyone in To follow up and send each a WhatsApp message"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "9px 14px",
              borderRadius: 8,
              border: 0,
              background: bulkRows.length ? "#25d366" : "#9ca3af",
              color: "#fff",
              fontFamily: "inherit",
              fontSize: 12,
              fontWeight: 700,
              cursor: bulkRows.length ? "pointer" : "not-allowed",
            }}
          >
            <Users size={15} /> {filter === "contacted" ? "SEND AGAIN TO ALL" : "SEND TO ALL"} ({bulkRows.length})
          </button>
        </div>

        {error && <p className="gad-product-form-error">{error}</p>}

        <div className="gad-products-table-wrap">
          <table className="gad-products-table">
            <thead>
              <tr>
                <th>SHOPPER</th>
                <th>CART</th>
                <th>VALUE</th>
                <th>WHEN</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.phone}>
                  <td>
                    <strong>{row.name || "No name yet"}</strong>
                    <small className="gad-product-category">+91 {row.phone}</small>
                    {row.city && <small className="gad-product-category">{row.city}</small>}
                  </td>
                  <td style={{ maxWidth: 320 }}>
                    {row.items.map((item) => (
                      <div key={item.slug}>
                        {item.quantity} × {item.name}
                      </div>
                    ))}
                    <small className="gad-product-category">
                      {row.stage}
                      {row.orderNumber ? ` · ${row.orderNumber}` : ""}
                    </small>
                  </td>
                  <td>{money(row.value)}</td>
                  <td>{formatDateTime(row.at)}</td>
                  <td>
                    <div className="gad-product-actions">
                      <button
                        type="button"
                        onClick={() => openReview(row)}
                        title="Review and send a WhatsApp reminder"
                        aria-label={`WhatsApp ${row.name || row.phone}`}
                        style={{ display: "inline-flex", alignItems: "center", gap: 6, width: "auto", padding: "6px 10px", borderRadius: 8, border: 0, background: "#25d366", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
                      >
                        <MessageCircle size={15} /> WhatsApp
                      </button>
                      {row.status === "open" ? (
                        <>
                          <button type="button" onClick={() => setStatus(row, "contacted")} title="Mark as contacted" aria-label="Mark as contacted">
                            <Check size={15} />
                          </button>
                          <button type="button" className="delete" onClick={() => setStatus(row, "dismissed")} title="Dismiss" aria-label="Dismiss">
                            <X size={15} />
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setStatus(row, "open")} title="Move back to follow up" aria-label="Move back to follow up">
                          <RotateCcw size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && shown.length === 0 && (
            <div className="gad-products-empty">
              <ShoppingBag size={28} />
              <strong>{filter === "open" ? "Nobody to follow up right now" : "Nothing here yet"}</strong>
              <span>Shoppers who type their mobile number at checkout but don't order will show up here.</span>
            </div>
          )}
        </div>
      </section>

      {review && (
        <div className="gad-product-modal-backdrop" onMouseDown={() => setReview(null)}>
          <section className="gad-product-modal" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <header className="gad-product-modal-header">
              <div>
                <span className="gad-products-eyebrow">REVIEW BEFORE SENDING</span>
                <h2>WHATSAPP REMINDER<span>.</span></h2>
              </div>
              <button type="button" onClick={() => setReview(null)} aria-label="Close"><X size={20} /></button>
            </header>

            <form
              className="gad-product-form"
              onSubmit={(e) => {
                e.preventDefault();
                sendReviewed(false);
              }}
            >
              <p style={{ margin: 0 }}>
                To <strong>{review.row.name || "No name yet"}</strong> · +91 {review.row.phone}
                {review.row.items?.length ? ` · ${review.row.items.map((i) => `${i.quantity} x ${i.name}`).join(", ")}` : ""}
              </p>
              <div className="gad-product-fields">
                <label>
                  MESSAGE
                  <textarea
                    rows={template === "christmas" ? 14 : 7}
                    value={review.text}
                    onChange={(e) => setReview({ ...review, text: e.target.value })}
                    autoFocus
                  />
                </label>
              </div>
              <small className="gad-product-category">
                Plain text only - emojis and special symbols are removed automatically so the shopper never sees broken "?" symbols.
              </small>
              <div className="gad-product-form-actions">
                <button type="button" className="secondary" onClick={() => setReview({ ...review, text: draft(review.row) })}>
                  RESET
                </button>
                <button type="button" className="secondary" onClick={() => sendReviewed(true)} disabled={!plainText(review.text)}>
                  SEND & NEXT
                </button>
                <button type="submit" className="primary" disabled={!plainText(review.text)}>
                  <Send size={15} /> SEND ON WHATSAPP
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {bulk && (
        <div className="gad-product-modal-backdrop">
          <section className="gad-product-modal" onMouseDown={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <header className="gad-product-modal-header">
              <div>
                <span className="gad-products-eyebrow">
                  {bulk.index < bulk.queue.length
                    ? `SEND TO ALL · ${bulk.index + 1} OF ${bulk.queue.length}`
                    : "SEND TO ALL · DONE"}
                </span>
                <h2>WHATSAPP REMINDERS<span>.</span></h2>
              </div>
              <button type="button" onClick={() => setBulk(null)} aria-label="Close"><X size={20} /></button>
            </header>

            <div style={{ height: 6, borderRadius: 3, background: "rgba(0,0,0,.1)", overflow: "hidden", margin: "0 0 12px" }}>
              <div
                style={{
                  height: "100%",
                  width: `${Math.round((Math.min(bulk.index, bulk.queue.length) / bulk.queue.length) * 100)}%`,
                  background: "#25d366",
                  transition: "width .2s",
                }}
              />
            </div>

            {bulk.index < bulk.queue.length ? (
              <form
                className="gad-product-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  bulkSend();
                }}
              >
                {(() => {
                  const row = bulk.queue[bulk.index];
                  return (
                    <p style={{ margin: 0 }}>
                      To <strong>{row.name || "No name yet"}</strong> · +91 {row.phone}
                      {row.items?.length ? ` · ${row.items.map((i) => `${i.quantity} x ${i.name}`).join(", ")}` : ""}
                    </p>
                  );
                })()}
                <div className="gad-product-fields">
                  <label>
                    MESSAGE
                    <textarea rows={template === "christmas" ? 14 : 7} value={bulk.text} onChange={(e) => setBulk({ ...bulk, text: e.target.value })} />
                  </label>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
                  <span>Open chats in:</span>
                  {Object.entries(BULK_TARGETS).map(([key, { label }]) => (
                    <label key={key} style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                      <input type="radio" name="bulk-target" checked={bulkTarget === key} onChange={() => chooseBulkTarget(key)} />
                      {label}
                    </label>
                  ))}
                </div>
                <small className="gad-product-category">
                  Each click opens this shopper's chat with the message typed in - press Enter in WhatsApp to send it, then come
                  back here for the next one. Sent: {bulk.sent} · Skipped: {bulk.skipped}
                </small>
                <div className="gad-product-form-actions">
                  <button type="button" className="secondary" onClick={() => setBulk(null)}>
                    STOP
                  </button>
                  <button type="button" className="secondary" onClick={() => bulkAdvance(false)}>
                    <SkipForward size={15} /> SKIP
                  </button>
                  <button type="submit" className="primary" disabled={!plainText(bulk.text)} autoFocus>
                    <Send size={15} /> SEND & NEXT
                  </button>
                </div>
              </form>
            ) : (
              <div className="gad-product-form">
                <p style={{ margin: 0 }}>
                  All done. Sent <strong>{bulk.sent}</strong>
                  {bulk.skipped ? `, skipped ${bulk.skipped}` : ""}. Everyone you sent to is under Contacted.
                </p>
                <div className="gad-product-form-actions">
                  <button type="button" className="primary" onClick={() => setBulk(null)}>
                    CLOSE
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default AdminAbandoned;
