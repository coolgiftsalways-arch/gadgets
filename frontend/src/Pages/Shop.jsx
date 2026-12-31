import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ArrowUpRight,
  Eye,
  Plus,
  Search,
  SlidersHorizontal,
  Headphones,
  BatteryFull,
  Camera,
  Watch,
  X,
  Zap,
  Package,
  Speaker,
  Smartphone,
  Plug,
  Home,
  RefreshCw,
  AlertCircle,
  Heart,
  Play,
  ShoppingCart,
  Star,
} from "lucide-react";

import { Link, useNavigate } from "react-router-dom";
import gsap from "gsap";
import { apiRequest } from "../api/api";
import "../Style/Shop.css";
import ShopSale from "../components/ShopSale";
import { useTraffic } from "../useTraffic";
import GoldStars from "../components/GoldStars";
import Skyline from "../components/Skyline";
import { BEST_SELLERS, upiUnitPrice, useSeasonSale } from "../seasonSale";

// "Only N left" shows at this stock level or below.
const LOW_STOCK = 5;
import { showToast } from "../components/Toast";

// ==========================================
// PRODUCT ICONS FROM DATABASE
// ==========================================

const PRODUCT_ICON_MAP = {
  headphones: Headphones,
  watch: Watch,
  battery: BatteryFull,
  zap: Zap,
  camera: Camera,
  speaker: Speaker,
  smartphone: Smartphone,
  plug: Plug,
  home: Home,
  package: Package,
};

const getProductIcon = (icon) =>
  PRODUCT_ICON_MAP[String(icon || "").toLowerCase()] || Package;

// ==========================================
// CATEGORIES
// ==========================================

const DEFAULT_CATEGORIES = [
  "ALL PRODUCTS",
  "AUDIO",
  "WEARABLES",
  "POWER",
  "CAMERA",
  "ACCESSORIES",
  "SMART HOME",
  "OTHER",
];

// ==========================================
// PRICE FORMATTER
// ==========================================

const formatPrice = (price) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(price) || 0);

// ==========================================
// IMAGE HELPER
// ==========================================

