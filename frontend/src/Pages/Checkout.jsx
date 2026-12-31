import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { QRCodeCanvas } from "qrcode.react";
import {
  ArrowRight,
  LockKeyhole,
  Smartphone,
  Banknote,
  ChevronDown,
  ShoppingBag,
  RefreshCw,
  Download,
  Gift,
  Zap,
  Ticket,
  Truck,
  CheckCircle2,
} from "lucide-react";
import {
  api,
  cartToApiItems,
  daysLabel,
  deliveryWindow,
  formatPrice,
  getCart,
  imageUrl,
} from "../shopApi";
import FairyLights from "../components/FairyLights";
import GoldStars from "../components/GoldStars";
import { SaleStrip } from "../components/ShopSale";
import "../Style/Checkout.css";
import "../Style/NewYearCheckout.css";
import SavingsCelebration from "../components/SavingsCelebration";
import { loadStoreConfig } from "../storeConfig";
import { STATES } from "../data/indianStates";

const newKey = () =>
  (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`).replace(
    /[^A-Za-z0-9_-]/g,
    "",
  );


function savedCoupon() {
  try {
    return sessionStorage.getItem("ge_coupon") || "";
  } catch {
    return "";
  }
}
function forgetCoupon() {
  try {
    sessionStorage.removeItem("ge_coupon");
  } catch {
    // ignore
  }
}

const Checkout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [cart] = useState(getCart);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  // Bumped to fetch fresh prices (e.g. a sale ended while this page was open).
  const [quoteVersion, setQuoteVersion] = useState(0);
  // Code from a ?coupon= link (abandoned-cart message) is applied straight away.
  const [couponInput, setCouponInput] = useState(savedCoupon);
  const [couponCode, setCouponCode] = useState(savedCoupon);
  // Starts on the option picked on the product page (UPI unless COD was chosen there).
  const codPreselected = location.state?.paymentMethod === "cod";
  const [paymentMethod, setPaymentMethod] = useState(
    codPreselected ? "cod" : "upi",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [upiOrder, setUpiOrder] = useState(null);
  const checkoutKey = useRef(newKey());
  // Each bump plays the full-screen "you saved" confetti again (0 = not showing).
  const [celebration, setCelebration] = useState(0);
  const celebratedOnLoad = useRef(false);

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    address1: "",
    address2: "",
    city: "",
    state: "",
    pincode: "",
  });

  const items = useMemo(() => cartToApiItems(cart), [cart]);

  // Real prices and stock from the server.
  useEffect(() => {
    if (!items.length) return;
    api("/orders/quote", { body: { items, couponCode } })
      .then((data) => {
        setQuote(data);
        if (!data.options.upi.enabled) setPaymentMethod("cod");
        // Unless COD was chosen on the product page, UPI is picked by default, so
        // celebrate its saving once as checkout opens (before the shopper starts typing). Not again on coupon / cart changes.
        else if (
          !celebratedOnLoad.current &&
          !codPreselected &&
          data.options.upi.discount > 0
        ) {
          celebratedOnLoad.current = true;
          setCelebration((n) => n + 1);
        }
      })
      .catch((err) => setQuoteError(err.message));
  }, [items, couponCode, codPreselected, quoteVersion]);

  // Once a valid mobile number is typed, save the cart so the store can follow up
  // on WhatsApp if the shopper leaves without ordering. Never blocks checkout.
  const { firstName, lastName, phone, email, city, state } = form;
  useEffect(() => {
    if (!/^[6-9]\d{9}$/.test(phone) || !items.length) return undefined;
    const timer = setTimeout(() => {
      api("/orders/lead", {
        body: { phone, firstName, lastName, email, city, state, items },
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [phone, firstName, lastName, email, city, state, items]);

  // Meta Pixel: InitiateCheckout once, with the server-confirmed total.
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !cart.length || !quote) return;
    checkoutTracked.current = true;
    try {
      if (typeof window.fbq !== "function") return;
      const ids = (quote.items || []).map((item) => String(item.slug));
      window.fbq("track", "InitiateCheckout", {
        content_ids: ids,
        content_type: "product",
        num_items: quote.itemCount || ids.length,
        value:
          Number(quote.options?.upi?.total ?? quote.options?.cod?.total) || 0,
        currency: "INR",
      });
    } catch {
      /* never let tracking break checkout */
    }
  }, [cart, quote]);

  const coupon = quote?.coupon;
  // A coupon limited to one payment method only counts for that option.
  const couponApplies =
    coupon?.code &&
    (coupon.paymentMethod === "any" || coupon.paymentMethod === paymentMethod);

  const option = quote?.options?.[paymentMethod];

  // UPI saving to celebrate. The banner remounts each time UPI is picked, so the 🎉 burst replays.
  const upiSaving = quote?.options?.upi?.enabled
    ? quote.options.upi.discount || 0
    : 0;

  const handleChange = (event) => {
    const { name } = event.target;
    let { value } = event.target;
    if (name === "phone") value = value.replace(/\D/g, "").slice(0, 10);
    if (name === "pincode") {
      value = value.replace(/\D/g, "").slice(0, 6);
      // Fill in city and state from the PIN code.
      if (/^[1-9]\d{5}$/.test(value)) {
        api(`/store/pincode/${value}`)
          .then(({ city, state }) =>
            setForm((f) => ({
              ...f,
              city: f.city || city,
              state:
                f.state ||
                STATES.find(
                  (s) => s.toLowerCase() === String(state).toLowerCase(),
                ) ||
                f.state,
            })),
          )
          .catch(() => {});
      }
    }
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!/^[6-9]\d{9}$/.test(form.phone))
      return setError("Please enter a valid 10-digit Indian mobile number.");
    if (!/^[1-9]\d{5}$/.test(form.pincode))
      return setError("Please enter a valid 6-digit PIN code.");

    setLoading(true);
    try {
      const order = await api("/orders/checkout", {
        body: {
          items,
          paymentMethod,
          couponCode: couponApplies ? coupon.code : undefined,
          checkoutKey: checkoutKey.current,
          expectedTotal: option?.total,
          tracking: metaTracking(),
          customer: {
            firstName: form.firstName,
            lastName: form.lastName,
            email: form.email,
            phone: form.phone,
          },
          shippingAddress: {
            line1: form.address1,
            line2: form.address2,
            city: form.city,
            state: form.state,
            pincode: form.pincode,
          },
        },
      });

      if (order.paymentMethod === "cod" && !order.paymentUrl) {
        navigate(`/order-success?order=${order.orderId}`);
      } else {
        setUpiOrder(order);
        window.scrollTo({ top: 0, behavior: "smooth" });
        // Everyone goes straight to Razorpay — no extra screen to understand.
        // If they come back, the Pay page (QR + Pay button) is still here.
        if (order.paymentUrl) window.location.assign(order.paymentUrl);
      }
    } catch (err) {
      setError(err.message);
      if (err.code === "PRICE_CHANGED") setQuoteVersion((n) => n + 1);
      checkoutKey.current = newKey();
    } finally {
      setLoading(false);
    }
  };

  if (!cart.length) {
    return (
      <main className="ge-checkout-page ny-pages">
        <GoldStars />
        <FairyLights />
        <div className="ge-checkout-empty">
          <ShoppingBag size={55} />
          <h1>
            Your cart is <span>empty.</span>
          </h1>
          <p>Add some products before proceeding to checkout.</p>
          <Link to="/shop" className="ge-place-order">
            EXPLORE PRODUCTS <ArrowRight size={20} />
          </Link>
        </div>
      </main>
    );
  }

  if (upiOrder) {
    return (
      <UpiPayment
        order={upiOrder}
        onCancel={() => {
          api(`/orders/${upiOrder.orderId}/cancel-payment`, {
            method: "POST",
          }).catch(() => {});
          checkoutKey.current = newKey();
          setUpiOrder(null);
        }}
      />
    );
  }

  const field = (name, label, { wrapClass = "", ...props } = {}) => (
    <div className={`ge-form-group ${wrapClass}`}>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        value={form[name]}
        onChange={handleChange}
        {...props}
      />
    </div>
  );

  return (
    <main className="ge-checkout-page ny-pages">
      <GoldStars />
      <FairyLights />
      <div className="ge-checkout-breadcrumb">
        <Link to="/">HOME</Link>
        <span>›</span>
        <Link to="/cart">CART</Link>
        <span>›</span>
        <strong>CHECKOUT</strong>
      </div>

      <section className="ge-checkout-heading">
        <h1>
          Check<span>out.</span>
        </h1>
        <div className="ge-checkout-heading-description">
          Complete your order
          <br />
          in a few simple steps.
        </div>
        <div className="ge-checkout-steps">
          <div className="ge-step active">
            <span>1</span>DETAILS
          </div>
          <i />
          <div className="ge-step">
            <span>2</span>PAYMENT
          </div>
          <i />
          <div className="ge-step">
            <span>3</span>CONFIRM
          </div>
        </div>
      </section>

      <SaleStrip />

      <form className="ge-checkout-layout" onSubmit={handleSubmit}>
        <section className="ge-shipping-card">
          <h2>
            Shipping <span>details.</span>
          </h2>
          <p className="ge-shipping-subtitle">
            Where should we deliver your order?
          </p>

          <div className="ge-form-grid">
            {field("firstName", "First Name *", {
              required: true,
              autoComplete: "given-name",
            })}
            {field("lastName", "Last Name (optional)", {
              autoComplete: "family-name",
            })}
            <div className="ge-form-group">
              <label htmlFor="phone">Phone Number *</label>
              <div className="ge-phone-input">
                <span>+91</span>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="98765 43210"
                  value={form.phone}
                  onChange={handleChange}
                  required
                  autoComplete="tel-national"
                />
              </div>
            </div>
            {field("email", "Email Address (optional)", {
              type: "email",
              autoComplete: "email",
              placeholder: "For your order confirmation",
            })}
            {field("pincode", "PIN Code *", {
              inputMode: "numeric",
              required: true,
              autoComplete: "postal-code",
              placeholder: "400001",
            })}
            {field("address1", "Address Line 1 *", {
              required: true,
              autoComplete: "address-line1",
              placeholder: "House number, street name",
            })}
            {field("address2", "Address Line 2", {
              autoComplete: "address-line2",
              placeholder: "Apartment, landmark, area",
            })}
            {field("city", "City *", {
              required: true,
              autoComplete: "address-level2",
            })}
            <div className="ge-form-group">
              <label htmlFor="state">State *</label>
              <div className="ge-select-wrapper">
                <select
                  id="state"
                  name="state"
                  value={form.state}
                  onChange={handleChange}
                  required
                >
                  <option value="">Select State</option>
                  {STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <ChevronDown size={19} />
              </div>
            </div>
          </div>
        </section>

        <aside className="ge-checkout-right">
          <section className="ge-order-summary">
            <div className="ge-summary-heading">
              <h2>
                Order <span>summary.</span>
              </h2>
              <strong>
                {String(quote?.itemCount ?? 0).padStart(2, "0")}{" "}
                <small>ITEMS</small>
              </strong>
            </div>

            {quoteError && <p>{quoteError}</p>}
            {quote?.problems?.map((p, i) => (
              <p key={i} style={{ color: "#eff04c", fontSize: 13 }}>
                ⚠ {p.message}
              </p>
            ))}

            <div className="ge-checkout-products">
              {(quote?.items || []).map((item) => (
                <div
                  className="ge-checkout-product"
                  key={`${item.slug}-${item.color}-${item.size || ""}`}
                >
                  <div className="ge-checkout-product-image">
                    {item.image ? (
                      <img src={imageUrl(item.image)} alt={item.name} />
                    ) : (
                      <ShoppingBag size={25} />
                    )}
                  </div>
                  <div className="ge-checkout-product-info">
                    <h3>{item.name}</h3>
                    <p>
                      Color: {item.color || "Standard"}
                      {item.size ? ` · Size: ${item.size}` : ""}
                    </p>
                  </div>
                  <span className="ge-checkout-quantity">
                    × {item.quantity}
                  </span>
                  <strong className="ge-checkout-price">
                    {formatPrice(item.lineTotal)}
                  </strong>
                </div>
              ))}
            </div>

            <div className="ge-checkout-summary-divider" />

            {/* COUPON */}
            <div style={{ display: "flex", gap: 8, margin: "4px 0 10px" }}>
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Coupon code"
                aria-label="Coupon code"
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 42,
                  padding: "0 12px",
                  borderRadius: 8,
                  border: "1px solid rgba(247,238,220,.4)",
                  background: "transparent",
                  color: "#fff",
                  fontSize: 15,
                  textTransform: "uppercase",
                }}
              />
              {coupon?.code ? (
                <button
                  type="button"
                  onClick={() => {
                    setCouponCode("");
                    setCouponInput("");
                    forgetCoupon();
                  }}
                  style={{
                    height: 42,
                    padding: "0 14px",
                    borderRadius: 8,
                    border: "1px solid #fff",
                    background: "transparent",
                    color: "#fff",
                    fontWeight: 700,
                  }}
                >
                  REMOVE
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCouponCode(couponInput.trim())}
                  disabled={!couponInput.trim()}
                  style={{
                    height: 42,
                    padding: "0 16px",
                    borderRadius: 8,
                    border: 0,
                    background: "#ffdf94",
                    color: "#1b2247",
                    fontWeight: 700,
                  }}
                >
                  APPLY
                </button>
              )}
            </div>
            {coupon?.error && (
              <p style={{ color: "#ffb4ab", fontSize: 13, marginBottom: 8 }}>
                {coupon.error}
              </p>
            )}
            {couponApplies &&
              option?.seasonSalePrice > 0 && (
                <p style={{ color: "#eff04c", fontSize: 13, marginBottom: 8 }}>
                  The season sale price is already lower than with {coupon.code},
                  so you get the sale price. Your coupon stays unused.
                </p>
              )}
            {coupon?.code && !couponApplies && (
              <p style={{ color: "#ffb4ab", fontSize: 13, marginBottom: 8 }}>
                {coupon.code} only works with{" "}
                {coupon.paymentMethod === "upi"
                  ? "online (UPI) payment"
                  : "Cash on Delivery"}
                .
              </p>
            )}

            <div className="ge-checkout-summary-row">
              <span>Subtotal</span>
              <strong>{formatPrice(option?.subtotal)}</strong>
            </div>
            {option?.couponDiscount > 0 && (
              <div className="ge-checkout-summary-row">
                <span>Coupon {coupon?.code}</span>
                <strong className="ge-free-shipping">
                  −{formatPrice(option.couponDiscount)}
                </strong>
              </div>
            )}
            {option?.discount > 0 && (
              <div className="ge-checkout-summary-row">
                <span>
                  {option.seasonSalePrice
                    ? "New Year Sale (UPI)"
                    : `${paymentMethod === "cod" ? "COD" : "UPI"} discount (${option.discountPercent}%)`}
                </span>
                <strong className="ge-free-shipping">
                  −{formatPrice(option.discount)}
                </strong>
              </div>
            )}
            <div className="ge-checkout-summary-row">
              <span>Shipping</span>
              <strong className="ge-free-shipping">
                {option?.shippingFee ? formatPrice(option.shippingFee) : "FREE"}
              </strong>
            </div>
            <div className="ge-checkout-summary-divider" />
            <div className="ge-checkout-total">
              <span>Total</span>
              <strong>{formatPrice(option?.total)}</strong>
            </div>
            {paymentMethod === "cod" && option?.advance > 0 && (
              <div className="ge-cod-split">
                <div>
                  <span>Pay now to confirm (part of the total, not extra)</span>
                  <strong>{formatPrice(option.advance)}</strong>
                </div>
                <div>
                  <span>Pay in cash on delivery</span>
                  <strong>{formatPrice(option.payOnDelivery)}</strong>
                </div>
              </div>
            )}
            {option?.delivery && (
              <p style={{ fontSize: 12, marginTop: 8 }}>
                Estimated delivery: {deliveryWindow(option.delivery)}
              </p>
            )}
          </section>

          <section className="ge-payment-card ge-payment-card--featured">
            <div className="ge-payment-heading ge-payment-heading--animated">
              <h2>
                Payment <span>method.</span>
              </h2>
              <small>CHOOSE HOW YOU'D LIKE TO PAY.</small>
            </div>

            {quote?.options?.upi?.enabled && (
              <label
                className={`ge-pay-card ge-pay-card--upi ${paymentMethod === "upi" ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === "upi"}
                  onChange={() => {
                    setPaymentMethod("upi");
                    if (quote.options.upi.discount > 0)
                      setCelebration((n) => n + 1);
                  }}
                />
                {quote.options.upi.discount > 0 && (
                  <span className="ge-pay-ribbon">
                    {quote.options.upi.seasonSalePrice
                      ? "NEW YEAR SALE PRICE"
                      : `BEST PRICE · ${quote.options.upi.discountPercent}% OFF`}
                  </span>
                )}
                <span className="ge-pay-card-head">
                  <span className="ge-custom-radio" />
                  <span className="ge-pay-card-icon">
                    <Smartphone size={20} />
                  </span>
                  <span className="ge-pay-card-title">
                    <strong>Pay Online (UPI)</strong>
                    <small>GPay · PhonePe · Paytm · Cards</small>
                  </span>
                  <span className="ge-pay-card-price">
                    <strong>{formatPrice(quote.options.upi.total)}</strong>
                    {quote.options.upi.discount > 0 && (
                      <s>{formatPrice(quote.options.upi.subtotal)}</s>
                    )}
                  </span>
                </span>

                {(quote.options.upi.discount > 0 ||
                  quote.campaign?.fastDelivery ||
                  quote.campaign?.gift ||
                  quote.campaign?.voucher) && (
                  <span className="ge-pay-perks-row">
                    {quote.options.upi.discount > 0 && (
                      <span className="ge-pay-chip ge-pay-chip--save">
                        Save {formatPrice(quote.options.upi.discount)}
                      </span>
                    )}
                    {quote.campaign?.fastDelivery && (
                      <span className="ge-pay-chip">
                        <Zap size={13} /> Delivered in{" "}
                        {daysLabel(quote.campaign.fastDelivery)}
                      </span>
                    )}
                    {quote.campaign?.gift && (
                      <span className="ge-pay-chip">
                        <Gift size={13} /> Free surprise gift
                      </span>
                    )}
                    {quote.campaign?.voucher && (
                      <span className="ge-pay-chip">
                        <Ticket size={13} />{" "}
                        {formatPrice(quote.campaign.voucher.amount)} off next
                        order
                      </span>
                    )}
                  </span>
                )}
              </label>
            )}

            {quote?.options?.cod?.enabled && (
              <label
                className={`ge-pay-card ge-pay-card--cod ${paymentMethod === "cod" ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === "cod"}
                  onChange={() => setPaymentMethod("cod")}
                />
                <span className="ge-pay-card-head">
                  <span className="ge-custom-radio" />
                  <span className="ge-pay-card-icon">
                    <Banknote size={20} />
                  </span>
                  <span className="ge-pay-card-title">
                    <strong>Cash on Delivery</strong>
                    <small>
                      {quote.options.cod.advance > 0
                        ? `${formatPrice(quote.options.cod.advance)} now · rest in cash`
                        : "Pay in cash at your door"}
                      {quote.options.cod.discountPercent > 0 &&
                        ` · ${quote.options.cod.discountPercent}% off`}
                    </small>
                  </span>
                  <span className="ge-pay-card-price">
                    <strong>{formatPrice(quote.options.cod.total)}</strong>
                  </span>
                </span>
                <span className="ge-pay-perks-row">
                  <span className="ge-pay-chip ge-pay-chip--muted">
                    <Truck size={13} /> Delivered in{" "}
                    {daysLabel(quote.options.cod.delivery)}
                  </span>
                </span>

                {paymentMethod === "cod" && quote.options.cod.advance > 0 && (
                  <span className="ge-cod-split-card">
                    <span className="ge-cod-split-steps">
                      <span>
                        <small>Pay now (online)</small>
                        <strong>{formatPrice(quote.options.cod.advance)}</strong>
                      </span>
                      <em>+</em>
                      <span>
                        <small>Pay at delivery (cash)</small>
                        <strong>
                          {formatPrice(quote.options.cod.payOnDelivery)}
                        </strong>
                      </span>
                      <em>=</em>
                      <span>
                        <small>Total</small>
                        <strong>{formatPrice(quote.options.cod.total)}</strong>
                      </span>
                    </span>
                    <span className="ge-cod-split-note">
                      <CheckCircle2 size={14} />
                      {formatPrice(quote.options.cod.advance)} is part of your
                      total, not extra — it just confirms your order.
                    </span>
                    <span className="ge-cod-split-note ge-cod-split-note--hi">
                      {formatPrice(quote.options.cod.advance)} अलग से नहीं है —
                      डिलीवरी पर सिर्फ{" "}
                      {formatPrice(quote.options.cod.payOnDelivery)} दें।
                    </span>
                  </span>
                )}
              </label>
            )}

            {error && (
              <p
                style={{
                  marginTop: 12,
                  padding: 10,
                  borderRadius: 8,
                  background: "#fde2e1",
                  color: "#9b1c1c",
                  fontSize: 13,
                }}
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              className="ge-place-order ge-payment-submit"
              disabled={loading || !quote || !quote.items.length}
            >
              <LockKeyhole size={21} />
              {loading
                ? "PLEASE WAIT..."
                : paymentMethod === "cod"
                  ? option?.advance > 0
                    ? `CONFIRM ORDER · PAY ${formatPrice(option.advance)}`
                    : `PLACE ORDER · ${formatPrice(option?.total)}`
                  : `PAY ${formatPrice(option?.total)}`}
              <ArrowRight size={21} />
            </button>
          </section>
        </aside>
      </form>
      {celebration > 0 && upiSaving > 0 && (
        <SavingsCelebration
          key={celebration}
          amount={formatPrice(upiSaving)}
          percent={quote.options.upi.discountPercent}
          onDone={() => setCelebration(0)}
        />
      )}
    </main>
  );
};

// Meta's browser cookies (set by the pixel), so the server can match the order
// to the ad click when it reports the Purchase (Conversions API).
function metaTracking() {
  const cookie = (name) =>
    typeof document === "undefined"
      ? ""
      : decodeURIComponent(
          (document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`)) || [])[1] || "",
        );
  return {
    fbp: cookie("_fbp"),
    fbc: cookie("_fbc"),
    pageUrl: typeof window !== "undefined" ? window.location.href.split("#")[0] : "",
  };
}

