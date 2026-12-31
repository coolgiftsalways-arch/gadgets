import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Gift,
  Heart,
  Minus,
  Package,
  Play,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
} from "lucide-react";
import { getProductById, products } from "../data/products";
import "../Style/ProductDetails.css";
import "../Style/NewYearProduct.css";
import { swatchStyle } from "../utils/colorSwatch";
import ProductReviews, { Stars } from "../components/ProductReviews";
import { loadStoreConfig } from "../storeConfig";
import { saleEndLabel, saleFrom, upiUnitPrice } from "../seasonSale";
import {
  daysLabel,
  deliveryWindow,
  photoSrcSet,
  photoUrl,
  wholeSentences,
} from "../shopApi";
import { PRODUCT_FACTS } from "../data/productFacts";
import { BUSINESS } from "../data/business";
import { usePageMeta } from "../usePageMeta";
import { showToast } from "../components/Toast";
import LazyVideo from "../components/LazyVideo";
import { fbTrack, gaEvent, gaItem } from "../utils/tracking";

const CART_KEY = "gadgete_cart";

function getCart() {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    return Array.isArray(cart) ? cart : [];
  } catch {
    return [];
  }
}

function ProductArtwork({ product }) {
  const Icon = product.icon;
  return (
    <div className="pd-artwork">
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
      : fallback?.specs || PRODUCT_FACTS[live.slug] || [],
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
      const own =
        wholeSentences(live?.shortDescription) || product?.shortDescription || product?.label || "";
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
  // Which price card is picked; BUY NOW opens the checkout with the same choice.
  const [payChoice, setPayChoice] = useState("upi");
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
        image: photoUrl(mediaUrl(item.images?.[0] || ""), 480),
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

  // Analytics: one view_item (GA4) and ViewContent (Meta) per product page.
  const viewedId = useRef(null);
  useEffect(() => {
    if (!product || viewedId.current === product.id) return;
    viewedId.current = product.id;
    const price = Number(product.numericPrice) || 0;
    fbTrack("ViewContent", {
      content_ids: [String(product.slug || product.id)],
      content_type: "product",
      content_name: product.name,
      value: price,
      currency: "INR",
    });
    gaEvent("view_item", {
      currency: "INR",
      value: price,
      items: [
        gaItem({
          id: product.slug || product.id,
          name: product.name,
          category: product.category,
          price,
          quantity: 1,
        }),
      ],
    });
    // The product identity is what matters; the rest is read when it first loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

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
            description: wholeSentences(live?.shortDescription) || product.description || "",
          },
        ];

    localStorage.setItem(CART_KEY, JSON.stringify(updated));
    // "add" tells the Meta Pixel this is a real add to the bag (the cart page sends
    // the same event for quantity changes, which must not count as AddToCart).
    window.dispatchEvent(
      new CustomEvent("gadgete-cart-updated", { detail: { source: "add" } }),
    );
    const unitPrice = Number(product.numericPrice) || 0;
    gaEvent("add_to_cart", {
      currency: "INR",
      value: unitPrice * quantity,
      items: [
        gaItem({
          id: product.slug || product.id,
          name: product.name,
          category: product.category,
          color,
          size: chosenSize,
          price: unitPrice,
          quantity,
        }),
      ],
    });
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2200);
    return true;
  };

  const buyNow = () => {
    if (addToCart()) {
      navigate("/checkout", { state: { paymentMethod: payMethod } });
    }
  };

  // UPI and Cash on Delivery prices for one piece (same rounding as the checkout).
  const basePrice = Number(product.numericPrice) || 0;
  const mrp = live?.compareAtPrice > basePrice ? live.compareAtPrice : basePrice;
  const upi = store?.payment?.upi;
  const cod = store?.payment?.cod;
  const sale = saleFrom(store);
  const priceFor = (option) => {
    const price =
      option && option === upi
        ? upiUnitPrice(basePrice, store)
        : basePrice -
          Math.round((basePrice * (Number(option?.discountPercent) || 0)) / 100);
    return {
      price,
      saving: mrp - price,
      percentOff: mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0,
    };
  };
  const upiPrice = priceFor(upi);
  const codPrice = priceFor(cod);
  const payMethod =
    upi?.enabled && cod?.enabled ? payChoice : cod?.enabled ? "cod" : "upi";
  const picked = payMethod === "cod" ? codPrice : upiPrice;
  const upiExtra = codPrice.price - upiPrice.price;
  const codAdvance = Math.min(Number(cod?.advance) || 0, codPrice.price);
  const upiGifts = [
    store?.campaign?.gift && "free surprise gift",
    store?.campaign?.voucher &&
      `${rupees(store.campaign.voucher.amount)} voucher for your next order`,
  ].filter(Boolean);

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
            <div className="pd-stage">
              {current?.type === "image" ? (
                <img
                  key={current.src}
                  src={photoUrl(current.src, 800)}
                  srcSet={photoSrcSet(current.src)}
                  sizes="(max-width: 760px) 62vw, 45vw"
                  fetchPriority="high"
                  alt={product.name}
                />
              ) : current?.type === "video" ? (
                <video
                  key={current.src}
                  src={current.src}
                  controls
                  playsInline
                  autoPlay
                  muted
                  loop
                />
              ) : (
                <ProductArtwork product={product} />
              )}
            </div>
            {media.length > 1 && (
              <div className="pd-thumbs">
                {media.map((item, index) => (
                  <button
                    type="button"
                    key={item.src}
                    className={`pd-thumb ${index === activeMedia ? "active" : ""}`}
                    onClick={() => setActiveMedia(index)}
                    aria-label={`Show ${item.type} ${index + 1}`}
                    aria-pressed={index === activeMedia}
                  >
                    {item.type === "image" ? (
                      <img src={photoUrl(item.src, 160)} alt="" />
                    ) : (
                      <Play size={20} fill="currentColor" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pd-info">
            <div className="pd-title-row">
              <h1>{product.name}</h1>
              <button
                className={`pd-wishlist ${saved ? "active" : ""}`}
                onClick={() => setSaved(!saved)}
                aria-label="Save product"
                aria-pressed={saved}
                type="button"
              >
                <Heart size={19} fill={saved ? "currentColor" : "none"} />
              </button>
            </div>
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
            {sale && upi?.enabled && (
              <div className="ss-price-note">
                <span>
                  New Year Sale: any product {rupees(sale.price)} with UPI
                </span>
                {sale.endsAt && <span>Ends {saleEndLabel(sale).replace("JAN", "Jan")}</span>}
              </div>
            )}
            <div className="pd-price-row">
              <strong>{rupees(picked.price)}</strong>
              {picked.saving > 0 && (
                <>
                  <del>MRP {rupees(mrp)}</del>
                  <span className="pd-discount">{picked.percentOff}% OFF</span>
                </>
              )}
            </div>
            <p className="pd-price-note">
              {picked.saving > 0 && (
                <>
                  You save <strong>{rupees(picked.saving)}</strong>
                  {store &&
                    (payMethod === "cod"
                      ? " with Cash on Delivery"
                      : " when you pay by UPI")}
                  {" · "}
                </>
              )}
              Inclusive of all taxes
            </p>

            {upi?.enabled && cod?.enabled && (
              <div
                className="pd-pay-options"
                role="group"
                aria-label="Price by payment method"
              >
                <button
                  type="button"
                  aria-pressed={payMethod === "upi"}
                  className={`pd-pay-card ${payMethod === "upi" ? "selected" : ""}`}
                  onClick={() => setPayChoice("upi")}
                >
                  <span className="pd-pay-name">
                    <i className="pd-pay-radio" />
                    Pay by UPI
                  </span>
                  <strong>{rupees(upiPrice.price)}</strong>
                  {upiExtra > 0 && (
                    <span className="pd-pay-badge">BEST PRICE</span>
                  )}
                  <small>Delivery in {daysLabel(upi.delivery)}</small>
                </button>
                <button
                  type="button"
                  aria-pressed={payMethod === "cod"}
                  className={`pd-pay-card ${payMethod === "cod" ? "selected" : ""}`}
                  onClick={() => setPayChoice("cod")}
                >
                  <span className="pd-pay-name">
                    <i className="pd-pay-radio" />
                    Cash on Delivery
                  </span>
                  <strong>{rupees(codPrice.price)}</strong>
                  {codAdvance > 0 && (
                    <small>Pay {rupees(codAdvance)} now, rest on delivery</small>
                  )}
                  <small>Delivery in {daysLabel(cod.delivery)}</small>
                </button>
              </div>
            )}
            {upi?.enabled && (upiExtra > 0 || upiGifts.length > 0) && (
              <p className="pd-upi-perk">
                <Gift size={16} />
                <span>
                  {cod?.enabled && upiExtra > 0 ? (
                    <>
                      UPI saves you <strong>{rupees(upiExtra)}</strong> more
                    </>
                  ) : (
                    "Pay by UPI"
                  )}
                  {upiGifts.length > 0 && ` + ${upiGifts.join(" + ")}`}
                </span>
              </p>
            )}
            {store && !store.shipping?.fee && (
              <p className="pd-free-delivery">
                <Truck size={17} /> Free delivery across India
              </p>
            )}

            {product.colors.length > 0 && (
              <div className="pd-option-block">
                <div className="pd-option-heading">
                  Colour: <strong>{color}</strong>
                </div>
                <div className="pd-color-options">
                  {product.colors.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={color === item}
                      className={`pd-color ${color === item ? "selected" : ""}`}
                      onClick={() => setColor(item)}
                    >
                      <i style={swatchStyle(item)} />
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {needsSize && (
              <div
                id="pd-size-block"
                className={`pd-option-block pd-size-block ${sizeError ? "has-error" : ""}`}
              >
                <div className="pd-option-heading">
                  Size:{" "}
                  <strong>
                    {size || (sizeError ? "please choose a size" : "—")}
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
              <span className="pd-option-heading">Quantity</span>
              <div className="pd-quantity">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  <Minus size={14} />
                </button>
                <strong>{quantity}</strong>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={increaseQuantity}
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            {(soldOut || (stockLeft !== null && stockLeft <= 5)) && (
              <p className={`pd-stock ${soldOut ? "out" : "low"}`}>
                <span className="pd-stock-dot" />
                {soldOut
                  ? "Out of stock — restocking soon"
                  : `Only ${stockLeft} left`}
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

            {/* The same rules as the policy pages (Legal.jsx), before paying. */}
            <ul className="pd-know">
              <li>
                <Truck size={18} />
                <span>
                  Cancel free any time before it ships.{" "}
                  <Link to="/cancellation-policy">Cancellation policy</Link>
                </span>
              </li>
              <li>
                <Package size={18} />
                <span>
                  If the parcel arrives open or damaged, refuse it and contact us.
                </span>
              </li>
              <li>
                <ShieldCheck size={18} />
                <span>
                  We don&apos;t take returns after delivery, so ask us anything
                  first on{" "}
                  <a
                    href={`https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent(`Hi! I have a question about ${product.name}.`)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    WhatsApp
                  </a>
                  .
                </span>
              </li>
            </ul>
          </div>
        </section>

        <section className="pd-details">
          <div className="pd-details-title">
            <span className="pd-eyebrow">
              <i />
              THE DETAILS
            </span>
            <h2>
              Good design.
              <br />
              <em>Better everyday.</em>
            </h2>
          </div>
          <div className="pd-details-main">
            <div className="pd-tabs">
              {[
                ["overview", "OVERVIEW"],
                product.specs.length > 0 && ["specifications", "SPECIFICATIONS"],
                ["delivery", "DELIVERY & CARE"],
              ].filter(Boolean).map(([key, label]) => (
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
                {product.images?.length ? (
                  <img
                    className="pd-overview-photo"
                    src={photoUrl(product.images[1] || product.images[0], 800)}
                    alt=""
                    loading="lazy"
                  />
                ) : (
                  <ProductArtwork product={product} />
                )}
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
                You may also <em>like.</em>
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
              <strong>{rupees(picked.price)}</strong>
              {store && (
                <span>
                  {payMethod === "cod" ? "Cash on Delivery" : "with UPI"}
                  {picked.saving > 0 && (
                    <>
                      {" · "}
                      <del>{rupees(mrp)}</del>
                    </>
                  )}
                </span>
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
