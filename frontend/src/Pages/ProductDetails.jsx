import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Banknote,
  ArrowUpRight,
  Check,
  ChevronRight,
  Heart,
  Minus,
  Package,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Truck,
} from "lucide-react";
import { getProductById, products } from "../data/products";
import "../Style/ProductDetails.css";
import { swatchStyle } from "../utils/colorSwatch";
import ProductReviews, { Stars } from "../components/ProductReviews";
import { loadStoreConfig } from "../storeConfig";
import { daysLabel, deliveryWindow } from "../shopApi";
import { usePageMeta } from "../usePageMeta";
import { showToast } from "../components/Toast";
import LazyVideo from "../components/LazyVideo";

const CART_KEY = "gadgete_cart";

function getCart() {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    return Array.isArray(cart) ? cart : [];
  } catch {
    return [];
  }
}

function ProductArtwork({ product, large = false }) {
  const Icon = product.icon;
  return (
    <div className={`pd-artwork ${large ? "pd-artwork-large" : ""}`}>
      <div className="pd-artwork-grid" />
      <div className="pd-orbit pd-orbit-one" />
      <div className="pd-orbit pd-orbit-two" />
      <span className="pd-art-index">G / {product.id}</span>
      <div className="pd-art-disc">
        <Icon strokeWidth={1.05} />
      </div>
      <span className="pd-art-caption">GADGETÉ® / OBJECT STUDY</span>
      <span className="pd-art-spark">✳</span>
    </div>
  );
}

const API_URL = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");
const mediaUrl = (path) =>
  !path || /^https?:\/\//i.test(path) || !/^https?:\/\//i.test(API_URL)
    ? path
    : `${new URL(API_URL).origin}${path}`;
const rupees = (value) => `₹${Number(value || 0).toLocaleString("en-IN")}`;

