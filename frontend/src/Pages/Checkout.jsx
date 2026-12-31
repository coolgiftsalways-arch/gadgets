import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { QRCodeCanvas } from "qrcode.react";
import {
  ArrowRight,
  LockKeyhole,
  ChevronDown,
  ShoppingBag,
  RefreshCw,
  Download,
} from "lucide-react";
import {
  api,
  cartToApiItems,
  daysLabel,
  formatPrice,
  getCart,
  imageUrl,
  photoUrl,
} from "../shopApi";
import FairyLights from "../components/FairyLights";
import GoldStars from "../components/GoldStars";
import { SaleStrip } from "../components/ShopSale";
import "../Style/Checkout.css";
import "../Style/NewYearCheckout.css";
import { loadStoreConfig } from "../storeConfig";
import { STATES } from "../data/indianStates";
import {
  errorCodeOf,
  fbTrack,
  gaEvent,
  gaItem,
  paymentType,
  trackCheckoutError,
} from "../utils/tracking";

// Cart lines in the shape GA4 expects.
const gaLines = (list) =>
  list.map((item, index) =>
    gaItem(
      {
        id: item.slug,
        name: item.name,
        category: item.category,
        color: item.color,
        size: item.size,
        price: item.price,
        quantity: item.quantity,
      },
      index,
    ),
  );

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
      })
      .catch((err) => {
        setQuoteError(err.message);
        trackCheckoutError("quote", errorCodeOf(err));
      });
  }, [items, couponCode, quoteVersion]);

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

  // Analytics: Meta InitiateCheckout and GA4 begin_checkout fire once per checkout
  // session for a given cart. The value is the server-confirmed total of the payment
  // option in effect at that moment. Switching payment methods later never re-fires
  // it; those switches are tracked separately (see choosePayment).
  const checkoutTracked = useRef(false);
  const shippingTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !cart.length || !quote) return;
    const signature = (quote.items || [])
      .map((item) => [item.slug, item.color, item.size, item.quantity].join("|"))
      .sort()
      .join(";");
    const sessionKey = `ic_started_${signature}`;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
      sessionStorage.setItem(sessionKey, "1");
    } catch {
      /* storage blocked: still fire once for this page visit */
    }
    checkoutTracked.current = true;
    const total = Number(quote.options?.[paymentMethod]?.total) || 0;
    const ids = (quote.items || []).map((item) => String(item.slug));
    fbTrack("InitiateCheckout", {
      content_ids: ids,
      content_type: "product",
      num_items: quote.itemCount || ids.length,
      value: total,
      currency: "INR",
    });
    gaEvent("begin_checkout", {
      currency: "INR",
      value: total,
      items: gaLines(quote.items || []),
    });
    // paymentMethod is read once on purpose: the page starts a checkout only once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, quote]);

  const coupon = quote?.coupon;
  // A coupon limited to one payment method only counts for that option.
  const couponApplies =
    coupon?.code &&
    (coupon.paymentMethod === "any" || coupon.paymentMethod === paymentMethod);

  const option = quote?.options?.[paymentMethod];

  // The shopper picked a payment option: Meta AddPaymentInfo and GA4 add_payment_info,
  // each with that option's own total. Re-picking the same option sends nothing.
  // Only COD or prepaid is recorded; no card or UPI details are sent.
  const choosePayment = (method) => {
    if (method === paymentMethod) return;
    setPaymentMethod(method);
    const value = Number(quote?.options?.[method]?.total) || 0;
    const ids = (quote?.items || []).map((item) => String(item.slug));
    fbTrack("AddPaymentInfo", {
      content_ids: ids,
      content_category: paymentType(method),
      value,
      currency: "INR",
    });
    gaEvent("add_payment_info", {
      currency: "INR",
      value,
      payment_type: paymentType(method),
      items: gaLines(quote?.items || []),
    });
  };

  // Price of one piece in the season sale (only set while that price is used).
  const salePrice = option?.seasonSalePrice || 0;

  const handleChange = (event) => {
    const { name } = event.target;
    let { value } = event.target;
    if (name === "phone") value = value.replace(/\D/g, "").slice(0, 10);
    if (name === "pincode") {
      value = value.replace(/\D/g, "").slice(0, 6);
      // Fill in city and state from the PIN code.
      if (/^[1-9]\d{5}$/.test(value)) {
        api(`/store/pincode/${value}`)
          .then(({ city, state }) => {
            // The PIN code resolved: GA4 add_shipping_info, once per checkout page.
            if (!shippingTracked.current) {
              shippingTracked.current = true;
              gaEvent("add_shipping_info", {
                currency: "INR",
                value: Number(quote?.options?.[paymentMethod]?.total) || 0,
                shipping_tier: "standard",
                payment_type: paymentType(paymentMethod),
                items: gaLines(quote?.items || []),
              });
            }
            setForm((f) => ({
              ...f,
              city: f.city || city,
              state:
                f.state ||
                STATES.find(
                  (s) => s.toLowerCase() === String(state).toLowerCase(),
                ) ||
                f.state,
            }));
          })
          .catch(() => {});
      }
    }
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!/^[6-9]\d{9}$/.test(form.phone)) {
      trackCheckoutError("form", "INVALID_PHONE", paymentType(paymentMethod));
      return setError("Please enter a valid 10-digit Indian mobile number.");
    }
    if (!/^[1-9]\d{5}$/.test(form.pincode)) {
      trackCheckoutError("form", "INVALID_PIN", paymentType(paymentMethod));
      return setError("Please enter a valid 6-digit PIN code.");
    }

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
      // 502 = the payment could not be started; anything else is a submit error.
      trackCheckoutError(
        err.status === 502 ? "payment_start" : "submit",
        errorCodeOf(err),
        paymentType(paymentMethod),
      );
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

      <h1 className="ck-title">Checkout</h1>

      <SaleStrip />

      <form className="ck-layout" onSubmit={handleSubmit}>
        <div className="ck-steps">
          <section className="ck-card">
            <h2>
              <i>1</i> Delivery address
            </h2>
            <div className="ge-form-grid">
              {field("firstName", "First name *", {
                required: true,
                autoComplete: "given-name",
              })}
              {field("lastName", "Last name (optional)", {
                autoComplete: "family-name",
              })}
              <div className="ge-form-group">
                <label htmlFor="phone">Mobile number *</label>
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
              {field("email", "Email (optional)", {
                type: "email",
                autoComplete: "email",
                placeholder: "For your order confirmation",
              })}
              {field("address1", "House number and street *", {
                required: true,
                autoComplete: "address-line1",
              })}
              {field("address2", "Area or landmark (optional)", {
                autoComplete: "address-line2",
              })}
              {field("pincode", "PIN code *", {
                inputMode: "numeric",
                required: true,
                autoComplete: "postal-code",
                placeholder: "We'll fill in your city and state",
              })}
              {field("city", "City *", {
                required: true,
                autoComplete: "address-level2",
              })}
              <div className="ge-form-group ck-wide">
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

          <section className="ck-card">
            <h2>
              <i>2</i> How do you want to pay?
            </h2>

            {quote?.options?.upi?.enabled && (
              <label
                className={`ck-pay ${paymentMethod === "upi" ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === "upi"}
                  onChange={() => choosePayment("upi")}
                />
                <span className="ck-pay-text">
                  <strong>
                    Pay now with UPI
                    {quote.options.upi.discount > 0 && (
                      <em>Save {formatPrice(quote.options.upi.discount)}</em>
                    )}
                  </strong>
                  <small>GPay, PhonePe, Paytm or card</small>
                  <small>
                    Arrives in {daysLabel(quote.options.upi.delivery)}
                    {quote.campaign?.gift && " · Free surprise gift"}
                    {quote.campaign?.voucher &&
                      ` · ${formatPrice(quote.campaign.voucher.amount)} off your next order`}
                  </small>
                </span>
                <b>{formatPrice(quote.options.upi.total)}</b>
              </label>
            )}

            {quote?.options?.cod?.enabled && (
              <label
                className={`ck-pay ${paymentMethod === "cod" ? "selected" : ""}`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === "cod"}
                  onChange={() => choosePayment("cod")}
                />
                <span className="ck-pay-text">
                  <strong>
                    Cash on Delivery
                    {quote.options.cod.discount > 0 && (
                      <em>Save {formatPrice(quote.options.cod.discount)}</em>
                    )}
                  </strong>
                  <small>
                    {quote.options.cod.advance > 0
                      ? `Pay ${formatPrice(quote.options.cod.advance)} online now, ${formatPrice(quote.options.cod.payOnDelivery)} in cash at your door`
                      : "Pay in cash at your door"}
                  </small>
                  <small>Arrives in {daysLabel(quote.options.cod.delivery)}</small>
                </span>
                <b>{formatPrice(quote.options.cod.total)}</b>
              </label>
            )}
          </section>
        </div>

        <aside className="ck-card ck-order">
          <h2>Your order</h2>

          {quoteError && <p className="ck-warn">{quoteError}</p>}
          {quote?.problems?.map((p, i) => (
            <p key={i} className="ck-warn">
              {p.message}
            </p>
          ))}

          {(quote?.items || []).map((item) => {
            // In the season sale each piece has its own UPI price, so show that
            // price here instead of a separate discount line to work out.
            const unit = salePrice
              ? Math.min(item.price, salePrice)
              : item.price;
            return (
              <div
                className="ck-item"
                key={`${item.slug}-${item.color}-${item.size || ""}`}
              >
                {item.image ? (
                  <img src={photoUrl(imageUrl(item.image), 160)} alt="" />
                ) : (
                  <ShoppingBag size={25} />
                )}
                <div>
                  <h3>{item.name}</h3>
                  <p>
                    {item.color || "Standard"}
                    {item.size ? `, size ${item.size}` : ""}
                  </p>
                  <p>
                    {item.quantity} × {formatPrice(unit)}
                  </p>
                </div>
                <strong>
                  {formatPrice(unit * item.quantity)}
                  {unit < item.price && <s>{formatPrice(item.lineTotal)}</s>}
                </strong>
              </div>
            );
          })}

          <div className="ck-rows">
            {!salePrice && option?.total !== option?.subtotal && (
              <p>
                <span>Items</span>
                <span>{formatPrice(option?.subtotal)}</span>
              </p>
            )}
            {option?.couponDiscount > 0 && (
              <p className="ck-off">
                <span>Coupon {coupon?.code}</span>
                <span>−{formatPrice(option.couponDiscount)}</span>
              </p>
            )}
            {!salePrice && option?.discount > 0 && (
              <p className="ck-off">
                <span>
                  {paymentMethod === "cod" ? "COD" : "UPI"} discount (
                  {option.discountPercent}%)
                </span>
                <span>−{formatPrice(option.discount)}</span>
              </p>
            )}
            <p>
              <span>Delivery</span>
              <span>
                {option?.shippingFee ? formatPrice(option.shippingFee) : "Free"}
              </span>
            </p>
          </div>

          <p className="ck-total">
            <span>Total</span>
            <strong>{formatPrice(option?.total)}</strong>
          </p>
          {salePrice > 0 && option.discount > 0 && (
            <p className="ck-saved">
              You save {formatPrice(option.discount)} with the New Year Sale
            </p>
          )}

          {paymentMethod === "cod" && option?.advance > 0 && (
            <div className="ck-split">
              <p>
                <span>Pay online now</span>
                <strong>{formatPrice(option.advance)}</strong>
              </p>
              <p>
                <span>Pay in cash at delivery</span>
                <strong>{formatPrice(option.payOnDelivery)}</strong>
              </p>
              <small>
                The {formatPrice(option.advance)} is part of your total, not
                extra.
                <br />
                {formatPrice(option.advance)} अलग से नहीं है, डिलीवरी पर सिर्फ{" "}
                {formatPrice(option.payOnDelivery)} दें।
              </small>
            </div>
          )}

          <details className="ck-coupon" open={Boolean(couponCode) || undefined}>
            <summary>Have a coupon code?</summary>
            <div>
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault(); // apply the code, don't place the order
                  setCouponCode(couponInput.trim());
                }}
                aria-label="Coupon code"
              />
              {coupon?.code ? (
                <button
                  type="button"
                  onClick={() => {
                    setCouponCode("");
                    setCouponInput("");
                    forgetCoupon();
                  }}
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCouponCode(couponInput.trim())}
                  disabled={!couponInput.trim()}
                >
                  Apply
                </button>
              )}
            </div>
            {coupon?.error && <p className="ck-warn">{coupon.error}</p>}
            {couponApplies && salePrice > 0 && (
              <p>
                The sale price is already lower than with {coupon.code}, so you
                get the sale price. Your coupon stays unused.
              </p>
            )}
            {coupon?.code && !couponApplies && (
              <p className="ck-warn">
                {coupon.code} only works with{" "}
                {coupon.paymentMethod === "upi"
                  ? "online (UPI) payment"
                  : "Cash on Delivery"}
                .
              </p>
            )}
          </details>

          {error && (
            <p className="ck-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="ge-place-order ge-payment-submit"
            disabled={loading || !quote || !quote.items.length}
          >
            {loading
              ? "Please wait..."
              : paymentMethod === "cod"
                ? option?.advance > 0
                  ? `Pay ${formatPrice(option.advance)} and confirm order`
                  : `Place order for ${formatPrice(option?.total)}`
                : `Pay ${formatPrice(option?.total)} now`}
          </button>
          <p className="ck-safe">
            <LockKeyhole size={15} />
            {paymentMethod === "cod" && !option?.advance
              ? "You pay when it arrives"
              : "Next, you'll pay on a secure Razorpay page"}
          </p>
        </aside>
      </form>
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