const getProductImage = (product) => {
  const image = product.images?.[0];

  if (!image) return "";

  if (/^https?:\/\//i.test(image)) return image;

  return image.startsWith("/") ? image : `/${image}`;
};

// ==========================================
// SHOP COMPONENT
// ==========================================

// Kept while the site is open, so coming back from a product page shows the
// shop instantly (no reload, no loading screen) at the same scroll position.
let cachedProducts = null;
const FILTERS_KEY = "gadgete_shop_filters";

const filtersFromUrl = () => {
  const params = new URLSearchParams(window.location.search);
  const category = params.get("category");
  const search = params.get("q");
  if (!category && !search) return null;
  return {
    category: category ? category.toUpperCase() : "ALL PRODUCTS",
    search: search || "",
  };
};

const readFilters = () => {
  try {
    return JSON.parse(sessionStorage.getItem(FILTERS_KEY) || "{}");
  } catch {
    return {};
  }
};

export default function Shop() {
  const shopRef = useRef(null);
  const { sale, config: store } = useSeasonSale();
  const traffic = useTraffic();
  const navigate = useNavigate();
  // True when returning to the shop during this visit.
  const returning = useRef(Boolean(cachedProducts)).current;
  // A link like /shop?q=lamp or /shop?category=Terrariums opens the shop already filtered.
  const savedFilters = useRef(filtersFromUrl() || readFilters()).current;

  const [products, setProducts] = useState(cachedProducts || []);
  const [activeCategory, setActiveCategory] = useState(
    savedFilters.category || "ALL PRODUCTS",
  );
  const [searchQuery, setSearchQuery] = useState(savedFilters.search || "");
  const [searchOpen, setSearchOpen] = useState(Boolean(savedFilters.search));
  const [sortOrder, setSortOrder] = useState(savedFilters.sort || "featured");
  const [wishlist, setWishlist] = useState(() => new Set());

  const [loading, setLoading] = useState(!cachedProducts);
  const [error, setError] = useState("");

  // Remember the chosen category / search / sort for this visit.
  useEffect(() => {
    try {
      sessionStorage.setItem(
        FILTERS_KEY,
        JSON.stringify({
          category: activeCategory,
          search: searchQuery,
          sort: sortOrder,
        }),
      );
    } catch {
      /* not important */
    }
  }, [activeCategory, searchQuery, sortOrder]);

  // ==========================================
  // FETCH PRODUCTS FROM MONGODB
  // ==========================================

  useEffect(() => {
    let cancelled = false;

    const fetchProducts = async () => {
      try {
        // Returning visitors already see the cached list; refresh quietly.
        if (!cachedProducts) setLoading(true);
        setError("");

        const data = await apiRequest("/products");

        if (!cancelled) {
          const databaseProducts = Array.isArray(data.products)
            ? data.products
            : [];

          cachedProducts = databaseProducts;
          setProducts(databaseProducts);
        }
      } catch (err) {
        console.error("Product loading error:", err);

        if (!cancelled) {
          setError(err.message || "Unable to load products. Please try again.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchProducts();

    return () => {
      cancelled = true;
    };
  }, []);

  // ==========================================
  // DYNAMIC CATEGORIES
  // ==========================================

  const categories = useMemo(() => {
    const databaseCategories = products
      .map((product) => String(product.category || "Other").toUpperCase())
      .filter(Boolean);

    const uniqueCategories = [...new Set(databaseCategories)];

    return ["ALL PRODUCTS", ...uniqueCategories.sort()];
  }, [products]);

  // ==========================================
  // FILTER AND SORT PRODUCTS
  // ==========================================

  const filteredProducts = useMemo(() => {
    let result = [...products];

    if (activeCategory !== "ALL PRODUCTS") {
      result = result.filter(
        (product) =>
          String(product.category || "Other").toUpperCase() === activeCategory,
      );
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();

      result = result.filter((product) => {
        const name = String(product.name || "").toLowerCase();
        const category = String(product.category || "").toLowerCase();
        const description = String(
          product.shortDescription || product.description || "",
        ).toLowerCase();

        const sku = String(product.sku || "").toLowerCase();

        return (
          name.includes(query) ||
          category.includes(query) ||
          description.includes(query) ||
          sku.includes(query)
        );
      });
    }

    if (sortOrder === "low-high") {
      result.sort((a, b) => a.price - b.price);
    }

    if (sortOrder === "high-low") {
      result.sort((a, b) => b.price - a.price);
    }

    if (sortOrder === "name") {
      result.sort((a, b) => a.name.localeCompare(b.name));
    }

    // "Featured" = the order set in Admin → Products (Sr No, lowest first).
    // The server already sends products in that order.

    return result;
  }, [products, activeCategory, searchQuery, sortOrder]);

  // ==========================================
  // GSAP INITIAL ANIMATIONS
  // ==========================================

  useLayoutEffect(() => {
    const root = shopRef.current;

    // Coming back from a product page: no intro animation, just show the shop.
    if (!root || returning) return undefined;

    const ctx = gsap.context(() => {
      const timeline = gsap.timeline({
        defaults: { ease: "power3.out" },
      });

      timeline
        .from(".shop-eyebrow", {
          y: 20,
          opacity: 0,
          duration: 0.6,
        })
        .from(
          ".shop-hero-title",
          {
            y: 70,
            opacity: 0,
            duration: 0.9,
          },
          "-=0.3",
        )
        .from(
          ".shop-hero-description",
          {
            y: 25,
            opacity: 0,
            duration: 0.6,
          },
          "-=0.5",
        )
        .from(
          ".shop-hero-art",
          {
            scale: 0.8,
            opacity: 0,
            rotation: -10,
            duration: 1,
          },
          "-=0.7",
        )
        .from(
          ".shop-toolbar",
          {
            y: 25,
            opacity: 0,
            duration: 0.6,
          },
          "-=0.3",
        );
    }, root);

    return () => ctx.revert();
  }, []);

  // ==========================================
  // PRODUCT CARD HOVER ANIMATIONS
  // ==========================================

  useEffect(() => {
    const root = shopRef.current;

    if (!root || loading) return undefined;

    const cards = Array.from(root.querySelectorAll(".shop-product-card"));

    const cleanups = cards.map((card) => {
      const icon = card.querySelector(".shop-product-icon");
      const glow = card.querySelector(".shop-product-glow");

      const enter = () => {
        gsap.to(card, {
          y: -8,
          duration: 0.35,
          ease: "power2.out",
        });

        if (icon) {
          gsap.to(icon, {
            scale: 1.12,
            rotation: 5,
            duration: 0.45,
            ease: "power2.out",
          });
        }

        if (glow) {
          gsap.to(glow, {
            opacity: 1,
            scale: 1.2,
            duration: 0.4,
          });
        }
      };

      const leave = () => {
        gsap.to(card, {
          y: 0,
          duration: 0.4,
          ease: "power2.out",
        });

        if (icon) {
          gsap.to(icon, {
            scale: 1,
            rotation: 0,
            duration: 0.4,
          });
        }

        if (glow) {
          gsap.to(glow, {
            opacity: 0,
            scale: 1,
            duration: 0.4,
          });
        }
      };

      card.addEventListener("mouseenter", enter);
      card.addEventListener("mouseleave", leave);

      return () => {
        card.removeEventListener("mouseenter", enter);
        card.removeEventListener("mouseleave", leave);

        gsap.killTweensOf([card, icon, glow].filter(Boolean));
      };
    });

    return () => cleanups.forEach((cleanup) => cleanup());
  }, [filteredProducts, loading]);

  // ==========================================
  // ADD TO CART
  // ==========================================

  // Returns true when the product went into the cart.
  const addToCart = (product) => {
    if (product.inStock === false) {
      showToast(`${product.name} is out of stock right now.`, { error: true });
      return false;
    }
    // Products with sizes are added from their own page, where the size is chosen.
    if (product.sizes?.length) {
      showToast(`Choose your size for ${product.name}.`);
      navigate(`/product/${product.slug || product.id || product._id}`);
      return false;
    }
    try {
      const existingCart = JSON.parse(
        localStorage.getItem("gadgete_cart") || "[]",
      );

      const existingProduct = existingCart.find(
        (item) => String(item.id) === String(product.id),
      );

      const stock = Number(product.stock);
      const inCart = Number(existingProduct?.quantity) || 0;
      if (Number.isFinite(stock) && stock > 0 && inCart + 1 > stock) {
        showToast(
          `Only ${stock} in stock — you already have ${inCart} in your cart.`,
          { error: true, link: "/cart", linkText: "VIEW CART" },
        );
        return false;
      }

      const updatedCart = existingProduct
        ? existingCart.map((item) =>
            String(item.id) === String(product.id)
              ? {
                  ...item,
                  quantity: (item.quantity || 1) + 1,
                }
              : item,
          )
        : [
            ...existingCart,
            {
              ...product,
              quantity: 1,
            },
          ];

      localStorage.setItem("gadgete_cart", JSON.stringify(updatedCart));

      window.dispatchEvent(
        new CustomEvent("gadgete-cart-updated", {
          detail: updatedCart,
        }),
      );

      showToast(`${product.name} added to your cart`, {
        link: "/cart",
        linkText: "VIEW CART",
      });
      return true;
    } catch (error) {
      console.error("Cart error:", error);
      showToast("Could not add this product to your cart. Please try again.", {
        error: true,
      });
      return false;
    }
  };

  // ==========================================
  // BUY NOW
  // ==========================================

  // Straight to the checkout form.
  const buyNow = (product) => {
    if (addToCart(product)) navigate("/checkout");
  };

  const toggleWishlist = (productId) => {
    setWishlist((current) => {
      const next = new Set(current);
      if (next.has(String(productId))) next.delete(String(productId));
      else next.add(String(productId));
      return next;
    });
  };

  // ==========================================
  // SEARCH
  // ==========================================

  const toggleSearch = () => {
    setSearchOpen((previous) => {
      if (previous) {
        setSearchQuery("");
      }

      return !previous;
    });
  };

  // ==========================================
  // RETRY PRODUCT LOADING
  // ==========================================

  const retryProducts = async () => {
    try {
      setLoading(true);
      setError("");

      const data = await apiRequest("/products");

      cachedProducts = Array.isArray(data.products) ? data.products : [];
      setProducts(cachedProducts);
    } catch (err) {
      console.error(err);
      setError(err.message || "Unable to load products.");
    } finally {
      setLoading(false);
    }
  };

  const bestSellers = BEST_SELLERS.map((slug) =>
    products.find((product) => product.slug === slug && product.images?.[0]),
  ).filter(Boolean);

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <main className="shop-page" ref={shopRef}>
      {/* HERO SECTION */}

      <section className="shop-hero">
        <Skyline />
        <GoldStars />

        <div className="shop-hero-content">
          <div className="shop-eyebrow">
            <span className="shop-live-dot" />
            THE GADGETÉ COLLECTION / 2027
          </div>

          <h1 className="shop-hero-title">
            NEW YEAR.
            <br />
            <span>NEW GADGETS.</span>
          </h1>

          <p className="shop-hero-description">
            Glowing lamps, bike lights, luxury watches and gifts to start 2027
            in style.
          </p>

          <a href="#shop-products" className="shop-hero-link">
            EXPLORE COLLECTION
            <ArrowUpRight size={20} />
          </a>
        </div>

        <div className="shop-hero-art">
          {bestSellers.map((product) => (
            <Link
              key={product.slug}
              to={`/product/${product.slug}`}
              className="shop-hero-card"
            >
              <img src={getProductImage(product)} alt="" />
              <span className="shop-hero-card-tag">★ BEST SELLER</span>
              <span className="shop-hero-card-info">
                <span>{product.name}</span>
                <b>
                  {formatPrice(
                    sale
                      ? upiUnitPrice(Number(product.price), store)
                      : product.price,
                  )}
                  {sale && <small> UPI</small>}
                </b>
              </span>
            </Link>
          ))}
        </div>

        <div className="shop-hero-bottom">
          <span>CURATED TECHNOLOGY</span>
          <span>DESIGNED FOR EVERYDAY</span>
          <span>{String(products.length).padStart(2, "0")} PRODUCTS</span>
        </div>
      </section>

      <ShopSale traffic={traffic} />

      {/* TOOLBAR */}

      <section className="shop-toolbar">
        <div className="shop-categories">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className={`shop-category ${
                activeCategory === category ? "active" : ""
              }`}
              onClick={() => setActiveCategory(category)}
            >
              {category}
            </button>
          ))}
        </div>

        <div className="shop-toolbar-right">
          <button
            type="button"
            className="shop-search-toggle"
            onClick={toggleSearch}
            aria-label="Toggle product search"
          >
            {searchOpen ? <X size={17} /> : <Search size={17} />}
          </button>

          <div className="shop-sort">
            <SlidersHorizontal size={15} />

            <select
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
              aria-label="Sort products"
            >
              <option value="featured">FEATURED</option>
              <option value="low-high">PRICE: LOW TO HIGH</option>
              <option value="high-low">PRICE: HIGH TO LOW</option>
              <option value="name">NAME</option>
            </select>
          </div>
        </div>
      </section>

      {/* SEARCH PANEL */}

      {searchOpen && (
        <div className="shop-search-panel">
          <Search size={19} />

          <input
            type="text"
            placeholder="Search your favourite gadgets..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            autoFocus
          />

          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
            >
              <X size={17} />
            </button>
          )}
        </div>
      )}

      {/* PRODUCTS SECTION */}

      <section className="shop-products" id="shop-products">
        <div className="shop-section-heading">
          <div>
            <span className="shop-section-eyebrow">
              FIND YOUR NEXT FAVOURITE
            </span>

            <h2>
              THE <span>COLLECTION.</span>
            </h2>
          </div>

          <p className="shop-product-count">
            {String(filteredProducts.length).padStart(2, "0")} PRODUCTS
            <br />
            LIVE DATABASE COLLECTION
          </p>
        </div>

        {/* LOADING */}

        {loading && (
          <div className="shop-empty">
            <RefreshCw size={35} className="shop-loading-icon" />

            <h3>LOADING PRODUCTS.</h3>

            <p>Connecting to the GADGETÉ collection...</p>
          </div>
        )}

        {/* ERROR */}

        {!loading && error && (
          <div className="shop-empty">
            <AlertCircle size={35} />

            <h3>UNABLE TO LOAD PRODUCTS.</h3>

            <p>{error}</p>

            <button type="button" onClick={retryProducts}>
              TRY AGAIN
              <RefreshCw size={15} />
            </button>
          </div>
        )}

        {/* EMPTY DATABASE */}

        {!loading && !error && products.length === 0 && (
          <div className="shop-empty">
            <Package size={35} />

            <h3>NO PRODUCTS AVAILABLE.</h3>

            <p>
              Your database currently has no active products. Add products
              through your admin panel.
            </p>
          </div>
        )}

        {/* PRODUCT GRID */}

        {!loading && !error && filteredProducts.length > 0 && (
          <div className="shop-product-grid">
            {filteredProducts.map((product, index) => {
              const ProductIcon = getProductIcon(product.icon);

              const image = getProductImage(product);
              const video = product.videos?.[0] || "";

              const productId = product.id || product._id;

              const productName = product.name || "GADGETÉ Product";

              const productSlug = product.slug || productId;

              const description =
                product.shortDescription ||
                product.label ||
                product.description ||
                "Discover something extraordinary.";

              const discount =
                Number(product.discountPercent) ||
                (Number(product.compareAtPrice) > Number(product.price)
                  ? Math.round(
                      ((Number(product.compareAtPrice) -
                        Number(product.price)) /
                        Number(product.compareAtPrice)) *
                        100,
                    )
                  : 0);
              const rating = Number(product.rating);
              const reviewCount = Number(
                product.reviewCount || product.reviewsCount || 0,
              );
              const isWishlisted = wishlist.has(String(productId));

              return (
                <article
                  className={`shop-product-card ${product.featured ? "shop-product-highlight" : ""}`}
                  key={productId}
                >
                  <Link
                    to={`/product/${productSlug}`}
                    className="shop-card-navigation"
                    aria-label={`View ${productName} details`}
                    tabIndex={-1}
                  />

                  <div className="shop-product-visual shop-product-media-wrap">
                    {video ? (
                      <video
                        src={video}
                        poster={image || undefined}
                        className="shop-product-media"
                        muted
                        loop
                        autoPlay
                        playsInline
                        preload="metadata"
                        aria-label={productName}
                      />
                    ) : image ? (
                      <img
                        src={image}
                        alt={productName}
                        className="shop-product-media"
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    ) : (
                      <>
                        <div className="shop-product-glow" />
                        <ProductIcon
                          className="shop-product-icon"
                          strokeWidth={1.1}
                        />
                      </>
                    )}

                    {/* Subtle New Year sparkles stay inside each product image. */}
                    <div className="shop-card-snow" aria-hidden="true">
                      {Array.from({ length: 22 }, (_, snowIndex) => (
                        <span
                          className="shop-card-snowflake"
                          key={snowIndex}
                          style={{
                            "--snow-left": `${(snowIndex * 37 + 7) % 100}%`,
                            "--snow-delay": `${-((snowIndex * 0.73) % 8)}s`,
                            "--snow-duration": `${5 + ((snowIndex * 13) % 45) / 10}s`,
                            "--snow-size": `${7 + ((snowIndex * 11) % 8)}px`,
                            "--snow-opacity": `${0.42 + ((snowIndex * 17) % 45) / 100}`,
                          }}
                        >
                          ✦
                        </span>
                      ))}
                    </div>

                    {discount > 0 && (
                      <span className="shop-image-discount">
                        <Zap size={12} fill="currentColor" />
                        {discount}% OFF
                      </span>
                    )}

                    <button
                      type="button"
                      className={`shop-wishlist-button ${isWishlisted ? "is-active" : ""}`}
                      aria-label={
                        isWishlisted
                          ? "Remove from wishlist"
                          : "Add to wishlist"
                      }
                      aria-pressed={isWishlisted}
                      onClick={() => toggleWishlist(productId)}
                    >
                      <Heart
                        size={21}
                        fill={isWishlisted ? "currentColor" : "none"}
                      />
                    </button>

                    {video && (
                      <button
                        type="button"
                        className="shop-video-control"
                        aria-label="Play or pause product video"
                        onClick={(event) => {
                          const videoElement = event.currentTarget
                            .closest(".shop-product-visual")
                            ?.querySelector("video");
                          if (!videoElement) return;
                          if (videoElement.paused) videoElement.play();
                          else videoElement.pause();
                        }}
                      >
                        <Play size={17} fill="currentColor" />
                      </button>
                    )}
                  </div>

                  <div className="shop-product-details">
                    <div className="shop-product-category">
                      {product.label ||
                        String(product.category || "GADGETÉ").toUpperCase()}
                    </div>

                    <div className="shop-product-title-row">
                      <h3>{productName}</h3>
                      <strong>{formatPrice(product.price)}</strong>
                    </div>

                    {sale && (
                      <div className="ss-price-note">
                        <span>SEASON SALE · UPI</span>
                        <b>{formatPrice(upiUnitPrice(Number(product.price), store))}</b>
                      </div>
                    )}

                    {Number(product.compareAtPrice) > Number(product.price) && (
                      <div className="shop-product-original-price">
                        <span>{formatPrice(product.compareAtPrice)}</span>
                        {discount > 0 && <span>{discount}% OFF</span>}
                      </div>
                    )}

                    {Number.isFinite(rating) && rating > 0 && (
                      <div className="shop-product-rating">
                        <span
                          className="shop-rating-stars"
                          aria-label={`${rating} out of 5 stars`}
                        >
                          {Array.from({ length: 5 }, (_, starIndex) => (
                            <Star
                              key={starIndex}
                              size={14}
                              fill={
                                starIndex < Math.round(rating)
                                  ? "currentColor"
                                  : "none"
                              }
                            />
                          ))}
                        </span>
                        {reviewCount > 0 && (
                          <span>({reviewCount} Reviews)</span>
                        )}
                      </div>
                    )}

                    <p>{description}</p>

                    {product.sizes?.length > 0 && (
                      <div
                        className="shop-product-sizes"
                        aria-label={`Available sizes: ${product.sizes.join(", ")}`}
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 5,
                          margin: "8px 0 2px",
                        }}
                      >
                        <small
                          style={{
                            marginRight: 2,
                            fontSize: 9,
                            fontWeight: 700,
                            letterSpacing: ".12em",
                            opacity: 0.6,
                          }}
                        >
                          SIZES
                        </small>
                        {product.sizes.map((size) => {
                          const gone = (product.soldOutSizes || []).includes(
                            size,
                          );
                          return (
                            <span
                              key={size}
                              title={gone ? `${size} — sold out` : size}
                              style={{
                                minWidth: 26,
                                padding: "3px 6px",
                                border: `1px ${gone ? "dashed" : "solid"} currentColor`,
                                borderRadius: 4,
                                fontSize: 10,
                                fontWeight: 700,
                                textAlign: "center",
                                textDecoration: gone ? "line-through" : "none",
                                opacity: gone ? 0.4 : 0.85,
                              }}
                            >
                              {size.replace(/^(IND|IN|UK)\s*/i, "")}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {traffic?.products?.[product.slug] >= 10 && (
                      <div className="shop-product-viewed">
                        <Eye size={15} />
                        Viewed by{" "}
                        {traffic.products[product.slug].toLocaleString("en-IN")}{" "}
                        this week
                      </div>
                    )}

                    <div className="shop-product-stock">
                      {product.inStock ? (
                        <span
                          className={
                            Number(product.stock) > 0 &&
                            Number(product.stock) <= LOW_STOCK
                              ? "shop-stock-low"
                              : "shop-stock-in"
                          }
                        >
                          <span className="shop-stock-dot" />
                          {Number(product.stock) > 0
                            ? Number(product.stock) <= LOW_STOCK
                              ? `ONLY ${product.stock} LEFT — HURRY!`
                              : `IN STOCK · ${product.stock} LEFT`
                            : "IN STOCK"}
                        </span>
                      ) : (
                        <span className="shop-out-of-stock">OUT OF STOCK</span>
                      )}
                    </div>

                    <div className="shop-product-actions">
                      <button
                        type="button"
                        className={`shop-add-button ${product.inStock ? "" : "is-sold-out"}`}
                        aria-disabled={!product.inStock}
                        onClick={() => addToCart(product)}
                      >
                        <ShoppingCart size={15} />
                        <span>
                          {product.sizes?.length
                            ? "SELECT SIZE"
                            : "ADD TO CART"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`shop-buy-button ${product.inStock ? "" : "is-sold-out"}`}
                        aria-disabled={!product.inStock}
                        onClick={() => buyNow(product)}
                      >
                        <span>BUY NOW</span>
                        <ArrowUpRight size={15} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* FILTERED EMPTY */}

        {!loading &&
          !error &&
          products.length > 0 &&
          filteredProducts.length === 0 && (
            <div className="shop-empty">
              <Search size={35} />

              <h3>NO PRODUCTS FOUND.</h3>

              <p>Try searching for something else.</p>

              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setActiveCategory("ALL PRODUCTS");
                }}
              >
                VIEW ALL PRODUCTS
              </button>
            </div>
          )}
      </section>

      {/* BOTTOM STRIP */}

      <section className="shop-bottom-strip">
        <span>GOOD TECHNOLOGY. BETTER EVERYDAY.</span>

        <a href="#shop-products">
          BACK TO COLLECTION
          <ArrowUpRight size={18} />
        </a>
      </section>
    </main>
  );
}