// The live product from the backend, in the shape this page already uses.
function fromApi(live, fallback) {
  return {
    ...(fallback || {}),
    id: fallback?.id || live.sku,
    slug: live.slug,
    name: live.name,
    category: fallback?.category || live.category.toUpperCase(),
    icon: fallback?.icon || Package,
    label: live.label || fallback?.label || "",
    longDescription: live.description || fallback?.longDescription || "",
    price: rupees(live.price),
    numericPrice: live.price,
    oldPrice: live.compareAtPrice ? rupees(live.compareAtPrice) : "",
    discount: live.discountPercent ? `${live.discountPercent}% OFF` : "",
    colors: live.colors?.length ? live.colors : fallback?.colors || [],
    sizes: live.sizes?.length ? live.sizes : fallback?.sizes || [],
    soldOutSizes: live.soldOutSizes || fallback?.soldOutSizes || [],
    features: live.features?.length ? live.features : fallback?.features || [],
    specs: live.specs?.length
      ? live.specs.map((spec) => [spec.label, spec.value])
      : fallback?.specs || [],
    images: (live.images || []).map(mediaUrl),
    videos: live.videos || [],
    inStock: live.inStock,
    stock: live.stock,
  };
}

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const staticProduct = getProductById(id);
  const [live, setLive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeMedia, setActiveMedia] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setActiveMedia(0);
    fetch(`${API_URL}/products/${encodeURIComponent(id)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => alive && setLive(data?.product || null))
      .catch(() => alive && setLive(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);

  const product = live ? fromApi(live, staticProduct) : staticProduct;
  // Photos first (the first photo is what shoppers see), then videos.
  const media = [
    ...(product?.images || []).map((src) => ({ type: "image", src })),
    ...(product?.videos || []).map((src) => ({ type: "video", src })),
  ];
  const current = media[activeMedia];

  // Real reviews and store settings (COD, UPI discount, delivery days).
  const slug = live?.slug || id;
  const [reviewData, setReviewData] = useState(null);
  const [store, setStore] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/products/${encodeURIComponent(slug)}/reviews`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => alive && setReviewData(data))
      .catch(() => alive && setReviewData(null));
    return () => {
      alive = false;
    };
  }, [slug]);

  useEffect(() => {
    let alive = true;
    loadStoreConfig().then((config) => alive && setStore(config));
    return () => {
      alive = false;
    };
  }, []);

  usePageMeta(
    product ? `${product.name} – Buy Online` : "",
    (() => {
      const own = product?.shortDescription || product?.label || "";
      if (own.length >= 60 || !product?.longDescription) return own;
      const text = String(product.longDescription).replace(/\s+/g, " ").trim();
      return text.length > 155
        ? `${text.slice(0, 155).replace(/\s+\S*$/, "")}…`
        : text;
    })(),
  );

  const [quantity, setQuantity] = useState(1);
  const [color, setColor] = useState(staticProduct?.colors?.[0] || "");
  // No size is pre-selected: shoppers must choose one on purpose.
  const [size, setSize] = useState("");
  const [sizeError, setSizeError] = useState(false);
  const [tab, setTab] = useState("overview");
  const [added, setAdded] = useState(false);
  const [saved, setSaved] = useState(false);

  // "You may also like": your real products from the database —
  // same category first, then the rest (up to 8).
  const [catalogue, setCatalogue] = useState(null);

  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/products`)
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (data) =>
          alive &&
          setCatalogue(Array.isArray(data?.products) ? data.products : []),
      )
      .catch(() => alive && setCatalogue([]));
    return () => {
      alive = false;
    };
  }, []);

  const related = useMemo(() => {
    if (!catalogue?.length) {
      return products.filter((item) => item.id !== product?.id).slice(0, 8);
    }
    const currentSlug = live?.slug || product?.slug;
    const currentCategory = live?.category;
    return catalogue
      .filter((item) => item.slug !== currentSlug)
      .sort(
        (a, b) =>
          (b.category === currentCategory) - (a.category === currentCategory),
      )
      .slice(0, 8)
      .map((item) => ({
        slug: item.slug,
        name: item.name,
        category: String(item.category || "").toUpperCase(),
        price: rupees(item.price),
        image: mediaUrl(item.images?.[0] || ""),
        video: item.videos?.[0] || "",
        sizes: item.sizes || [],
      }));
  }, [catalogue, live, product?.id, product?.slug]);

  // Keep the chosen colour valid once the live product loads.
  useEffect(() => {
    if (product?.colors?.length && !product.colors.includes(color))
      setColor(product.colors[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  // A new product starts with no size chosen.
  useEffect(() => {
    setSize("");
    setSizeError(false);
  }, [id]);

  // Phones: once the main ADD TO BAG / BUY NOW buttons scroll off screen, a
  // bar with the price and BUY NOW stays at the bottom of the screen.
  const actionsRef = useRef(null);
  const [actionsVisible, setActionsVisible] = useState(true);
  useEffect(() => {
    const element = actionsRef.current;
    if (!element || !("IntersectionObserver" in window)) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setActionsVisible(entry.isIntersecting),
      { rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [product?.id]);
  const showBuyBar =
    Boolean(product) && product.inStock !== false && !actionsVisible;
  useEffect(() => {
    document.body.classList.toggle("has-buy-bar", showBuyBar);
    return () => document.body.classList.remove("has-buy-bar");
  }, [showBuyBar]);

  if (!product && loading) {
    return (
      <main className="pd-not-found">
        <span className="pd-eyebrow">GADGETÉ® / LOADING</span>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="pd-not-found">
        <span className="pd-eyebrow">GADGETÉ® / 404</span>
        <h1>
          OBJECT NOT FOUND<span>.</span>
        </h1>
        <p>This product may have moved or is no longer available.</p>
        <Link to="/shop" className="pd-primary-button">
          BACK TO SHOP <ArrowUpRight size={18} />
        </Link>
      </main>
    );
  }

  // Stock 0: the product stays in the shop, but can't be added to the bag.
  const soldOut = product.inStock === false;
  const sizes = product.sizes || [];
  const soldOutSizes = product.soldOutSizes || [];
  const needsSize = sizes.length > 0;
  const stockLeft = Number.isFinite(Number(product.stock))
    ? Number(product.stock)
    : null;
  const whatsapp = store?.support?.whatsapp || "";
  const backInStockLink = whatsapp
    ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hi! Please tell me when "${product.name}" is back in stock.`)}`
    : "";

  const increaseQuantity = () => {
    if (stockLeft !== null && stockLeft > 0 && quantity >= stockLeft) {
      showToast(`Only ${stockLeft} in stock.`, { error: true });
      return;
    }
    setQuantity((q) => Math.min(99, q + 1));
  };

  // Returns true when the product went into the bag.
  const addToCart = () => {
    if (soldOut) {
      showToast(`${product.name} is out of stock right now.`, { error: true });
      return false;
    }
    if (needsSize && !size) {
      setSizeError(true);
      showToast("Please select your size first.", { error: true });
      document
        .getElementById("pd-size-block")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    const chosenSize = needsSize ? size : "";
    const sameLine = (item) =>
      String(item.id) === String(product.id) &&
      item.color === color &&
      (item.size || "") === chosenSize;
    const cart = getCart();
    const match = cart.find(sameLine);
    const inBag = cart
      .filter((item) => String(item.id) === String(product.id))
      .reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    if (stockLeft !== null && stockLeft > 0 && inBag + quantity > stockLeft) {
      showToast(
        inBag > 0
          ? `Only ${stockLeft} in stock — you already have ${inBag} in your bag.`
          : `Only ${stockLeft} in stock.`,
        {
          error: true,
          ...(inBag > 0 ? { link: "/cart", linkText: "VIEW BAG" } : {}),
        },
      );
      return false;
    }
    const updated = match
      ? cart.map((item) =>
          sameLine(item)
            ? { ...item, quantity: (Number(item.quantity) || 1) + quantity }
            : item,
        )
      : [
          ...cart,
          {
            id: product.id,
            name: product.name,
            price: product.price,
            numericPrice: product.numericPrice,
            quantity,
            color,
            size: chosenSize,
            slug: product.slug,
            image: product.images?.[0] || "",
            category: product.category,
            description: live?.shortDescription || product.description || "",
          },
        ];

    localStorage.setItem(CART_KEY, JSON.stringify(updated));
    window.dispatchEvent(new Event("gadgete-cart-updated"));
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2200);
    return true;
  };

  const buyNow = () => {
    if (addToCart()) navigate("/checkout");
  };

  // Price after the UPI discount (same rounding as the checkout).
  const basePrice = Number(product?.numericPrice) || 0;
  const upiPercent = store?.payment?.upi?.enabled
    ? Number(store.payment.upi.discountPercent) || 0
    : 0;
  const upiPrice =
    upiPercent > 0 && basePrice > 0
      ? basePrice - Math.round((basePrice * upiPercent) / 100)
      : 0;

  return (
    <main className="pd-page">
      <div className="pd-shell">
        <nav className="pd-breadcrumb">
          <Link to="/">HOME</Link>
          <ChevronRight size={13} />
          <Link to="/shop">SHOP</Link>
          <ChevronRight size={13} />
          <span>{product.name}</span>
        </nav>

        <section className="pd-product-layout">
          <div className="pd-gallery">
            <div className="pd-gallery-rail">
              <span className="pd-gallery-count">
                {String(media.length ? activeMedia + 1 : 1).padStart(2, "0")} /{" "}
                {String(media.length || 1).padStart(2, "0")}
              </span>
              {media.length ? (
                media.map((item, index) => (
                  <button
                    type="button"
                    key={item.src}
                    className="pd-thumb"
                    onClick={() => setActiveMedia(index)}
                    aria-label={`Show ${item.type} ${index + 1}`}
                    style={{
                      padding: 0,
                      overflow: "hidden",
                      outline:
                        index === activeMedia ? "2px solid #164e74" : "none",
                      cursor: "pointer",
                    }}
                  >
                    {item.type === "image" ? (
                      <img
                        src={item.src}
                        alt=""
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                      />
                    ) : (
                      <Play size={22} />
                    )}
                  </button>
                ))
              ) : (
                <div className="pd-thumb">
                  <product.icon size={25} strokeWidth={1.3} />
                </div>
              )}
              <span className="pd-rail-note">OBJECT / DETAIL</span>
            </div>
            {current?.type === "image" ? (
              <div
                className="pd-artwork pd-artwork-large"
                style={{
                  display: "grid",
                  placeItems: "center",
                  overflow: "hidden",
                }}
              >
                <img
                  src={current.src}
                  alt={product.name}
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                  }}
                />
              </div>
            ) : current?.type === "video" ? (
              <div
                className="pd-artwork pd-artwork-large"
                style={{
                  display: "grid",
                  placeItems: "center",
                  overflow: "hidden",
                  background: "#000",
                }}
              >
                <video
                  key={current.src}
                  src={current.src}
                  controls
                  playsInline
                  autoPlay
                  muted
                  loop
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "contain",
                  }}
                />
              </div>
            ) : (
              <ProductArtwork product={product} large />
            )}
            <div className="pd-gallery-bottom">
              <span>DESIGNED FOR EVERYDAY</span>
              <span>GADGETÉ® — 2026</span>
            </div>
          </div>

          <div className="pd-info">
            <div className="pd-info-topline">
              <span className="pd-eyebrow">
                <i />
                {product.category}
              </span>
              <button
                className={`pd-wishlist ${saved ? "active" : ""}`}
                onClick={() => setSaved(!saved)}
                aria-label="Save product"
                type="button"
              >
                <Heart size={19} fill={saved ? "currentColor" : "none"} />
              </button>
            </div>
            <span className="pd-index">
              OBJECT NO. {product.id} / GADGETÉ SELECT
            </span>
            <h1>
              {product.name}
              <span>.</span>
            </h1>
            <p className="pd-tagline">{product.label}</p>
            {reviewData?.summary?.count > 0 && (
              <a href="#reviews" className="pd-rating-link">
                <Stars value={reviewData.summary.average} />
                <strong>{reviewData.summary.average.toFixed(1)}</strong>
                <span>
                  {reviewData.summary.count} review
                  {reviewData.summary.count === 1 ? "" : "s"}
                </span>
              </a>
            )}
            <div className="pd-price-row">
              <strong>{product.price}</strong>
              <del>{product.oldPrice}</del>
              <span className="pd-discount">{product.discount}</span>
            </div>
            {upiPrice > 0 && (
              <p className="pd-upi-price">
                <Smartphone size={15} />
                <span>
                  <strong>{rupees(upiPrice)}</strong> with UPI — you save{" "}
                  {rupees(basePrice - upiPrice)}
                  {store?.campaign?.fastDelivery &&
                    ` · delivery in ${daysLabel(store.campaign.fastDelivery)}`}
                </span>
              </p>
            )}
            <p className="pd-description">{product.longDescription}</p>

            <div className="pd-option-block">
              <div className="pd-option-heading">
                <span>SELECT COLOUR</span>
                <strong>{color}</strong>
              </div>
              <div className="pd-color-options">
                {product.colors.map((item) => (
                  <button
                    key={item}
                    type="button"
                    title={item}
                    aria-label={`Select ${item}`}
                    className={`pd-swatch ${color === item ? "selected" : ""}`}
                    style={swatchStyle(item)}
                    onClick={() => setColor(item)}
                  >
                    {color === item && <Check size={14} />}
                  </button>
                ))}
              </div>
            </div>

            {needsSize && (
              <div
                id="pd-size-block"
                className={`pd-option-block pd-size-block ${sizeError ? "has-error" : ""}`}
              >
                <div className="pd-option-heading">
                  <span>SELECT SIZE</span>
                  <strong>
                    {size || (sizeError ? "PLEASE CHOOSE A SIZE" : "—")}
                  </strong>
                </div>
                <div
                  className="pd-size-options"
                  role="radiogroup"
                  aria-label="Select size"
                >
                  {sizes.map((item) => {
                    const unavailable = soldOutSizes.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        role="radio"
                        aria-checked={size === item}
                        aria-label={
                          unavailable ? `${item} — sold out` : `Size ${item}`
                        }
                        disabled={unavailable}
                        className={`pd-size ${size === item ? "selected" : ""} ${unavailable ? "unavailable" : ""}`}
                        onClick={() => {
                          setSize(item);
                          setSizeError(false);
                        }}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
                {sizeError && (
                  <p className="pd-size-error">
                    Pick a size to add this to your bag.
                  </p>
                )}
              </div>
            )}

            <div className="pd-quantity-row">
              <span className="pd-option-heading">QUANTITY</span>
              <div className="pd-quantity">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  <Minus size={14} />
                </button>
                <strong>{String(quantity).padStart(2, "0")}</strong>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={increaseQuantity}
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            {stockLeft !== null && (
              <p
                className={`pd-stock ${soldOut ? "out" : stockLeft <= 5 ? "low" : ""}`}
              >
                <span className="pd-stock-dot" />
                {soldOut
                  ? "OUT OF STOCK — restocking soon"
                  : stockLeft <= 5
                    ? `ONLY ${stockLeft} LEFT — HURRY!`
                    : `IN STOCK · ${stockLeft} LEFT`}
              </p>
            )}

            <div
              ref={actionsRef}
              className={`pd-actions ${soldOut ? "is-sold-out" : ""}`}
            >
              <button
                className="pd-add-button"
                type="button"
                aria-disabled={soldOut}
                onClick={addToCart}
              >
                {added ? <Check size={18} /> : <ShoppingBag size={18} />}
                {added
                  ? "ADDED TO BAG"
                  : needsSize && !size
                    ? "SELECT SIZE"
                    : "ADD TO BAG"}
              </button>
              <button
                className="pd-buy-button"
                type="button"
                aria-disabled={soldOut}
                onClick={buyNow}
              >
                BUY NOW <ArrowUpRight size={19} />
              </button>
            </div>
            {soldOut && backInStockLink && (
              <a
                className="pd-back-in-stock"
                href={backInStockLink}
                target="_blank"
                rel="noreferrer"
              >
                TELL ME ON WHATSAPP WHEN IT&apos;S BACK{" "}
                <ArrowUpRight size={15} />
              </a>
            )}
            {added && (
              <p className="pd-added">
                <Check size={14} /> Added to your GADGETÉ bag
                {size ? ` — size ${size}` : ""}.
              </p>
            )}

            {store && (
              <div className="pd-promise">
                {store.payment?.upi?.enabled && (
                  <p>
                    <Truck />
                    <span>
                      <strong>
                        {store.shipping?.fee ? "Delivery" : "Free delivery"} by{" "}
                        {deliveryWindow(store.payment.upi.delivery)}
                      </strong>{" "}
                      with UPI
                    </span>
                  </p>
                )}
                {store.payment?.cod?.enabled && (
                  <p>
                    <Banknote />
                    <span>
                      <strong>Cash on Delivery available</strong> across India
                      {store.payment.cod.discountPercent > 0 &&
                        ` — ${store.payment.cod.discountPercent}% off`}
                      {store.payment.cod.advance > 0 &&
                        ` (pay ₹${store.payment.cod.advance.toLocaleString("en-IN")} online to confirm, rest on delivery)`}
                    </span>
                  </p>
                )}
                {store.payment?.upi?.enabled &&
                  store.payment.upi.discountPercent > 0 && (
                    <p>
                      <Smartphone />
                      <span>
                        <strong>
                          Extra {store.payment.upi.discountPercent}% off
                        </strong>{" "}
                        when you pay by UPI
                        {store.campaign?.fastDelivery &&
                          ` + delivery in ${daysLabel(store.campaign.fastDelivery)}`}
                        {store.campaign?.gift && " + a FREE surprise gift"}
                        {store.campaign?.voucher &&
                          ` + ₹${store.campaign.voucher.amount.toLocaleString("en-IN")} voucher for your next order`}
                      </span>
                    </p>
                  )}
              </div>
            )}

            <div className="pd-service-points">
              <div>
                <Truck />
                <span>
                  FAST DELIVERY<small>Across India</small>
                </span>
              </div>
              <div>
                <ShieldCheck />
                <span>
                  SECURE CHECKOUT<small>UPI, cards &amp; COD</small>
                </span>
              </div>
              <div>
                <RotateCcw />
                <span>
                  CUSTOMER CARE<small>We're here to help</small>
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="pd-details">
          <div className="pd-details-title">
            <span className="pd-eyebrow">
              <i />
              THE DETAILS
            </span>
            <h2>
              GOOD DESIGN.
              <br />
              <em>BETTER EVERYDAY.</em>
            </h2>
          </div>
          <div className="pd-details-main">
            <div className="pd-tabs">
              {[
                ["overview", "OVERVIEW"],
                ["specifications", "SPECIFICATIONS"],
                ["delivery", "DELIVERY & CARE"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={tab === key ? "active" : ""}
                  onClick={() => setTab(key)}
                >
                  {label}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>

            {tab === "overview" && (
              <div className="pd-overview">
                <ProductArtwork product={product} />
                <div>
                  <span className="pd-overline">
                    01 / MADE TO FIT YOUR WORLD
                  </span>
                  <h3>
                    {product.label}
                    <em>.</em>
                  </h3>
                  <p>{product.longDescription}</p>
                  <ul>
                    {product.features.map((feature) => (
                      <li key={feature}>
                        <Sparkles size={15} />
                        {feature}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            {tab === "specifications" && (
              <div className="pd-spec-grid">
                {product.specs.map(([label, value]) => (
                  <div className="pd-spec-row" key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
            )}
            {tab === "delivery" && (
              <div className="pd-delivery-grid">
                <article>
                  <Truck />
                  <h3>DELIVERY</h3>
                  <p>
                    {store?.payment?.upi?.enabled
                      ? `Arrives ${deliveryWindow(store.payment.upi.delivery)} when you pay by UPI` +
                        (store.payment.cod?.enabled
                          ? `, or ${deliveryWindow(store.payment.cod.delivery)} with Cash on Delivery.`
                          : ".")
                      : "Delivery timelines are confirmed at checkout based on your PIN code."}
                  </p>
                  <Link to="/shipping-policy">
                    SHIPPING POLICY <ArrowUpRight size={14} />
                  </Link>
                </article>
                <article>
                  <ShieldCheck />
                  <h3>PRODUCT SUPPORT</h3>
                  <p>
                    For product questions, setup help or after-sales support,
                    visit Customer Care.
                  </p>
                  <Link to="/contact">
                    CONTACT SUPPORT <ArrowUpRight size={14} />
                  </Link>
                </article>
              </div>
            )}
          </div>
        </section>

        {/* Shown only once the product has at least one approved review. */}
        {reviewData?.summary?.count > 0 && (
          <ProductReviews
            slug={slug}
            productName={product.name}
            data={reviewData}
          />
        )}

        <section className="pd-related">
          <div className="pd-related-heading">
            <div>
              <span className="pd-eyebrow">
                <i />
                KEEP EXPLORING
              </span>
              <h2>
                YOU MAY ALSO <em>LIKE.</em>
              </h2>
            </div>
            <Link to="/shop">
              VIEW SHOP <ArrowUpRight size={17} />
            </Link>
          </div>
          <div className="pd-related-grid">
            {related.map((item, index) => {
              const Icon = item.icon || Package;
              const thumb = item.video || item.image;
              return (
                <Link
                  to={`/product/${item.slug}`}
                  className="pd-related-card"
                  key={item.slug}
                >
                  <div className="pd-related-visual">
                    <span style={{ zIndex: 2 }}>
                      G / {String(index + 1).padStart(2, "0")}
                    </span>
                    {item.video ? (
                      <LazyVideo
                        src={item.video}
                        poster={item.image}
                        className="pd-related-media"
                      />
                    ) : item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        className="pd-related-media"
                      />
                    ) : (
                      <Icon />
                    )}
                    <ArrowUpRight
                      className="pd-related-arrow"
                      style={thumb ? { zIndex: 2 } : undefined}
                    />
                  </div>
                  <div className="pd-related-meta">
                    <div>
                      <small>{item.category}</small>
                      <h3>{item.name}</h3>
                      {item.sizes?.length > 0 && (
                        <span className="pd-related-sizes">
                          {item.sizes.length > 4
                            ? `SIZES ${item.sizes[0]} – ${item.sizes[item.sizes.length - 1]}`
                            : `SIZES ${item.sizes.join(" · ")}`}
                        </span>
                      )}
                    </div>
                    <strong>{item.price}</strong>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {showBuyBar && (
          <div className="pd-buy-bar" role="region" aria-label="Buy this product">
            <div className="pd-buy-bar-price">
              {upiPrice > 0 ? (
                <>
                  <strong>{rupees(upiPrice)}</strong>
                  <span>
                    with UPI · <del>{rupees(basePrice)}</del>
                  </span>
                </>
              ) : (
                <>
                  <strong>{product.price}</strong>
                  {store?.payment?.cod?.enabled && (
                    <span>Cash on Delivery available</span>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              className="pd-buy-bar-bag"
              aria-label={added ? "Added to bag" : "Add to bag"}
              onClick={addToCart}
            >
              {added ? <Check size={20} /> : <ShoppingBag size={20} />}
            </button>
            <button type="button" className="pd-buy-bar-buy" onClick={buyNow}>
              {needsSize && !size ? "SELECT SIZE" : "BUY NOW"}
            </button>
          </div>
        )}

        <div className="pd-back-row">
          <Link to="/shop">
            <ArrowLeft size={16} /> BACK TO ALL PRODUCTS
          </Link>
          <span>GADGETÉ® / THE FUTURE IN YOUR HANDS</span>
        </div>
      </div>
    </main>
  );
}