// Phones and tablets: a QR code can't be scanned with the same phone, so the
// shopper goes straight to Razorpay's page (UPI apps, cards, netbanking) instead.
const isPhone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(pointer: coarse)").matches ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ""));

// Step 2 for UPI: QR code of the Razorpay payment link + a Pay button.
// On phones only the Pay button (they are sent to Razorpay right away).
function UpiPayment({ order, onCancel }) {
  const navigate = useNavigate();
  // UPI pays the whole order; COD pays only the advance now.
  const isCodAdvance = order.paymentMethod === "cod";
  const payNow = order.payNow ?? order.total;
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [campaign, setCampaign] = useState(null);
  const qrBox = useRef(null);
  const phone = isPhone();

  // Prepaid offer (gift + voucher) to remind the shopper what paying now gets them.
  useEffect(() => {
    let alive = true;
    loadStoreConfig().then((config) => {
      if (alive) setCampaign(config?.campaign || null);
    });
    return () => {
      alive = false;
    };
  }, []);
  const showPerks =
    !isCodAdvance &&
    (order.discount > 0 ||
      campaign?.gift ||
      campaign?.voucher ||
      campaign?.fastDelivery);

  // Saves the QR as a PNG (with store name, order number and amount) so the
  // customer can open it from their gallery in any UPI app.
  const downloadQr = () => {
    const qr = qrBox.current?.querySelector("canvas");
    if (!qr) return;

    const pad = 40;
    const qrSize = 600;
    const canvas = document.createElement("canvas");
    canvas.width = qrSize + pad * 2;
    canvas.height = qrSize + pad * 2 + 170;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#164e74";
    ctx.fillRect(0, 0, canvas.width, 90);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 44px Arial, sans-serif";
    ctx.fillText("GADGETÉ", canvas.width / 2, 62);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr, pad, 90 + pad / 2, qrSize, qrSize);

    ctx.fillStyle = "#10100e";
    ctx.font = "bold 40px Arial, sans-serif";
    ctx.fillText(
      `Pay ${formatPrice(payNow)}`,
      canvas.width / 2,
      90 + pad / 2 + qrSize + 60,
    );
    ctx.font = "26px Arial, sans-serif";
    ctx.fillStyle = "#555555";
    ctx.fillText(
      `Order ${order.orderNumber} · Scan with any UPI app`,
      canvas.width / 2,
      90 + pad / 2 + qrSize + 105,
    );

    const link = document.createElement("a");
    link.download = `GADGETE-${order.orderNumber}-QR.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const check = async (manual) => {
    try {
      if (manual) setChecking(true);
      const status = await api(`/orders/${order.orderId}/status`);
      if (status.placed) navigate(`/order-success?order=${order.orderId}`);
      else if (status.status === "expired")
        navigate(`/order-failed?order=${order.orderId}`);
      else if (manual)
        setMessage(
          "We haven't received the payment yet. If you paid, wait a few seconds.",
        );
    } catch {
      /* try again next time */
    } finally {
      if (manual) setChecking(false);
    }
  };

  // Ask the server every 4 seconds whether the payment came through.
  useEffect(() => {
    const timer = setInterval(() => check(false), 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.orderId]);

  return (
    <main className="ge-checkout-page">
      <section className="ge-checkout-heading">
        <h1>
          PAY<span>NOW.</span>
        </h1>
        <div className="ge-checkout-heading-description">
          ORDER {order.orderNumber}
          <br />
          {formatPrice(payNow)}
        </div>
      </section>

      <section
        className="ge-payment-card"
        style={{ maxWidth: 460, margin: "0 auto", textAlign: "center" }}
      >
        {isCodAdvance && (
          <p
            style={{
              marginBottom: 12,
              padding: 12,
              borderRadius: 10,
              background: "rgba(239,240,76,.14)",
              lineHeight: 1.5,
            }}
          >
            <strong>Your order is saved!</strong> Pay just{" "}
            <strong>{formatPrice(payNow)}</strong> to confirm your Cash on
            Delivery order — it&apos;s taken off your total, not extra.
            {order.discount > 0 && (
              <>
                <br />
                🎉 <strong>{order.discountPercent}% COD discount</strong>{" "}
                applied — you save{" "}
                <strong>{formatPrice(order.discount)}</strong>.
              </>
            )}
            <br />
            The remaining <strong>{formatPrice(order.payOnDelivery)}</strong> is
            paid in cash on delivery.
            <br />
            <small>
              {formatPrice(payNow)} अलग से नहीं है — डिलीवरी पर सिर्फ{" "}
              {formatPrice(order.payOnDelivery)} दें।
            </small>
          </p>
        )}
        {showPerks && (
          <div className="ge-pay-perks" role="status">
            <strong>🎉 Pay now and get:</strong>
            <ul>
              {order.discount > 0 && (
                <li>
                  <b>{order.discountPercent}% OFF</b> — you save{" "}
                  {formatPrice(order.discount)}
                  {order.subtotal ? <s>{formatPrice(order.subtotal)}</s> : null}
                </li>
              )}
              {campaign?.fastDelivery && (
                <li>
                  ⚡ <b>Express delivery</b> in{" "}
                  {daysLabel(campaign.fastDelivery)}
                </li>
              )}
              {campaign?.gift && (
                <li>
                  🎁 <b>FREE surprise gift</b> in your parcel
                </li>
              )}
              {campaign?.voucher && (
                <li>
                  🎟️ <b>{formatPrice(campaign.voucher.amount)} voucher</b> for
                  your next order (sent with your confirmation)
                </li>
              )}
            </ul>
            <small>Offer is for UPI / online payments only.</small>
          </div>
        )}
        {phone ? (
          <p style={{ marginBottom: 14 }}>
            Tap the button below to pay with GPay, PhonePe, Paytm or any UPI
            app.
          </p>
        ) : (
          <>
            <p style={{ marginBottom: 14 }}>
              Scan with your phone camera or any UPI app, or tap the button
              below.
            </p>
            <div
              ref={qrBox}
              style={{
                display: "inline-block",
                padding: 14,
                background: "#fff",
                borderRadius: 12,
              }}
            >
              <QRCodeCanvas value={order.paymentUrl} size={230} level="M" />
            </div>
            <button
              type="button"
              onClick={downloadQr}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                margin: "12px auto 0",
                padding: "10px 18px",
                minHeight: 44,
                border: "1px solid #eff04c",
                borderRadius: 9,
                background: "transparent",
                color: "#eff04c",
                font: "inherit",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: 1.2,
                cursor: "pointer",
              }}
            >
              <Download size={16} /> DOWNLOAD QR
            </button>
          </>
        )}
        <a className="ge-place-order" href={order.paymentUrl}>
          PAY {formatPrice(payNow)} WITH UPI / RAZORPAY <ArrowRight size={20} />
        </a>
        <p style={{ marginTop: 14, fontSize: 13 }}>
          ⏳ Waiting for payment… this page updates automatically.
        </p>
        {message && <p style={{ fontSize: 13, color: "#eff04c" }}>{message}</p>}
        <div
          style={{
            display: "flex",
            gap: 10,
            justifyContent: "center",
            marginTop: 12,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            className="ge-place-order"
            style={{
              width: "auto",
              minHeight: 44,
              background: "transparent",
              color: "#fff",
              border: "1px solid #fff",
            }}
            disabled={checking}
            onClick={() => check(true)}
          >
            <RefreshCw size={16} />{" "}
            {checking ? "CHECKING…" : "I'VE PAID — CHECK NOW"}
          </button>
          <button
            type="button"
            className="ge-place-order"
            style={{
              width: "auto",
              minHeight: 44,
              background: "transparent",
              color: "#fff",
              border: "1px solid #fff",
            }}
            onClick={onCancel}
          >
            ← CHANGE DETAILS
          </button>
        </div>
      </section>
    </main>
  );
}

export default Checkout;
