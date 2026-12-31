import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  ShoppingBag,
  Menu,
  X,
  ArrowUpRight,
  Heart,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loadStoreConfig } from "../storeConfig";
import { saleEndLabel, useSeasonSale } from "../seasonSale";
import "../Style/Navbar.css";

const CART_KEY = "gadgete_cart";

const NAVIGATION = [
  { name: "HOME", path: "/" },
  { name: "SHOP", path: "/shop" },
  { name: "ABOUT", path: "/about" },
  { name: "TRACK ORDER", path: "/track-order" },
  { name: "CONTACT", path: "/contact" },
];

const getCartCount = () => {
  try {
    const cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    if (!Array.isArray(cart)) return 0;
    return cart.reduce(
      (total, item) => total + Math.max(0, Number(item?.quantity) || 0),
      0,
    );
  } catch (error) {
    console.error("Unable to read cart:", error);
    return 0;
  }
};

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [cartCount, setCartCount] = useState(getCartCount);
  const [campaignBanner, setCampaignBanner] = useState("");
  const { sale } = useSeasonSale();
  const offerBanner = sale
    ? `END OF SEASON SALE — ANY PRODUCT ₹${sale.price.toLocaleString("en-IN")} ON UPI${sale.endsAt ? ` · ENDS ${saleEndLabel(sale)}` : ""}`
    : campaignBanner;

  const isActiveLink = (item) => {
    if (item.path === "/") return location.pathname === "/";
    return (
      location.pathname === item.path ||
      location.pathname.startsWith(`${item.path}/`)
    );
  };

  useEffect(() => {
    let mounted = true;
    loadStoreConfig()
      .then((config) => {
        if (mounted) setCampaignBanner(config?.campaign?.banner || "");
      })
      .catch((error) =>
        console.warn("Store campaign banner could not be loaded:", error),
      );
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const updateCartCount = () => setCartCount(getCartCount());
    window.addEventListener("gadgete-cart-updated", updateCartCount);
    window.addEventListener("storage", updateCartCount);
    updateCartCount();
    return () => {
      window.removeEventListener("gadgete-cart-updated", updateCartCount);
      window.removeEventListener("storage", updateCartCount);
    };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [location.pathname, location.search, location.hash]);

  // Freeze the actual document at its current scroll position while the menu is open.
  // The menu is rendered into document.body (portal), so transformed app wrappers
  // and smooth-scroll containers cannot clip or move the menu.
  useEffect(() => {
    if (!menuOpen) return undefined;

    const scrollY = window.scrollY || window.pageYOffset || 0;
    const body = document.body;
    const html = document.documentElement;
    const previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      touchAction: body.style.touchAction,
    };
    const previousHtmlOverflow = html.style.overflow;

    // Pause common globally exposed Lenis instances if the project exposes one.
    const lenis = window.lenis || window.__lenis || window.lenisInstance;
    if (lenis && typeof lenis.stop === "function") lenis.stop();

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    body.style.touchAction = "none";
    html.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      body.style.position = previousBodyStyles.position;
      body.style.top = previousBodyStyles.top;
      body.style.left = previousBodyStyles.left;
      body.style.right = previousBodyStyles.right;
      body.style.width = previousBodyStyles.width;
      body.style.overflow = previousBodyStyles.overflow;
      body.style.touchAction = previousBodyStyles.touchAction;
      html.style.overflow = previousHtmlOverflow;
      window.removeEventListener("keydown", handleKeyDown);

      window.scrollTo(0, scrollY);
      if (lenis && typeof lenis.start === "function") lenis.start();
    };
  }, [menuOpen]);

  const toggleMenu = () => {
    setMenuOpen((open) => !open);
    setSearchOpen(false);
  };

  const toggleSearch = () => {
    setSearchOpen((open) => !open);
    setMenuOpen(false);
  };

  const handleSearch = (event) => {
    event.preventDefault();
    const query = searchValue.trim();
    if (!query) return;
    setSearchOpen(false);
    setMenuOpen(false);
    navigate(`/shop?q=${encodeURIComponent(query)}`);
  };

  const mobileMenu =
    menuOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="ge-mobile-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
          >
            <div
              className={`ge-overlay-top-strip ${offerBanner ? "has-offer" : ""}`}
            >
              <span className="ge-overlay-offer-text">
                {offerBanner
                  ? `🎁 ${offerBanner}`
                  : "GADGETÉ® — OBJECTS FOR THE NEXT GENERATION"}
              </span>
              <span className="ge-overlay-online">
                <i /> ONLINE
              </span>
            </div>

            <div className="ge-overlay-nav-bar">
              <button
                type="button"
                className="ge-overlay-close"
                onClick={() => setMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <X size={25} />
              </button>

              <Link
                to="/"
                className="ge-logo ge-overlay-logo"
                onClick={() => setMenuOpen(false)}
              >
                <span className="ge-logo-word">
                  GADGET<span>É</span>
                  <sup>®</sup>
                </span>
                <small className="ge-logo-by">BY COOL GADGETS HUB</small>
              </Link>

              <div className="ge-overlay-actions">
                <button
                  type="button"
                  className="ge-overlay-icon"
                  aria-label="Open search"
                  onClick={() => {
                    setMenuOpen(false);
                    setSearchOpen(true);
                  }}
                >
                  <Search size={22} />
                </button>
                <Link
                  to="/cart"
                  className="ge-overlay-icon ge-overlay-cart"
                  aria-label={`Shopping bag, ${cartCount} items`}
                  onClick={() => setMenuOpen(false)}
                >
                  <ShoppingBag size={22} />
                  <span>{cartCount > 99 ? "99+" : cartCount}</span>
                </Link>
              </div>
            </div>

            <div className="ge-mobile-menu-content">
              <div className="ge-mobile-menu-heading">
                <span>EXPLORE THE UNORDINARY</span>
                <span>MENU / 001</span>
              </div>

              <nav aria-label="Mobile navigation">
                {NAVIGATION.map((item, index) => (
                  <Link
                    key={item.name}
                    to={item.path}
                    className={`ge-mobile-link ${isActiveLink(item) ? "active" : ""}`}
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className="ge-mobile-number">0{index + 1}</span>
                    <span className="ge-mobile-link-text">{item.name}</span>
                    <ArrowUpRight size={24} />
                  </Link>
                ))}
              </nav>

              <div className="ge-mobile-bottom">
                <span>
                  GADGETÉ® <b>— THINK DIFFERENT.</b>
                </span>
                <Heart size={19} aria-hidden="true" />
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <header className="ge-navbar">
        <div
          className={`ge-top-strip ${offerBanner ? "ge-top-strip-offer" : ""}`}
        >
          {offerBanner ? (
            <Link to="/shop" className="ge-top-message ge-top-offer">
              🎁 {offerBanner}
            </Link>
          ) : (
            <span className="ge-top-message">
              GADGETÉ® — OBJECTS FOR THE NEXT GENERATION
            </span>
          )}
          <span className="ge-top-right">
            <span className="ge-est">EST. 2026</span>
            <span className="ge-live-dot" aria-hidden="true" />
            <span>ONLINE</span>
          </span>
        </div>

        <div className="ge-nav-main">
          <Link
            to="/"
            className="ge-logo"
            aria-label="GADGETÉ by Cool Gadgets Hub — home"
          >
            <span className="ge-logo-word">
              GADGET<span>É</span>
              <sup>®</sup>
            </span>
            <small className="ge-logo-by">BY COOL GADGETS HUB</small>
          </Link>

          <nav className="ge-nav-links" aria-label="Main navigation">
            {NAVIGATION.map((item, index) => (
              <Link
                key={item.name}
                to={item.path}
                className={`ge-nav-link ${isActiveLink(item) ? "active" : ""}`}
                aria-current={isActiveLink(item) ? "page" : undefined}
              >
                <span className="ge-link-number">0{index + 1}</span>
                <span className="ge-link-text">{item.name}</span>
                <ArrowUpRight size={14} className="ge-link-arrow" />
              </Link>
            ))}
          </nav>

          <div className="ge-nav-actions">
            <button
              type="button"
              className={`ge-icon-button ${searchOpen ? "selected" : ""}`}
              onClick={toggleSearch}
              aria-label={searchOpen ? "Close search" : "Open search"}
              aria-expanded={searchOpen}
            >
              {searchOpen ? <X size={20} /> : <Search size={20} />}
            </button>
            <Link
              to="/cart"
              className="ge-icon-button ge-bag-button"
              aria-label={`Shopping bag, ${cartCount} items`}
            >
              <ShoppingBag size={20} />
              <span
                className={`ge-bag-count ${cartCount > 0 ? "has-items" : ""}`}
              >
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            </Link>
            <button
              type="button"
              className={`ge-menu-toggle ${menuOpen ? "is-open" : ""}`}
              onClick={toggleMenu}
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
            >
              <Menu size={23} />
            </button>
          </div>
        </div>

        <div className={`ge-search-panel ${searchOpen ? "open" : ""}`}>
          <form onSubmit={handleSearch}>
            <Search size={20} aria-hidden="true" />
            <input
              type="search"
              placeholder="SEARCH YOUR NEXT OBSESSION..."
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              aria-label="Search products"
            />
            <button type="submit" disabled={!searchValue.trim()}>
              SEARCH <ArrowUpRight size={16} />
            </button>
          </form>
        </div>
      </header>
      {mobileMenu}
    </>
  );
}
